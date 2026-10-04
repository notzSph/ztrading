"""Explicit market-calendar continuity for stored bar-open OHLC feeds.

Calendar identities are caller supplied and never inferred from symbols.  Known
exchange calendars use exchange_calendars schedules (including holidays, DST and
early closes).  The unknown fallback never labels a wall-clock gap as a closure:
it starts a new contiguous segment instead.
"""
from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from typing import Any

import pandas as pd

UNKNOWN_CALENDAR = "unknown"
CONTINUOUS_CALENDAR = "24/7"
MARKET_CALENDAR_VERSION = 1


@dataclass(frozen=True)
class ContinuityResult:
    frame: pd.DataFrame
    report: dict[str, Any]


@dataclass(frozen=True)
class MarketWindowAssessment:
    complete: bool
    expected_bar_opens: int
    observed_bar_opens: int
    missing_expected_active_bars: int
    unexpected_bar_opens: int
    scheduled_closed_bar_slots: int | None
    report: dict[str, Any]


def validate_calendar_name(name: str) -> str:
    normalized = name.strip()
    if normalized == UNKNOWN_CALENDAR:
        return normalized
    try:
        import exchange_calendars as xcals
        xcals.get_calendar(normalized)
    except ImportError as exc:
        raise RuntimeError("dependency_unavailable:exchange-calendars is required for explicit calendars") from exc
    except (KeyError, ValueError) as exc:
        raise ValueError(f"unknown market calendar '{normalized}'") from exc
    return normalized


def _expected_opens_for_bounds(
    first: pd.Timestamp,
    end: pd.Timestamp,
    delta: pd.Timedelta,
    calendar_name: str,
) -> tuple[pd.DatetimeIndex, dict[str, Any]]:
    if delta >= pd.Timedelta(days=1) and calendar_name != CONTINUOUS_CALENDAR:
        raise ValueError("exchange-calendar continuity currently requires an intraday timeframe; use calendar 'unknown' for daily/weekly feeds")
    import exchange_calendars as xcals

    calendar = xcals.get_calendar(calendar_name)
    schedule_start = (first - pd.Timedelta(days=3)).date().isoformat()
    schedule_end = (end + pd.Timedelta(days=3)).date().isoformat()
    schedule = calendar.schedule.loc[schedule_start:schedule_end]
    expected_parts: list[pd.DatetimeIndex] = []
    early_close_sessions = 0
    regular_duration: pd.Timedelta | None = None
    if len(schedule):
        durations = schedule["close"] - schedule["open"]
        regular_duration = durations.mode().iloc[0] if not durations.mode().empty else durations.max()
    for _, session in schedule.iterrows():
        opened = pd.Timestamp(session["open"]).tz_convert("UTC")
        closed = pd.Timestamp(session["close"]).tz_convert("UTC")
        if regular_duration is not None and closed - opened < regular_duration:
            early_close_sessions += 1
        if closed - opened < delta:
            continue
        starts = pd.date_range(opened, closed - delta, freq=delta, tz="UTC")
        break_start = session.get("break_start")
        break_end = session.get("break_end")
        if pd.notna(break_start) and pd.notna(break_end):
            break_start = pd.Timestamp(break_start).tz_convert("UTC")
            break_end = pd.Timestamp(break_end).tz_convert("UTC")
            starts = starts[((starts + delta) <= break_start) | (starts >= break_end)]
        expected_parts.append(starts)
    if expected_parts:
        expected = expected_parts[0]
        for part in expected_parts[1:]:
            expected = expected.append(part)
        expected = expected[(expected >= first) & (expected < end)].drop_duplicates().sort_values()
    else:
        expected = pd.DatetimeIndex([], tz="UTC")
    return expected, {
        "calendar": calendar.name,
        "calendar_timezone": str(calendar.tz),
        "schedule_sessions_considered": int(len(schedule)),
        "early_close_sessions_considered": early_close_sessions,
    }


def _expected_opens(index: pd.DatetimeIndex, delta: pd.Timedelta, calendar_name: str) -> tuple[pd.DatetimeIndex, dict[str, Any]]:
    return _expected_opens_for_bounds(
        index.min(),
        index.max() + delta,
        delta,
        calendar_name,
    )


