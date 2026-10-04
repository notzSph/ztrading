from __future__ import annotations

from dataclasses import dataclass
from datetime import date, datetime, time, timedelta, timezone
from statistics import median
import numpy as np
import pandas as pd

from app.libs.helpers.timestamps import get_iana_timezone, localize_wall_time
from app.libs.market_calendar import (
    UNKNOWN_CALENDAR,
    MarketWindowAssessment,
    assess_market_window,
    validate_calendar_name,
)
from app.libs.ta.fake_theory import REFERENCE_OPEN, get_sequence_open
from app.libs.ta.session_compare import (
    NEW_YORK_TIMEZONE,
    futures_trading_date,
)

TIME_WINDOWS_MINUTES = (60, 240, 480, 960)
SEQUENCE_CLOCK_START = time(8, 30)
SEQUENCE_CLOCK_INTERVAL_MINUTES = 90
MAX_SEQUENCE_CLOCK_OPTIONS = 64
MAX_SEQUENCE_WINDOWS = 10_000
MAX_DRILLDOWN_ROWS = 250
MAX_SESSION_DETAIL_BARS = 2_000
MAX_SOURCE_BARS = 200_000
OHLC_COLUMNS = ("Open", "High", "Low", "Close")
DEFAULT_SEQUENCE_TIMEZONE = NEW_YORK_TIMEZONE


@dataclass(frozen=True)
class SequenceWindow:
    open_utc: datetime
    close_utc: datetime
    open_local: datetime
    close_local: datetime
    trading_date: date | None


def _sequence_zone(timezone_name: str):
    """Enforce the product invariant: Sequence is always a New York wall clock."""
    if timezone_name != DEFAULT_SEQUENCE_TIMEZONE:
        raise ValueError(
            f"Sequence timezone is fixed to {DEFAULT_SEQUENCE_TIMEZONE}; "
            f"received '{timezone_name}'."
        )
    return get_iana_timezone(DEFAULT_SEQUENCE_TIMEZONE)


def _wall_to_utc(value: datetime, timezone_name: str) -> datetime:
    _sequence_zone(timezone_name)
    return localize_wall_time(
        value,
        DEFAULT_SEQUENCE_TIMEZONE,
        field_name="Sequence clock time",
    )


def sequence_open(
    current_open: datetime,
    *,
    forward: bool,
    timezone_name: str = DEFAULT_SEQUENCE_TIMEZONE,
) -> datetime:
    """Step the legacy New York wall clock and return the aware UTC instant."""
    if current_open.tzinfo is None or current_open.utcoffset() is None:
        raise ValueError("Sequence opens must be timezone-aware instants.")
    zone = _sequence_zone(timezone_name)
    current_wall = current_open.astimezone(zone).replace(tzinfo=None)
    next_wall = get_sequence_open(current_wall, forward=forward)
    return _wall_to_utc(next_wall, timezone_name)


def bracket_sequence_opens(
    now: datetime,
    *,
    timezone_name: str = DEFAULT_SEQUENCE_TIMEZONE,
) -> tuple[datetime, datetime]:
    """Return aware UTC opens framing the fixed New York Sequence clock."""
    zone = _sequence_zone(timezone_name)
    if now.tzinfo is None or now.utcoffset() is None:
        raise ValueError("Sequence clock comparison requires an aware current time.")
    sequence_now = now.astimezone(zone).replace(tzinfo=None)
    current = REFERENCE_OPEN
    while current > sequence_now:
        current = get_sequence_open(current, forward=False)
    following = get_sequence_open(current, forward=True)
    while following <= sequence_now:
        current, following = following, get_sequence_open(following, forward=True)
    return _wall_to_utc(current, timezone_name), _wall_to_utc(following, timezone_name)


def sequence_opens_between(
    first: datetime,
    last: datetime,
    *,
    timezone_name: str = DEFAULT_SEQUENCE_TIMEZONE,
) -> list[datetime]:
    """Generate aware UTC opens whose instants fall in the half-open range."""
    if first.tzinfo is None or first.utcoffset() is None or last.tzinfo is None or last.utcoffset() is None:
        raise ValueError("Sequence range boundaries must be timezone-aware.")
    current, _ = bracket_sequence_opens(first, timezone_name=timezone_name)
    while current > first:
        current = sequence_open(current, forward=False, timezone_name=timezone_name)
    opens: list[datetime] = []
    while current < last:
        if current >= first:
            opens.append(current)
        current = sequence_open(current, forward=True, timezone_name=timezone_name)
    return opens


def _requested_utc_bounds(
    start_date: date,
    end_date: date,
    timezone_name: str,
) -> tuple[datetime, datetime]:
    start = _wall_to_utc(datetime.combine(start_date, time.min), timezone_name)
    end = _wall_to_utc(datetime.combine(end_date + timedelta(days=1), time.min), timezone_name)
    return start, end


