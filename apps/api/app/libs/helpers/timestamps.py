from __future__ import annotations

from datetime import datetime, timedelta, timezone
from decimal import Decimal, InvalidOperation
import math
from numbers import Real
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError


UTC = timezone.utc
MILLISECONDS_THRESHOLD = Decimal("100000000000")


def as_utc_datetime(value: datetime) -> datetime:
    """Return an aware UTC datetime; database-naive values use the UTC storage contract."""
    if value.tzinfo is None or value.utcoffset() is None:
        return value.replace(tzinfo=UTC)
    return value.astimezone(UTC)


def get_iana_timezone(name: str) -> ZoneInfo:
    """Resolve a user-selected IANA timezone without applying a fallback."""
    if not isinstance(name, str) or not name or name != name.strip():
        raise ValueError(
            "source_timezone must be a valid IANA timezone, "
            "for example America/New_York"
        )
    try:
        return ZoneInfo(name)
    except (ZoneInfoNotFoundError, ValueError) as exc:
        raise ValueError(
            f"source_timezone '{name}' is not a valid IANA timezone"
        ) from exc


def localize_wall_time(
    value: datetime,
    timezone_name: str,
    *,
    field_name: str = "timestamp",
) -> datetime:
    """Interpret one naive wall time in an explicitly selected timezone.

    Ambiguous and nonexistent DST wall times are rejected rather than guessed or
    shifted. Aware datetimes are already instants and are only converted to UTC.
    """
    if value.tzinfo is not None and value.utcoffset() is not None:
        return value.astimezone(UTC)

    zone = get_iana_timezone(timezone_name)
    candidates: list[datetime] = []
    for fold in (0, 1):
        candidate = value.replace(tzinfo=zone, fold=fold)
        round_trip = candidate.astimezone(UTC).astimezone(zone)
        if round_trip.replace(tzinfo=None) == value and round_trip.fold == fold:
            candidates.append(candidate)

    if not candidates:
        raise ValueError(
            f"{field_name} '{value.isoformat(sep=' ')}' does not exist in "
            f"{timezone_name} because of a DST transition"
        )
    if (
        len(candidates) == 2
        and candidates[0].utcoffset() != candidates[1].utcoffset()
    ):
        raise ValueError(
            f"{field_name} '{value.isoformat(sep=' ')}' is ambiguous in "
            f"{timezone_name} because of a DST transition"
        )
    return candidates[0].astimezone(UTC)


def localize_trade_wall_time(value: datetime, source_timezone: str) -> datetime:
    """Interpret one naive broker wall time in an explicitly selected timezone."""
    return localize_wall_time(
        value,
        source_timezone,
        field_name="timestamp",
    )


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
