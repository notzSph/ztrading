import secrets
import hashlib
from datetime import datetime, timedelta

from passlib.context import CryptContext

from app.models.user import User
from app.models.session import UserSession

from sqlalchemy.orm import Session


# --- Password hashing (bcrypt) ---

pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")


def hash_password(password: str) -> str:
    """Hash a plain password using bcrypt."""
    return pwd_context.hash(password)


def verify_password(plain_password: str, hashed_password: str) -> bool:
    """Verify a plain password against a bcrypt hash."""
    return pwd_context.verify(plain_password, hashed_password)


# --- Session token helpers ---

SESSION_TOKEN_BYTES = 32
SESSION_LIFETIME_HOURS = 720


def generate_session_token() -> str:
    """Create a new random raw session token."""
    return secrets.token_urlsafe(SESSION_TOKEN_BYTES)


def hash_token(raw_token: str) -> str:
    """Hash a raw token with SHA-256, just like your TS hashToken()."""
    return hashlib.sha256(raw_token.encode("utf-8")).hexdigest()


def create_session(
    db: Session,
    user: User,
    user_agent: str | None,
    ip_address: str | None,
) -> str:
    """
    Create a new session for a user:
    - generates a random raw token
    - stores its hash in the DB
    - returns the raw token (to be set in a cookie)
    """
    from app.models.session import UserSession

    raw_token = generate_session_token()
    token_hash = hash_token(raw_token)

    expires_at = datetime.utcnow() + timedelta(hours=SESSION_LIFETIME_HOURS)

    session = UserSession(
        session_token=token_hash,
        user_id=user.id,
        user_agent=user_agent,
        ip_address=ip_address,
        expires_at=expires_at,
    )
    db.add(session)
    db.commit()
    db.refresh(session)

    return raw_token


def invalidate_session(db: Session, raw_token: str) -> None:
    """
    Delete a session from DB given the raw token.
    """
    from app.models.session import UserSession

    token_hash = hash_token(raw_token)
    session = db.query(UserSession).filter_by(session_token=token_hash).first()
    if session:
        db.delete(session)
        db.commit()