def get_sequence_query_bounds(
    start_date: date,
    end_date: date,
    *,
    timezone_name: str = DEFAULT_SEQUENCE_TIMEZONE,
) -> tuple[datetime, datetime]:
    """Cover the prior reference and all observations selected by local open date."""
    requested_start, requested_end = _requested_utc_bounds(start_date, end_date, timezone_name)
    anchors = sequence_opens_between(
        requested_start,
        requested_end,
        timezone_name=timezone_name,
    )
    if not anchors:
        return requested_start - timedelta(days=4), requested_end + timedelta(days=4)
    return (
        sequence_open(anchors[0], forward=False, timezone_name=timezone_name),
        sequence_open(anchors[-1], forward=True, timezone_name=timezone_name),
    )


def _window_for_open(anchor_utc: datetime, timezone_name: str) -> SequenceWindow:
    zone = _sequence_zone(timezone_name)
    close_utc = sequence_open(anchor_utc, forward=True, timezone_name=timezone_name)
    open_local = anchor_utc.astimezone(zone)
    close_local = close_utc.astimezone(zone)
    try:
        trading_date = futures_trading_date(anchor_utc)
    except ValueError:
        trading_date = None
    return SequenceWindow(
        open_utc=anchor_utc.astimezone(timezone.utc),
        close_utc=close_utc.astimezone(timezone.utc),
        open_local=open_local,
        close_local=close_local,
        trading_date=trading_date,
    )


def sequence_clock_options(
    session: SequenceWindow,
    *,
    timezone_name: str = DEFAULT_SEQUENCE_TIMEZONE,
) -> list[dict[str, object]]:
    """Return the fixed 08:30 New York clock followed by 90-minute slots.

    These chart-focus slots are intentionally independent from the legacy
    31h30 Sequence recurrence. Wall labels never shift for DST; each boundary
    is localized independently and returned as an aware UTC instant.
    """
    interval = timedelta(minutes=SEQUENCE_CLOCK_INTERVAL_MINUTES)
    open_wall = session.open_local.replace(tzinfo=None)
    close_wall = session.close_local.replace(tzinfo=None)
    first_wall = datetime.combine(session.open_local.date(), SEQUENCE_CLOCK_START)
    while first_wall > open_wall:
        first_wall -= interval
    while first_wall + interval <= open_wall:
        first_wall += interval

    options: list[dict[str, object]] = []
    start_wall = first_wall
    while start_wall < close_wall and len(options) < MAX_SEQUENCE_CLOCK_OPTIONS:
        end_wall = start_wall + interval
        try:
            start = _wall_to_utc(start_wall, timezone_name)
            end = _wall_to_utc(end_wall, timezone_name)
        except ValueError:
            # A DST transition can make one local slot ambiguous or
            # nonexistent. Do not shift its New York wall label or invent an
            # offset; omit it from the available focus choices.
            start_wall = end_wall
            continue
        if start < session.close_utc and end > session.open_utc:
            options.append({
                "index": len(options),
                "label": start_wall.strftime("%a %m-%d · %H:%M"),
                "start": start,
                "end": end,
                "available": True,
            })
        start_wall = end_wall
    return options


def build_sequence_session_detail(
    df: pd.DataFrame,
    *,
    session_open: datetime,
    timeframe: str,
    timezone_name: str = DEFAULT_SEQUENCE_TIMEZONE,
    market_calendar: str = UNKNOWN_CALENDAR,
    as_of: datetime | None = None,
) -> dict[str, object]:
    """Build a bounded, source-only detail payload for one legacy session."""
    if session_open.tzinfo is None or session_open.utcoffset() is None:
        raise ValueError("session_open must be a timezone-aware instant.")
    anchor = session_open.astimezone(timezone.utc)
    previous, following = bracket_sequence_opens(anchor, timezone_name=timezone_name)
    if anchor != previous:
        raise ValueError("session_open is not an exact legacy Sequence open.")
    session = _window_for_open(anchor, timezone_name)
    from app.libs.regimes import require_aware, timeframe_delta

    source_delta = pd.Timedelta(timeframe_delta(timeframe))
    cutoff = require_aware(as_of or datetime.now(timezone.utc), "as_of")
    if not isinstance(df.index, pd.DatetimeIndex) or df.index.tz is None:
        raise ValueError("Sequence OHLC timestamps must use an aware DatetimeIndex.")
    working = df.copy().sort_index(kind="stable")
    working.index = working.index.tz_convert(timezone.utc)
    working = working.loc[~working.index.duplicated(keep="last")]
    numeric = working.loc[:, list(OHLC_COLUMNS)].apply(pd.to_numeric, errors="coerce")
    finite = np.isfinite(numeric.to_numpy(dtype=float)).all(axis=1)
    structural = (
        (numeric["High"] >= numeric[["Open", "Close", "Low"]].max(axis=1))
        & (numeric["Low"] <= numeric[["Open", "Close", "High"]].min(axis=1))
        & (numeric > 0).all(axis=1)
    )
    complete = working.index + source_delta <= pd.Timestamp(cutoff)
    working = working.loc[finite & structural & complete]
    if working.empty:
        raise ValueError("No complete finite OHLC bars are available for the selected session.")
    analysis = _reference_range_analysis(
        working,
        anchors=[anchor],
        source_delta=source_delta,
        market_calendar=validate_calendar_name(market_calendar),
        completion_cutoff=cutoff,
        timezone_name=timezone_name,
    )
    rows = analysis["drilldown"]["rows"]
    if not rows:
        raise ValueError("The selected Sequence session is unavailable.")
    selected = _window_slice(working, anchor, following)
    total = len(selected)
    selected = selected.iloc[:MAX_SESSION_DETAIL_BARS]
    bars = [
        {
            "time": int(timestamp.timestamp()),
            "timestamp": timestamp.to_pydatetime(),
            "open": float(row["Open"]),
            "high": float(row["High"]),
            "low": float(row["Low"]),
            "close": float(row["Close"]),
        }
        for timestamp, row in selected.iterrows()
    ]
    return {
        "session": rows[0],
        "clock_options": sequence_clock_options(session, timezone_name=timezone_name),
        "bars_total": total,
        "bars_returned": len(bars),
        "truncated": total > len(bars),
        "bars": bars,
    }


