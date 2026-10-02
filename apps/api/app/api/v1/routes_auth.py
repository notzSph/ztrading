from datetime import datetime, timedelta, timezone
import secrets

from fastapi import APIRouter, Depends, HTTPException, Response, Request, status
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.security import (
    create_session,
    hash_password,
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

@router.post("/forgot-password")
def forgot_password(
    payload: ForgotPasswordRequest,
    db: Session = Depends(get_db),
) -> dict:
    user = db.query(User).filter(User.email == payload.email).first()

    # TODO: For dev we return 404 if not found; in prod you’d usually always return 200.
    if not user:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="User not found",
        )

    token = secrets.token_urlsafe(32)
    user.reset_token = token
    user.reset_token_expires_at = datetime.now(timezone.utc) + timedelta(
        hours=RESET_TOKEN_LIFETIME_HOURS
    )

    db.add(user)
    db.commit()

    # TODO In Prod: send email with link containing token + user_id.
    # For now we return them so you can copy/paste into the frontend URL.
    return {
        "message": "Password reset token generated",
        "token": token,
        "user_id": user.id,
    }

@router.post("/reset-password")
def reset_password(
    payload: ResetPasswordRequest,
    db: Session = Depends(get_db),
) -> dict:
    user = db.query(User).filter(User.id == payload.user_id).first()
    if not user or user.reset_token != payload.token:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid reset token or user",
        )

    if (
        user.reset_token_expires_at is None
        or user.reset_token_expires_at < datetime.now(timezone.utc)
    ):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Reset token has expired",
        )

    user.hashed_password = hash_password(payload.new_password)
    user.reset_token = None
    user.reset_token_expires_at = None

    db.query(UserSession).filter(UserSession.user_id == user.id).delete(synchronize_session=False)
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
