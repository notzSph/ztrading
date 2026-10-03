from __future__ import annotations

from fastapi import Depends, HTTPException, status
from pydantic import EmailStr, TypeAdapter, ValidationError

from app.core.config import settings
from app.deps import get_current_user
from app.models.user import User


MAX_ALLOWLIST_BYTES = 4096
MAX_ALLOWLIST_ENTRIES = 100
_EMAIL_ADAPTER = TypeAdapter(EmailStr)


def _tokens(raw: str) -> list[str]:
    if not isinstance(raw, str) or len(raw.encode("utf-8")) > MAX_ALLOWLIST_BYTES:
        raise ValueError("invalid allowlist")
    if not raw:
        return []
    values = [value.strip() for value in raw.split(",")]
    if any(not value for value in values) or len(values) > MAX_ALLOWLIST_ENTRIES:
        raise ValueError("invalid allowlist")
    return values


def _configured_writers() -> tuple[set[int], set[str]]:
    user_ids: set[int] = set()
    for value in _tokens(settings.ohlc_writer_user_ids):
        if not value.isascii() or not value.isdecimal():
            raise ValueError("invalid allowlist")
        user_id = int(value)
        if user_id <= 0 or str(user_id) != value:
            raise ValueError("invalid allowlist")
        user_ids.add(user_id)

    emails: set[str] = set()
    for value in _tokens(settings.ohlc_writer_emails):
        try:
            validated = str(_EMAIL_ADAPTER.validate_python(value))
        except ValidationError as exc:
            raise ValueError("invalid allowlist") from exc
        emails.add(validated.casefold())

    return user_ids, emails


def require_ohlc_writer(
    current_user: User = Depends(get_current_user),
) -> User:
    """Authorize writes to the shared OHLC dataset from server configuration."""
    try:
        user_ids, emails = _configured_writers()
    except (TypeError, ValueError):
        user_ids, emails = set(), set()

    user_id = getattr(current_user, "id", None)
    normalized_email = (getattr(current_user, "email", None) or "").strip().casefold()
    if user_id not in user_ids and normalized_email not in emails:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="OHLC writer access is required",
        )
    return current_user
