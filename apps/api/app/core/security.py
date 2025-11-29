# apps/api/app/core/security.py
import hashlib
import hmac
import os
import secrets
from datetime import datetime, timedelta, timezone

from sqlalchemy.orm import Session

from app.models.user import User
from app.models.session import UserSession


# ---- Password hashing using scrypt (similar to your TS code) ----

SCRYPT_N = 2**14  # CPU/memory cost
SCRYPT_R = 8
SCRYPT_P = 1
SCRYPT_DKLEN = 64
SALT_BYTES = 16


def hash_password(password: str) -> str:
    """
    Hash a password using scrypt with a random salt.
    Stored format: "<salt_hex>:<key_hex>"
    """
    salt = os.urandom(SALT_BYTES)
    key = hashlib.scrypt(
        password.encode("utf-8"),
        salt=salt,
        n=SCRYPT_N,
        r=SCRYPT_R,
        p=SCRYPT_P,
        dklen=SCRYPT_DKLEN,
    )
    return f"{salt.hex()}:{key.hex()}"


def verify_password(plain_password: str, stored: str) -> bool:
    """
    Verify a plain password against a stored scrypt hash.
    stored is "<salt_hex>:<key_hex>".
    """
    try:
        salt_hex, key_hex = stored.split(":")
    except ValueError:
        # malformed stored hash
        return False

    salt = bytes.fromhex(salt_hex)
    expected_key = bytes.fromhex(key_hex)

    new_key = hashlib.scrypt(
        plain_password.encode("utf-8"),
        salt=salt,
        n=SCRYPT_N,
        r=SCRYPT_R,
        p=SCRYPT_P,
        dklen=SCRYPT_DKLEN,
    )

    # constant-time compare to avoid timing attacks
    return hmac.compare_digest(new_key, expected_key)


# ---- Session tokens (unchanged) ----

SESSION_TOKEN_BYTES = 32
SESSION_LIFETIME_HOURS = 720


def generate_session_token() -> str:
    """Create a new random raw session token."""
    return secrets.token_urlsafe(SESSION_TOKEN_BYTES)


def hash_token(raw_token: str) -> str:
    """Hash a raw token with SHA-256 (for DB storage)."""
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
    raw_token = generate_session_token()
    token_hash = hash_token(raw_token)

    expires_at = datetime.now(timezone.utc) + timedelta(hours=SESSION_LIFETIME_HOURS)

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
    token_hash = hash_token(raw_token)
    session = db.query(UserSession).filter_by(session_token=token_hash).first()
    if session:
        db.delete(session)
        db.commit()
