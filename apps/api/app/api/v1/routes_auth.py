from datetime import datetime, timedelta, timezone
import secrets

from fastapi import APIRouter, Depends, HTTPException, Response, Request, status
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.security import (
    create_session,
    hash_password,
    hash_token,
    invalidate_session,
    verify_password,
)
from app.deps import (
    get_current_user,
    get_current_user_session,
    get_db,
    SESSION_COOKIE_NAME,
)
from app.libs.helpers.users import (
    add_membership,
    build_user,
    find_user_by_identity,
    serialize_user_read,
    set_active_context,
)
from app.models.organization import Organization
from app.models.session import UserSession
from app.models.user import User
from app.services.password_recovery import (
    PasswordResetDelivery,
    PasswordResetDeliveryUnavailable,
    get_password_reset_delivery,
)
from app.schemas.user import UserCreate, UserRead
from app.schemas.auth import (
    ActiveOrganizationUpdateRequest,
    LoginRequest,
    LoginResponse,
    ForgotPasswordRequest,
    ResetPasswordRequest,
)

router = APIRouter(tags=["auth"])

# 30 days
COOKIE_MAX_AGE = 60 * 60 * 24 * 30
RESET_TOKEN_LIFETIME_HOURS = 1
FORGOT_PASSWORD_ACCEPTED = {
    "message": "If the account exists, password reset instructions will be sent"
}


def _as_utc(value: datetime) -> datetime:
    if value.tzinfo is None:
        return value.replace(tzinfo=timezone.utc)
    return value.astimezone(timezone.utc)


@router.post("/register", response_model=UserRead)
def register(
    payload: UserCreate,
    db: Session = Depends(get_db),
) -> UserRead:
    existing = find_user_by_identity(
        db,
        username=payload.username,
        email=payload.email,
    )
    if existing:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Username or email already in use",
        )

    profile_type = payload.profile_type.strip().lower()
    if profile_type not in {"individual", "business"}:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid profile type",
        )

    organization = None
    if profile_type == "business":
        organization_name = (payload.organization_name or "").strip()
        if not organization_name:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Organization name is required for business signup",
            )
        organization = Organization(name=organization_name)
        db.add(organization)
        db.flush()

    user = build_user(
        username=payload.username,
        email=payload.email,
        password=payload.password,
        profile_pic=payload.profile_pic,
    )
    db.add(user)
    db.flush()

    if organization is not None:
        add_membership(
            db,
            user=user,
            organization=organization,
            is_admin=True,
        )

    db.commit()
    db.refresh(user)
    user.active_organization_id = None
    user.active_organization = None
    user.active_scope = "personal"
    user.active_is_organization_admin = False

    return serialize_user_read(user)


@router.post("/login", response_model=LoginResponse)
def login(
    payload: LoginRequest,
    response: Response,
    request: Request,
    db: Session = Depends(get_db),
) -> LoginResponse:

    if not payload.username and not payload.email:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="username or email is required",
        )

    query = db.query(User)
    if payload.username:
        query = query.filter(User.username == payload.username)
    else:  # we already know email is not None here
        query = query.filter(User.email == payload.email)

    user = query.first()
    if not user or not verify_password(payload.password, user.hashed_password):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid credentials",
        )

    user_agent = request.headers.get("user-agent")
    ip_address = request.client.host if request.client else None

    raw_token = create_session(db, user, user_agent, ip_address)

    response.set_cookie(
        key=SESSION_COOKIE_NAME,
        value=raw_token,
        httponly=True,
        secure=settings.cookie_secure,
        samesite=settings.cookie_samesite,
        max_age=COOKIE_MAX_AGE,
        path="/",
    )

    user.active_organization_id = None
    user.active_organization = None
    user.active_scope = "personal"
    user.active_is_organization_admin = False
    return LoginResponse(user=serialize_user_read(user))


@router.post("/logout")
def logout(
    response: Response,
    request: Request,
    db: Session = Depends(get_db),
) -> dict:
    raw_token = request.cookies.get(SESSION_COOKIE_NAME)
    if raw_token:
        invalidate_session(db, raw_token)

    response.delete_cookie(
        key=SESSION_COOKIE_NAME,
        path="/",
        secure=settings.cookie_secure,
        samesite=settings.cookie_samesite,
    )

    return {"message": "Logged out"}

@router.post("/forgot-password", status_code=status.HTTP_202_ACCEPTED)
def forgot_password(
    payload: ForgotPasswordRequest,
    db: Session = Depends(get_db),
    delivery: PasswordResetDelivery = Depends(get_password_reset_delivery),
) -> dict[str, str]:
    try:
        # Check before account lookup so missing delivery configuration cannot
        # disclose whether an email address is registered.
        delivery.ensure_available()
    except PasswordResetDeliveryUnavailable as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Password recovery is temporarily unavailable",
        ) from exc

    user = (
        db.query(User)
        .filter(func.lower(User.email) == str(payload.email).lower())
        .first()
    )
    if user is None:
        return FORGOT_PASSWORD_ACCEPTED

    raw_token = secrets.token_urlsafe(48)
    user.reset_token_hash = hash_token(raw_token)
    user.reset_token_expires_at = datetime.now(timezone.utc) + timedelta(
        hours=RESET_TOKEN_LIFETIME_HOURS
    )
    db.add(user)
    try:
        db.flush()
        delivery.deliver(email=user.email, token=raw_token)
        db.commit()
    except PasswordResetDeliveryUnavailable as exc:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Password recovery is temporarily unavailable",
        ) from exc
    except Exception:
        db.rollback()
        raise

    return FORGOT_PASSWORD_ACCEPTED


@router.post("/reset-password")
def reset_password(
    payload: ResetPasswordRequest,
    db: Session = Depends(get_db),
) -> dict[str, str]:
    user = (
        db.query(User)
        .filter(User.reset_token_hash == hash_token(payload.token))
        .with_for_update()
        .first()
    )
    now = datetime.now(timezone.utc)
    if (
        user is None
        or user.reset_token_expires_at is None
        or _as_utc(user.reset_token_expires_at) <= now
    ):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid or expired reset token",
        )
    if verify_password(payload.new_password, user.hashed_password):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="New password must be different",
        )

    new_password_hash = hash_password(payload.new_password)
    user.hashed_password = new_password_hash
    user.reset_token_hash = None
    user.reset_token_expires_at = None
    db.query(UserSession).filter(UserSession.user_id == user.id).delete(
        synchronize_session=False
    )
    db.add(user)
    db.commit()

    return {"message": "Password reset successful"}

@router.get("/me", response_model=UserRead)
def read_me(
    current_user: User = Depends(get_current_user),
) -> UserRead:
    return serialize_user_read(current_user)


@router.put("/active-organization", response_model=UserRead)
def update_active_organization(
    payload: ActiveOrganizationUpdateRequest,
    current_user: User = Depends(get_current_user),
    current_session=Depends(get_current_user_session),
    db: Session = Depends(get_db),
) -> UserRead:
    updated_session = set_active_context(
        db,
        session=current_session,
        current_user=current_user,
        organization_id=payload.organization_id,
        scope=payload.scope,
    )
    current_user.active_organization_id = updated_session.active_organization_id
    current_user.active_organization = updated_session.active_organization
    current_user.active_scope = updated_session.active_scope
    current_user.active_is_organization_admin = bool(
        updated_session.active_organization_id is not None
        and any(
            membership.organization_id == updated_session.active_organization_id
            and membership.is_admin
            for membership in current_user.memberships
        )
    )
    return serialize_user_read(current_user)