def _point_offsets(symbol: str) -> list[float]:
    ticker = symbol.upper()
    if any(item in ticker for item in ("6E", "6B")):
        return [0.00050, 0.00150, 0.00250, 0.00400, 0.00550, 0.00650, 0.00750, 0.00850, 0.00950, 0.01050]
    if any(item in ticker for item in ("ES", "FESX")):
        return [5, 15, 25, 40, 55, 65, 75, 85, 95, 105]
    if any(item in ticker for item in ("NQ", "FDAX")):
        return [20, 60, 100, 160, 220, 260, 300, 340, 380, 420]
    if any(item in ticker for item in ("ZB", "ZN", "ZF")):
        return [0.125, 0.375, 0.625, 1, 1.375, 1.625, 1.875, 2.125, 2.375, 2.625]
    if any(item in ticker for item in ("FGBL", "FGBM", "FBTP", "DX")):
        return [0.05, 0.15, 0.25, 0.4, 0.55, 0.65, 0.75, 0.85, 0.95, 1.05]
    if "YM" in ticker:
        return [40, 120, 200, 320, 440, 520, 600, 680, 760, 840]
    if "GC" in ticker:
        return [1.5, 4.5, 7.5, 12, 16.5, 19.5, 22.5, 25.5, 28.5, 31.5]
    if "CL" in ticker:
        return [0.15, 0.45, 0.75, 1.2, 1.65, 1.95, 2.25, 2.55, 2.85, 3.15]
    return [1]


def _levels(symbol: str, price: float, mode: str) -> list[tuple[str, float, float]]:
    if mode == "percent":
        base = 0.05 if any(item in symbol.upper() for item in ("6E", "6B", "ZB", "ZN", "ZF", "FGBL", "FGBM", "FBTP")) else 0.2 if any(item in symbol.upper() for item in ("CL", "RB", "NG", "BRN")) else 0.1
        offsets = [base * multiplier for multiplier in (1, 3, 5, 8, 11, 13, 15, 17, 19, 21)]
        return [(f"{offset:g}%", price * offset / 100, offset) for offset in offsets]
    offsets = _point_offsets(symbol)
    return [(f"{offset:g}", float(offset), float(offset)) for offset in offsets]


def _first_hit(
    window: pd.DataFrame,
    *,
    side: str,
    level: float,
    anchor_utc: datetime,
) -> tuple[pd.Timestamp | None, float | None]:
    """Return first completed source-bar touch and the existing time-to-hit measure."""
    column = "High" if side == "up" else "Low"
    values = window[column].to_numpy(dtype=float)
    matches = np.flatnonzero(values >= level) if side == "up" else np.flatnonzero(values <= level)
    if len(matches) == 0:
        return None, None
    hit_at = window.index[int(matches[0])]
    minutes = max(0.0, (hit_at - anchor_utc).total_seconds() / 60)
    return hit_at, minutes


def _distribution(values: list[float]) -> dict[str, object]:
    """Summarize a bounded list without manufacturing values for unavailable ranges."""
    if not values:
        return {
            "samples": 0,
            "average": None,
            "median": None,
            "minimum": None,
            "maximum": None,
            "p25": None,
            "p75": None,
            "p90": None,
        }
    array = np.asarray(values, dtype=float)
    return {
        "samples": len(values),
        "average": float(array.mean()),
        "median": float(np.median(array)),
        "minimum": float(array.min()),
        "maximum": float(array.max()),
        "p25": float(np.percentile(array, 25)),
        "p75": float(np.percentile(array, 75)),
        "p90": float(np.percentile(array, 90)),
    }


