from __future__ import annotations

from datetime import datetime, timedelta, timezone
from decimal import Decimal, InvalidOperation
import math
from numbers import Real


UTC = timezone.utc
MILLISECONDS_THRESHOLD = Decimal("100000000000")


def as_utc_datetime(value: datetime) -> datetime:
    """Return an aware UTC datetime; database-naive values use the UTC storage contract."""
    if value.tzinfo is None or value.utcoffset() is None:
        return value.replace(tzinfo=UTC)
    return value.astimezone(UTC)


def parse_ohlc_timestamp(value: object) -> datetime:
    """Parse a CSV timestamp as an instant.

    Numeric values are Unix seconds or milliseconds. Text values must include an
    explicit UTC marker or offset; timezone-naive wall times are intentionally
    rejected because the OHLC feed has no source-timezone contract.
    """
    if isinstance(value, bool):
        raise ValueError("CSV contains an invalid timestamp")

    if isinstance(value, datetime):
        if value.tzinfo is None or value.utcoffset() is None:
            raise ValueError("CSV timestamp must include a timezone offset")
        return value.astimezone(UTC)

    number: Decimal | None = None
    if isinstance(value, Real):
        if not math.isfinite(float(value)):
            raise ValueError("CSV contains an invalid timestamp")
        number = Decimal(str(value))
    elif isinstance(value, str):
        text = value.strip()
        if not text:
            raise ValueError("CSV contains an invalid timestamp")
        try:
            number = Decimal(text)
        except InvalidOperation:
            number = None
    else:
        raise ValueError("CSV contains an invalid timestamp")

    if number is not None:
        if not number.is_finite():
            raise ValueError("CSV contains an invalid timestamp")
        seconds = number / 1000 if abs(number) >= MILLISECONDS_THRESHOLD else number
        try:
            return datetime.fromtimestamp(float(seconds), tz=UTC)
        except (OverflowError, OSError, ValueError) as exc:
            raise ValueError("CSV contains an invalid timestamp") from exc

    normalized = text[:-1] + "+00:00" if text.endswith(("Z", "z")) else text
    try:
        parsed = datetime.fromisoformat(normalized)
    except ValueError as exc:
        raise ValueError("CSV contains an invalid timestamp") from exc
    if parsed.tzinfo is None or parsed.utcoffset() is None:
        raise ValueError("CSV timestamp must include a timezone offset")
    return parsed.astimezone(UTC)


def ohlc_query_window(entry_unix_seconds: int, exit_unix_seconds: int) -> tuple[datetime, datetime]:
    """Build the inclusive UTC OHLC selection window around a trade."""
    entry = parse_ohlc_timestamp(entry_unix_seconds)
    exit = parse_ohlc_timestamp(exit_unix_seconds)
    if exit < entry:
        raise ValueError("exit_time must not be before entry_time")
    return entry - timedelta(weeks=8), exit + timedelta(days=1)
