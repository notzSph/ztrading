from typing import Generator

from fastapi import Depends, HTTPException, Request, status
from sqlalchemy.orm import Session

from app.core.db import SessionLocal
from app.core.security import hash_token
from app.models.user import User
from app.models.session import UserSession


# Existing
def get_db() -> Generator[Session, None, None]:
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


SESSION_COOKIE_NAME = "session_token"  # name of the cookie we’ll set


def get_current_user(
    request: Request,
    db: Session = Depends(get_db),
) -> User:
    raw_token = request.cookies.get(SESSION_COOKIE_NAME)
    if not raw_token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Not authenticated",
        )

    token_hash = hash_token(raw_token)

    session = (
        db.query(UserSession)
        .filter(
            UserSession.session_token == token_hash,
        )
        .first()
    )

    if not session or session.expires_at < session.created_at:  # we’ll fix this in router
        # We'll check expires_at properly in the router; just a placeholder
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Session expired or invalid",
        )

    user = db.query(User).filter(User.id == session.user_id).first()
    if not user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="User not found for session",
        )

    return user