def _window_slice(df: pd.DataFrame, start: datetime, end: datetime) -> pd.DataFrame:
    left = int(df.index.searchsorted(pd.Timestamp(start), side="left"))
    right = int(df.index.searchsorted(pd.Timestamp(end), side="left"))
    return df.iloc[left:right]


def _assess_window(
    window: pd.DataFrame,
    *,
    start: datetime,
    end: datetime,
    source_delta: pd.Timedelta | None,
    market_calendar: str,
) -> MarketWindowAssessment | None:
    if source_delta is None:
        return None
    return assess_market_window(
        window,
        start=start,
        end=end,
        timeframe_delta=source_delta.to_pytimedelta(),
        calendar_name=market_calendar,
    )


def _reference_range_analysis(
    df: pd.DataFrame,
    *,
    anchors: list[datetime],
    source_delta: pd.Timedelta | None,
    market_calendar: str,
    completion_cutoff: datetime | None,
    timezone_name: str,
) -> dict[str, object]:
    """Evaluate prior-sequence range boundaries in the following sequence window."""
    level_stats = {
        side: {
            "side": side,
            "label": "projected_up_1r" if side == "up" else "projected_down_1r",
            "eligible": 0,
            "touches": 0,
            "censored": 0,
            "truncated": 0,
            "unavailable": 0,
            "minutes": [],
            "within": {minutes: 0 for minutes in TIME_WINDOWS_MINUTES},
        }
        for side in ("up", "down")
    }
    status_counts = {"completed": 0, "truncated": 0, "unavailable": 0}
    unavailable_reasons = {
        "reference_not_fully_known": 0,
        "missing_reference_bars": 0,
        "missing_evaluation_bars": 0,
        "reference_boundary_gap": 0,
        "reference_internal_gap": 0,
        "evaluation_boundary_gap": 0,
        "evaluation_internal_gap": 0,
        "reference_missing_active_bars": 0,
        "reference_unclassified_gap": 0,
        "reference_unexpected_bars": 0,
        "evaluation_missing_active_bars": 0,
        "evaluation_unclassified_gap": 0,
        "evaluation_unexpected_bars": 0,
        "zero_reference_range": 0,
    }
    order_counts = {
        "none": 0,
        "up_only": 0,
        "down_only": 0,
        "up_then_down": 0,
        "down_then_up": 0,
        "unknown_same_source_bar": 0,
    }
    upper_excursions: list[float] = []
    lower_excursions: list[float] = []
    session_rows: list[dict[str, object]] = []

    for anchor_utc in anchors:
        evaluation_window = _window_for_open(anchor_utc, timezone_name)
        next_utc = evaluation_window.close_utc
        reference_utc = sequence_open(
            anchor_utc,
            forward=False,
            timezone_name=timezone_name,
        )
        reference = _window_slice(df, reference_utc, anchor_utc)
        evaluation = _window_slice(df, anchor_utc, next_utc)
        reference_assessment = _assess_window(
            reference,
            start=reference_utc,
            end=anchor_utc,
            source_delta=source_delta,
            market_calendar=market_calendar,
        )
        evaluation_assessment = _assess_window(
            evaluation,
            start=anchor_utc,
            end=next_utc,
            source_delta=source_delta,
            market_calendar=market_calendar,
        )

        row: dict[str, object] = {
            "reference_open": reference_utc,
            "sequence_open": anchor_utc,
            "sequence_close": next_utc,
            "sequence_open_local": evaluation_window.open_local,
            "sequence_close_local": evaluation_window.close_local,
            "trading_date": evaluation_window.trading_date,
            "status": "unavailable",
            "unavailable_reason": None,
            "reference_bars": int(len(reference)),
            "evaluation_bars": int(len(evaluation)),
            "reference_high": None,
            "reference_low": None,
            "reference_range": None,
            "projected_up_level": None,
            "projected_down_level": None,
            "up_state": "unavailable",
            "down_state": "unavailable",
            "up_touched": None,
            "down_touched": None,
            "up_touch_at": None,
            "down_touch_at": None,
            "up_minutes_to_hit": None,
            "down_minutes_to_hit": None,
            "touch_order": None,
            "upper_excursion_range_units": None,
            "lower_excursion_range_units": None,
        }

        # The half-open reference must be fully completed before evaluation.
        # Explicit calendars remove only scheduled closed periods; unknown
        # calendars conservatively require every wall-clock cadence slot.
        if completion_cutoff is not None and anchor_utc > completion_cutoff:
            reason = "reference_not_fully_known"
        elif reference.empty:
            reason = "missing_reference_bars"
        elif reference_assessment is not None and reference_assessment.unexpected_bar_opens:
            reason = "reference_unexpected_bars"
        elif reference_assessment is not None and reference_assessment.missing_expected_active_bars:
            reason = (
                "reference_unclassified_gap"
                if market_calendar == UNKNOWN_CALENDAR
                else "reference_missing_active_bars"
            )
        else:
            reference_high = float(reference["High"].max())
            reference_low = float(reference["Low"].min())
            reference_range = reference_high - reference_low
            row.update(
                {
                    "reference_high": reference_high,
                    "reference_low": reference_low,
                    "reference_range": reference_range,
                    "projected_up_level": reference_high + reference_range,
                    "projected_down_level": reference_low - reference_range,
                }
            )
            if reference_range <= 0:
                reason = "zero_reference_range"
            elif completion_cutoff is not None and next_utc > completion_cutoff:
                reason = None
                row.update({"status": "truncated", "up_state": "truncated", "down_state": "truncated"})
                status_counts["truncated"] += 1
                level_stats["up"]["truncated"] += 1
                level_stats["down"]["truncated"] += 1
                session_rows.append(row)
                continue
            elif evaluation.empty:
                reason = "missing_evaluation_bars"
            elif evaluation_assessment is not None and evaluation_assessment.unexpected_bar_opens:
                reason = "evaluation_unexpected_bars"
            elif evaluation_assessment is not None and evaluation_assessment.missing_expected_active_bars:
                reason = (
                    "evaluation_unclassified_gap"
                    if market_calendar == UNKNOWN_CALENDAR
                    else "evaluation_missing_active_bars"
                )
            else:
                reason = None

        if reason is not None:
            unavailable_reasons[reason] += 1
            status_counts["unavailable"] += 1
            level_stats["up"]["unavailable"] += 1
            level_stats["down"]["unavailable"] += 1
            row["unavailable_reason"] = reason
            session_rows.append(row)
            continue

        reference_high = float(row["reference_high"])
        reference_low = float(row["reference_low"])
        reference_range = float(row["reference_range"])
        up_at, up_minutes = _first_hit(
            evaluation,
            side="up",
            level=float(row["projected_up_level"]),
            anchor_utc=anchor_utc,
        )
        down_at, down_minutes = _first_hit(
            evaluation,
            side="down",
            level=float(row["projected_down_level"]),
            anchor_utc=anchor_utc,
        )
        up_touched = up_at is not None
        down_touched = down_at is not None

        for side, touched, hit_at, hit_minutes in (
            ("up", up_touched, up_at, up_minutes),
            ("down", down_touched, down_at, down_minutes),
        ):
            entry = level_stats[side]
            entry["eligible"] += 1
            if touched:
                entry["touches"] += 1
                entry["minutes"].append(float(hit_minutes))
                for cutoff in TIME_WINDOWS_MINUTES:
                    if float(hit_minutes) <= cutoff:
                        entry["within"][cutoff] += 1
            else:
                entry["censored"] += 1
            row[f"{side}_state"] = "completed" if touched else "censored"
            row[f"{side}_touched"] = touched
            row[f"{side}_touch_at"] = hit_at
            row[f"{side}_minutes_to_hit"] = hit_minutes

        if up_touched and down_touched:
            if up_at == down_at:
                touch_order = "unknown_same_source_bar"
            elif up_at < down_at:
                touch_order = "up_then_down"
            else:
                touch_order = "down_then_up"
        elif up_touched:
            touch_order = "up_only"
        elif down_touched:
            touch_order = "down_only"
        else:
            touch_order = "none"
        order_counts[touch_order] += 1

        upper_excursion = max(float(evaluation["High"].max()) - reference_high, 0.0) / reference_range
        lower_excursion = max(reference_low - float(evaluation["Low"].min()), 0.0) / reference_range
        upper_excursions.append(upper_excursion)
        lower_excursions.append(lower_excursion)
        row.update(
            {
                "status": "completed",
                "touch_order": touch_order,
                "upper_excursion_range_units": upper_excursion,
                "lower_excursion_range_units": lower_excursion,
            }
        )
        status_counts["completed"] += 1
        session_rows.append(row)

    completed = status_counts["completed"]
    projected_levels = []
    for side in ("up", "down"):
        entry = level_stats[side]
        eligible = int(entry["eligible"])
        touches = int(entry["touches"])
        hit_minutes = entry["minutes"]
        projected_levels.append(
            {
                "side": side,
                "label": entry["label"],
                "touch_convention": "High >= level" if side == "up" else "Low <= level",
                "eligible": eligible,
                "touches": touches,
                "censored": int(entry["censored"]),
                "truncated": int(entry["truncated"]),
                "unavailable": int(entry["unavailable"]),
                "touch_probability": touches / eligible if eligible else None,
                "touch_rate": touches / eligible * 100 if eligible else None,
                "average_minutes_to_hit": sum(hit_minutes) / len(hit_minutes) if hit_minutes else None,
                "median_minutes_to_hit": median(hit_minutes) if hit_minutes else None,
                "hit_rates_by_time": [
                    {
                        "minutes": cutoff,
                        "eligible": eligible,
                        "touches": int(count),
                        "probability": count / eligible if eligible else None,
                        "hit_rate": count / eligible * 100 if eligible else None,
                    }
                    for cutoff, count in entry["within"].items()
                ],
            }
        )

    drilldown_rows = session_rows[:MAX_DRILLDOWN_ROWS]
    return {
        "definitions": {
            "reference_window": "The immediately preceding Sequence window is sliced [reference_open, sequence_open) by aware UTC instants and must be fully completed before evaluation begins.",
            "availability": "With an explicit calendar, all expected active-session bars must exist and scheduled closures are allowed; with calendar unknown, every absent wall-clock cadence slot is conservatively unavailable.",
            "window_clock": "Sequence opens advance on the fixed America/New_York local wall clock; stored bars and joins use aware UTC instants, so DST can change a window's actual elapsed duration without moving the declared wall schedule.",
            "projected_levels": "The completed reference range R = high - low is projected one full R beyond each boundary: high + R and low - R.",
            "touch": "Completed OHLC source bars touch up when High >= level and down when Low <= level; no ticks or intrabar path are inferred.",
            "states": "completed has a fully observed evaluation window; censored means an eligible level was not touched; truncated lacks coverage through sequence close; unavailable lacks a fully known usable reference or evaluation.",
            "ordering": "Up/down order is known only across distinct source bars; touches first observed on the same bar are unknown.",
            "range_units": "Excursion beyond each projected boundary divided by the preceding reference range; zero ranges are unavailable.",
        },
        "candidate_sessions": len(session_rows),
        "eligible_sessions": completed,
        "status_counts": status_counts,
        "observation_state_counts": {
            "completed": sum(int(level["touches"]) for level in level_stats.values()),
            "censored": sum(int(level["censored"]) for level in level_stats.values()),
            "truncated": sum(int(level["truncated"]) for level in level_stats.values()),
            "unavailable": sum(int(level["unavailable"]) for level in level_stats.values()),
        },
        "unavailable_reason_counts": unavailable_reasons,
        "projected_levels": projected_levels,
        "touch_order_distribution": [
            {
                "order": order,
                "count": count,
                "eligible": completed,
                "probability": count / completed if completed else None,
            }
            for order, count in order_counts.items()
        ],
        "excursions": {
            "eligible": completed,
            "unavailable_zero_range": unavailable_reasons["zero_reference_range"],
            "upper_range_units": _distribution(upper_excursions),
            "lower_range_units": _distribution(lower_excursions),
        },
        "drilldown": {
            "limit": MAX_DRILLDOWN_ROWS,
            "total_count": len(session_rows),
            "returned_count": len(drilldown_rows),
            "omitted_count": len(session_rows) - len(drilldown_rows),
            "rows": drilldown_rows,
        },
    }


