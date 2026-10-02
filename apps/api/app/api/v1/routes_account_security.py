from __future__ import annotations

import secrets
from pathlib import Path

from fastapi import APIRouter, Depends, File, HTTPException, Response, UploadFile, status
from fastapi.responses import FileResponse
from sqlalchemy import false, func, or_
from sqlalchemy.orm import Session

from app.core.security import hash_password, verify_password
from app.deps import get_current_user, get_current_user_session, get_db
from app.libs.helpers.media import remove_managed_file, store_safe_png
from app.libs.helpers.users import serialize_user_read
from app.models.account import Account
from app.models.instrument import Instrument
from app.models.organization_membership import OrganizationMembership
from app.models.session import UserSession
from app.models.trade import Trade
from app.models.user import User
from app.schemas.account_security import (
    PasswordChangeRequest,
    PersonalProfileUpdate,
    PreferenceUpdate,
    PublicProfileRead,
    PublicProfileSettings,
    PublicProfileUpdate,
)
from app.schemas.user import UserRead


router = APIRouter(tags=["account-security"])
UPLOAD_ROOT = Path(__file__).resolve().parents[3] / "uploads"
PROFILE_IMAGE_DIR = UPLOAD_ROOT / "profile_pics"


@router.patch("/auth/me", response_model=UserRead)
def update_personal_profile(
    payload: PersonalProfileUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> UserRead:
    if not payload.model_fields_set:
        raise HTTPException(status_code=400, detail="No profile fields supplied")

    if payload.username is not None and payload.username != current_user.username:
        conflict = db.query(User.id).filter(User.username == payload.username, User.id != current_user.id).first()
        if conflict:
            raise HTTPException(status_code=409, detail="Username already in use")
        current_user.username = payload.username

    if payload.email is not None:
        normalized_email = str(payload.email).lower()
        if normalized_email != current_user.email.lower():
            conflict = db.query(User.id).filter(func.lower(User.email) == normalized_email, User.id != current_user.id).first()
            if conflict:
                raise HTTPException(status_code=409, detail="Email already in use")
            current_user.email = normalized_email

    db.add(current_user)
    db.commit()
    db.refresh(current_user)
    return serialize_user_read(current_user)


PRIVATE_MEDIA_HEADERS = {
    "Cache-Control": "private, no-store, max-age=0",
    "X-Content-Type-Options": "nosniff",
}


def _managed_png_path(directory: Path, filename: str | None) -> Path:
    if not filename or len(filename) != 36 or not filename.endswith(".png"):
        raise HTTPException(status_code=404, detail="Profile image not found")
    path = directory / filename
    if not path.is_file():
        raise HTTPException(status_code=404, detail="Profile image not found")
    return path


@router.get("/auth/me/avatar", response_class=FileResponse)
def read_personal_avatar(current_user: User = Depends(get_current_user)):
    return FileResponse(
        _managed_png_path(PROFILE_IMAGE_DIR, current_user.profile_pic),
        media_type="image/png",
        headers=PRIVATE_MEDIA_HEADERS,
    )


@router.post("/auth/me/avatar", response_model=UserRead)
async def replace_personal_avatar(
    file: UploadFile = File(...),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> UserRead:
    locked_user = db.query(User).filter(User.id == current_user.id).with_for_update().one()
    previous = locked_user.profile_pic
    filename = await store_safe_png(file, PROFILE_IMAGE_DIR)
    locked_user.profile_pic = filename
    db.add(locked_user)
    try:
        db.commit()
    except Exception:
        db.rollback()
        remove_managed_file(PROFILE_IMAGE_DIR, filename)
        raise
    current_user.profile_pic = filename
    remove_managed_file(PROFILE_IMAGE_DIR, previous)
    return serialize_user_read(current_user)


@router.delete("/auth/me/avatar", response_model=UserRead)
def delete_personal_avatar(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> UserRead:
    locked_user = db.query(User).filter(User.id == current_user.id).with_for_update().one()
    previous = locked_user.profile_pic
    locked_user.profile_pic = None
    db.add(locked_user)
    db.commit()
    current_user.profile_pic = None
    remove_managed_file(PROFILE_IMAGE_DIR, previous)
    return serialize_user_read(current_user)


@router.patch("/auth/me/preferences", response_model=UserRead)
def update_preferences(
    payload: PreferenceUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> UserRead:
    current_user.preference_theme = payload.theme
    db.add(current_user)
    db.commit()
    db.refresh(current_user)
    return serialize_user_read(current_user)


@router.post("/auth/change-password")
def change_password(
    payload: PasswordChangeRequest,
    current_user: User = Depends(get_current_user),
    current_session: UserSession = Depends(get_current_user_session),
    db: Session = Depends(get_db),
) -> dict[str, str | int]:
    if not verify_password(payload.current_password, current_user.hashed_password):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Current password is incorrect")
    if verify_password(payload.new_password, current_user.hashed_password):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="New password must be different")

    current_user.hashed_password = hash_password(payload.new_password)
    revoked = (
        db.query(UserSession)
        .filter(UserSession.user_id == current_user.id, UserSession.id != current_session.id)
        .delete(synchronize_session=False)
    )
    db.add(current_user)
    db.commit()
    return {"message": "Password updated", "revoked_sessions": revoked}


@router.put("/auth/me/public-profile", response_model=PublicProfileSettings)
def update_public_profile(
    payload: PublicProfileUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> PublicProfileSettings:
    if payload.enabled:
        if not current_user.public_profile_token:
            current_user.public_profile_token = secrets.token_urlsafe(32)
        current_user.public_profile_enabled = True
        current_user.public_profile_show_best_asset = payload.show_best_asset
    else:
        # Revocation removes and rotates the capability identifier on any future opt-in.
        current_user.public_profile_enabled = False
        current_user.public_profile_show_best_asset = False
        current_user.public_profile_token = None

    db.add(current_user)
    db.commit()
    db.refresh(current_user)
    return PublicProfileSettings(
        enabled=current_user.public_profile_enabled,
        show_best_asset=current_user.public_profile_show_best_asset,
        slug=current_user.public_profile_token if current_user.public_profile_enabled else None,
    )


def _best_asset_symbol(db: Session, user_id: int) -> str | None:
    organization_ids = [
        row[0]
        for row in db.query(OrganizationMembership.organization_id)
        .filter(OrganizationMembership.user_id == user_id)
        .all()
    ]
    organization_trade_filter = (
        (Account.organization_id.in_(organization_ids)) & (Trade.operator_user_id == user_id)
        if organization_ids
        else false()
    )
    row = (
        db.query(Instrument.symbol, func.sum(Trade.net_pnl).label("net_pnl"))
        .join(Trade, Trade.instrument_id == Instrument.id)
        .outerjoin(Account, Trade.account_id == Account.id)
        .filter(
            or_(
                (Account.organization_id.is_(None)) & (Account.owner_user_id == user_id),
                (Trade.account_id.is_(None)) & (Trade.user_id == user_id),
                organization_trade_filter,
            )
        )
        .group_by(Instrument.symbol)
        .order_by(func.sum(Trade.net_pnl).desc(), Instrument.symbol.asc())
        .first()
    )
    return row[0] if row else None


PUBLIC_CACHE_HEADERS = {
    "Cache-Control": "private, no-store, max-age=0",
    "X-Content-Type-Options": "nosniff",
}


def _get_public_user(db: Session, slug: str) -> User:
    if len(slug) != 43 or any(character not in "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-_" for character in slug):
        raise HTTPException(status_code=404, detail="Public profile not found", headers=PUBLIC_CACHE_HEADERS)
    user = (
        db.query(User)
        .filter(User.public_profile_enabled.is_(True), User.public_profile_token == slug)
        .first()
    )
    if user is None:
        raise HTTPException(status_code=404, detail="Public profile not found", headers=PUBLIC_CACHE_HEADERS)
    return user


@router.get("/public/profiles/{slug}", response_model=PublicProfileRead)
def read_public_profile(slug: str, response: Response, db: Session = Depends(get_db)) -> PublicProfileRead:
    response.headers.update(PUBLIC_CACHE_HEADERS)
    user = _get_public_user(db, slug)
    return PublicProfileRead(
        username=user.username,
        profile_pic_url=f"/api/v1/public/profiles/{slug}/avatar" if user.profile_pic else None,
        best_asset=_best_asset_symbol(db, user.id) if user.public_profile_show_best_asset else None,
    )


@router.get("/public/profiles/{slug}/avatar", response_class=FileResponse)
def read_public_profile_avatar(slug: str, db: Session = Depends(get_db)):
    user = _get_public_user(db, slug)
    try:
        path = _managed_png_path(PROFILE_IMAGE_DIR, user.profile_pic)
    except HTTPException as exc:
        raise HTTPException(
            status_code=404,
            detail="Public profile image not found",
            headers=PUBLIC_CACHE_HEADERS,
        ) from exc
    return FileResponse(path, media_type="image/png", headers=PUBLIC_CACHE_HEADERS)