def assess_market_window(
    frame: pd.DataFrame,
    *,
    start: datetime,
    end: datetime,
    timeframe_delta: timedelta,
    calendar_name: str,
) -> MarketWindowAssessment:
    """Assess one half-open UTC bar-open window without inventing a calendar.

    An explicit exchange calendar distinguishes scheduled closed slots from
    missing expected active bars. The unknown fallback requires uninterrupted
    wall-clock cadence across the complete window and leaves every gap
    unclassified.
    """
    name = validate_calendar_name(calendar_name)
    if start.tzinfo is None or start.utcoffset() is None or end.tzinfo is None or end.utcoffset() is None:
        raise ValueError("market-window boundaries must be timezone-aware")
    start_utc = pd.Timestamp(start.astimezone(timezone.utc))
    end_utc = pd.Timestamp(end.astimezone(timezone.utc))
    delta = pd.Timedelta(timeframe_delta)
    if end_utc <= start_utc:
        raise ValueError("market-window end must be after start")
    if delta <= pd.Timedelta(0):
        raise ValueError("market-window timeframe must be positive")

    index = pd.DatetimeIndex(frame.index)
    if index.tz is None:
        raise ValueError("market-window observations must use timezone-aware bar-open timestamps")
    index = index.tz_convert("UTC")
    in_window = index[(index >= start_utc) & (index < end_utc)].drop_duplicates().sort_values()
    if name == UNKNOWN_CALENDAR:
        expected = pd.date_range(start_utc, end_utc - delta, freq=delta, tz="UTC")
        calendar_details: dict[str, Any] = {"calendar": name, "calendar_timezone": None}
        scheduled_closed_bar_slots = None
        policy = (
            "unknown_calendar_strict_contiguous_wall_clock; every absent cadence slot "
            "is unavailable and is not classified as a scheduled closure"
        )
    else:
        expected, calendar_details = _expected_opens_for_bounds(start_utc, end_utc, delta, name)
        wall_clock_slots = pd.date_range(start_utc, end_utc - delta, freq=delta, tz="UTC")
        scheduled_closed_bar_slots = max(0, len(wall_clock_slots) - len(expected))
        policy = (
            "explicit_exchange_schedule; holidays, weekends, DST and early closes are "
            "scheduled closures; absent expected active-session bars are missing"
        )

    expected_set = set(expected)
    observed_set = set(in_window)
    missing = expected_set - observed_set
    unexpected = observed_set - expected_set
    return MarketWindowAssessment(
        complete=not missing and not unexpected,
        expected_bar_opens=len(expected),
        observed_bar_opens=len(in_window),
        missing_expected_active_bars=len(missing),
        unexpected_bar_opens=len(unexpected),
        scheduled_closed_bar_slots=scheduled_closed_bar_slots,
        report={
            **calendar_details,
            "calendar_version": MARKET_CALENDAR_VERSION,
            "library": "exchange_calendars" if name != UNKNOWN_CALENDAR else None,
            "policy": policy,
            "window_start_utc": start_utc.isoformat(),
            "window_end_utc": end_utc.isoformat(),
        },
    )


def enforce_market_continuity(frame: pd.DataFrame, *, timeframe_delta: timedelta, calendar_name: str) -> ContinuityResult:
    """Return the latest uninterrupted trading-bar segment and evidence.

    Known calendars compress only scheduled closures. Missing expected active
    bars split the series. Unknown calendars split on every non-cadence gap and
    do not claim whether that gap was a closure or data loss.
    """
    name = validate_calendar_name(calendar_name)
    if frame.empty:
        return ContinuityResult(frame, {"calendar": name, "policy": "empty"})
    index = pd.DatetimeIndex(frame.index).tz_convert("UTC")
    delta = pd.Timedelta(timeframe_delta)
    segment_starts = [0]
    scheduled_closure_transitions = 0
    missing_expected = 0
    unclassified_gap_transitions = 0
    alignment_error_rows = 0
    calendar_details: dict[str, Any] = {"calendar": name, "calendar_timezone": None}

    if name == UNKNOWN_CALENDAR:
        for position, (left, right) in enumerate(zip(index[:-1], index[1:]), start=1):
            if right - left != delta:
                segment_starts.append(position)
                unclassified_gap_transitions += 1
        policy = "unknown_calendar_strict_contiguous_wall_clock; every non-cadence gap starts a new segment and is not classified as a closure or missing active bar"
    else:
        expected, calendar_details = _expected_opens(index, delta, name)
        expected_lookup = {timestamp: position for position, timestamp in enumerate(expected)}
        alignment_error_rows = sum(timestamp not in expected_lookup for timestamp in index)
        if alignment_error_rows:
            raise ValueError(
                f"{alignment_error_rows} observed bar-open timestamps do not align with calendar '{name}' at timeframe {delta}; select the correct explicit calendar or 'unknown'"
            )
        observed = set(index)
        missing_expected = sum(timestamp not in observed for timestamp in expected)
        for position, (left, right) in enumerate(zip(index[:-1], index[1:]), start=1):
            expected_distance = expected_lookup[right] - expected_lookup[left]
            if expected_distance != 1:
                segment_starts.append(position)
            elif right - left > delta:
                scheduled_closure_transitions += 1
        policy = "explicit_exchange_schedule; holidays, weekends, DST and early closes are scheduled closures; missing expected active-session bars start a new segment"

    latest_start = segment_starts[-1]
    selected = frame.iloc[latest_start:].copy()
    return ContinuityResult(selected, {
        **calendar_details,
        "calendar_version": MARKET_CALENDAR_VERSION,
        "library": "exchange_calendars" if name != UNKNOWN_CALENDAR else None,
        "policy": policy,
        "horizon_semantics": "trading-bar offsets over the selected uninterrupted sequence; wall-clock elapsed time may differ across scheduled closures",
        "observed_bars": len(frame),
        "selected_latest_contiguous_bars": len(selected),
        "excluded_before_latest_gap": latest_start,
        "segments": len(segment_starts),
        "scheduled_closure_transitions": scheduled_closure_transitions,
        "missing_expected_active_bars": missing_expected if name != UNKNOWN_CALENDAR else None,
        "unclassified_gap_transitions": unclassified_gap_transitions,
        "alignment_error_rows": alignment_error_rows,
    })