def build_sequence_analysis(
    df: pd.DataFrame,
    *,
    symbol: str,
    start_date: date,
    end_date: date,
    level_mode: str,
    timeframe: str | None = None,
    as_of: datetime | None = None,
    timezone_name: str = DEFAULT_SEQUENCE_TIMEZONE,
    market_calendar: str = UNKNOWN_CALENDAR,
) -> dict[str, object]:
    if df.empty:
        raise ValueError("No OHLC data is available.")
    if level_mode not in {"points", "percent"}:
        raise ValueError("Level mode must be points or percent.")
    if end_date < start_date:
        raise ValueError("End date must not precede start date.")
    zone = _sequence_zone(timezone_name)
    calendar_name = validate_calendar_name(market_calendar)
    missing_columns = [column for column in OHLC_COLUMNS if column not in df.columns]
    if missing_columns:
        raise ValueError(f"OHLC data is missing required columns: {', '.join(missing_columns)}.")
    if not isinstance(df.index, pd.DatetimeIndex):
        raise ValueError("OHLC data must use a DatetimeIndex.")
    if len(df) > MAX_SOURCE_BARS:
        raise ValueError(f"Sequence request exceeds the {MAX_SOURCE_BARS} source-bar computation limit.")

    loaded_rows = len(df)
    df = df.sort_index()
    if df.index.tz is None:
        raise ValueError("Sequence OHLC timestamps must include a timezone.")
    df.index = df.index.tz_convert(timezone.utc)
    duplicate_rows = int(df.index.duplicated(keep=False).sum())
    if df.index.has_duplicates:
        df = df.loc[~df.index.duplicated(keep="last")]
    numeric_ohlc = df.loc[:, list(OHLC_COLUMNS)].apply(pd.to_numeric, errors="coerce")
    finite_ohlc = np.isfinite(numeric_ohlc.to_numpy(dtype=float)).all(axis=1)
    non_finite_rows = int((~finite_ohlc).sum())
    df = df.loc[finite_ohlc]
    numeric_ohlc = numeric_ohlc.loc[finite_ohlc]
    structurally_valid = (
        (numeric_ohlc["High"] >= numeric_ohlc[["Open", "Close", "Low"]].max(axis=1))
        & (numeric_ohlc["Low"] <= numeric_ohlc[["Open", "Close", "High"]].min(axis=1))
        & (numeric_ohlc > 0).all(axis=1)
    )
    invalid_ohlc_rows = int((~structurally_valid).sum())
    df = df.loc[structurally_valid]
    incomplete_rows = 0
    completion_cutoff = None
    source_delta = None
    if timeframe is not None:
        from app.libs.regimes import require_aware, timeframe_delta

        completion_cutoff = require_aware(as_of or datetime.now(timezone.utc), "as_of")
        source_delta = pd.Timedelta(timeframe_delta(timeframe))
        complete = df.index + source_delta <= pd.Timestamp(completion_cutoff)
        incomplete_rows = int((~complete).sum())
        df = df.loc[complete]
    if df.empty:
        raise ValueError("No complete finite OHLC bars are available.")

    requested_start, requested_end = _requested_utc_bounds(
        start_date,
        end_date,
        timezone_name,
    )
    if requested_end - requested_start > timedelta(hours=31, minutes=30) * MAX_SEQUENCE_WINDOWS:
        raise ValueError(f"Sequence request exceeds the {MAX_SEQUENCE_WINDOWS} window computation limit.")
    anchors = sequence_opens_between(
        requested_start,
        requested_end,
        timezone_name=timezone_name,
    )
    if len(anchors) > MAX_SEQUENCE_WINDOWS:
        raise ValueError(f"Sequence request exceeds the {MAX_SEQUENCE_WINDOWS} window computation limit.")
    stats: dict[tuple[str, str], dict[str, object]] = {}
    combos: dict[tuple[str, str], int] = {}
    samples = 0

    scheduled_closed_bar_slots = 0
    missing_expected_active_bars = 0
    unclassified_gap_slots = 0
    unexpected_bar_opens = 0
    calendar_timezone: str | None = None
    completed_windows = 0
    truncated_windows = 0
    unavailable_windows = 0
    missing_sequence_open_bar_windows = 0

    for anchor_utc in anchors:
        sequence_window = _window_for_open(anchor_utc, timezone_name)
        next_utc = sequence_window.close_utc
        window = _window_slice(df, anchor_utc, next_utc)
        assessment = _assess_window(
            window,
            start=anchor_utc,
            end=next_utc,
            source_delta=source_delta,
            market_calendar=calendar_name,
        )
        if assessment is not None and assessment.report.get("calendar_timezone") is not None:
            calendar_timezone = str(assessment.report["calendar_timezone"])
        if completion_cutoff is not None and next_utc > completion_cutoff:
            truncated_windows += 1
            continue
        if window.empty:
            unavailable_windows += 1
            missing_sequence_open_bar_windows += 1
            continue
        if window.index[0] != pd.Timestamp(anchor_utc):
            # Legacy level bands are anchored to the Sequence-open price. Do
            # not silently substitute the first later bar when that instant is
            # scheduled closed or missing.
            unavailable_windows += 1
            missing_sequence_open_bar_windows += 1
            continue
        if assessment is not None:
            if assessment.scheduled_closed_bar_slots is not None:
                scheduled_closed_bar_slots += assessment.scheduled_closed_bar_slots
            if calendar_name == UNKNOWN_CALENDAR:
                unclassified_gap_slots += assessment.missing_expected_active_bars
            else:
                missing_expected_active_bars += assessment.missing_expected_active_bars
            unexpected_bar_opens += assessment.unexpected_bar_opens
            if not assessment.complete:
                unavailable_windows += 1
                continue
        completed_windows += 1
        samples += 1
        open_price = float(window["Open"].iloc[0])
        furthest = {"up": "—", "down": "—"}
        for label, offset, raw_offset in _levels(symbol, open_price, level_mode):
            for side, target in (("up", open_price + offset), ("down", open_price - offset)):
                key = (side, label)
                entry = stats.setdefault(key, {"side": side, "label": label, "offset": raw_offset, "hits": 0, "minutes": [], "within": {minutes: 0 for minutes in TIME_WINDOWS_MINUTES}})
                _, minutes = _first_hit(window, side=side, level=target, anchor_utc=anchor_utc)
                if minutes is None:
                    continue
                entry["hits"] = int(entry["hits"]) + 1
                entry["minutes"].append(minutes)
                for cutoff in TIME_WINDOWS_MINUTES:
                    if minutes <= cutoff:
                        entry["within"][cutoff] = int(entry["within"][cutoff]) + 1
                furthest[side] = label
        combos[(furthest["down"], furthest["up"])] = combos.get((furthest["down"], furthest["up"]), 0) + 1

    rows = []
    for entry in stats.values():
        hit_minutes = entry["minutes"]
        rows.append({
            "side": entry["side"], "label": entry["label"], "offset": entry["offset"], "samples": samples,
            "hits": entry["hits"], "hit_rate": (entry["hits"] / samples * 100) if samples else 0,
            "average_minutes_to_hit": (sum(hit_minutes) / len(hit_minutes)) if hit_minutes else None,
            "median_minutes_to_hit": median(hit_minutes) if hit_minutes else None,
            "hit_rates_by_time": [{"minutes": cutoff, "hit_rate": (count / samples * 100) if samples else 0} for cutoff, count in entry["within"].items()],
        })
    rows.sort(key=lambda row: (row["side"], float(row["offset"])))
    combination_rows = [{"furthest_down": down, "furthest_up": up, "count": count, "rate": count / samples * 100 if samples else 0} for (down, up), count in combos.items()]
    combination_rows.sort(key=lambda row: row["count"], reverse=True)
    return {
        "total_samples": samples,
        "rows": rows,
        "combinations": combination_rows,
        "source_contract": {
            "timestamp_semantics": "bar_open_utc",
            "completed_bar_rule": (
                "bar_open + timeframe <= as_of"
                if timeframe is not None
                else "caller-supplied completed bars; timeframe was unavailable for independent cutoff enforcement"
            ),
            "as_of": completion_cutoff.isoformat() if completion_cutoff is not None else None,
            "timezone": timezone_name,
            "timezone_offset_at_as_of": (
                completion_cutoff.astimezone(zone).strftime("%z")
                if completion_cutoff is not None
                else None
            ),
            "requested_date_semantics": "inclusive America/New_York local dates of Sequence opens",
            "calendar": calendar_name,
            "calendar_timezone": calendar_timezone,
            "calendar_source": "explicit request parameter used only for data-coverage classification; never inferred from symbol and never changes Sequence opens",
            "sequence_clock_policy": "The legacy 31h30 local-wall interval and single 48h weekend skip are always constructed in America/New_York local wall time; only conversion of those wall times to UTC changes across DST.",
            "dst_policy": "Ambiguous or nonexistent generated local wall times are rejected; offsets are never hardcoded or guessed.",
            "trading_day_policy": "Canonical America/New_York 18:00-17:00 futures trading-date attribution is used; opens in the 17:00-18:00 maintenance interval have no trading_date.",
            "duration_units": "actual elapsed minutes between UTC instants from Sequence open to touched bar open; distinct from the New York wall-clock schedule",
            "join_key_policy": "reference_open, sequence_open, sequence_close and touch timestamps are aware absolute UTC instants; local timestamps and trading_date are labels only",
            "gap_policy": (
                "explicit exchange schedule distinguishes scheduled closures from missing expected active bars"
                if calendar_name != UNKNOWN_CALENDAR
                else "unknown calendar requires every wall-clock cadence slot; gaps are unavailable and never labeled as closures"
            ),
            "completed_windows": completed_windows,
            "truncated_windows": truncated_windows,
            "unavailable_windows": unavailable_windows,
            "missing_sequence_open_bar_windows": missing_sequence_open_bar_windows,
            "scheduled_closed_bar_slots": scheduled_closed_bar_slots if calendar_name != UNKNOWN_CALENDAR else None,
            "missing_expected_active_bars": missing_expected_active_bars if calendar_name != UNKNOWN_CALENDAR else None,
            "unclassified_gap_slots": unclassified_gap_slots if calendar_name == UNKNOWN_CALENDAR else None,
            "unexpected_bar_opens": unexpected_bar_opens,
            "loaded_rows": loaded_rows,
            "retained_rows": len(df),
            "excluded_duplicate_rows": duplicate_rows,
            "excluded_non_finite_rows": non_finite_rows,
            "excluded_invalid_ohlc_rows": invalid_ohlc_rows,
            "excluded_incomplete_rows": incomplete_rows,
            "input_boundary": "completed OHLC rows only; legacy level bands require a bar exactly at Sequence open and never substitute a later bar; no tick data or intrabar path is inferred",
        },
        "reference_range_analysis": _reference_range_analysis(
            df,
            anchors=anchors,
            source_delta=source_delta,
            market_calendar=calendar_name,
            completion_cutoff=completion_cutoff,
            timezone_name=timezone_name,
        ),
    }
