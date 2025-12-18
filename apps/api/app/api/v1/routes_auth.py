from datetime import datetime, timedelta, timezone
import secrets

from fastapi import APIRouter, Depends, HTTPException, Response, Request, status
from sqlalchemy.orm import Session

from app.core.security import (
    hash_password,
    verify_password,
    create_session,
    invalidate_session,
)
from app.deps import get_db, get_current_user, SESSION_COOKIE_NAME
from app.models.user import User
from app.schemas.user import UserCreate, UserRead
from app.schemas.auth import (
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
    existing = (
        db.query(User)
        .filter(
            (User.username == payload.username) | (User.email == payload.email)
        )
        .first()
    )
    if existing:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Username or email already in use",
        )

    user = User(
        username=payload.username,
        email=payload.email,
        hashed_password=hash_password(payload.password),
        profile_pic=payload.profile_pic,
    )
    db.add(user)
    db.commit()
    db.refresh(user)

    return user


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

    is_prod = False  # TODO: set to True in prod with HTTPS

    response.set_cookie(
        key=SESSION_COOKIE_NAME,
        value=raw_token,
        httponly=True,
        secure=is_prod,
        samesite="lax",
        max_age=COOKIE_MAX_AGE,
        path="/",
    )

    return LoginResponse(user=user)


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

    db.add(user)
    db.commit()

    return {"message": "Password reset successful"}

@router.get("/me", response_model=UserRead)
def read_me(
    current_user: User = Depends(get_current_user),
) -> UserRead:
    return current_user

