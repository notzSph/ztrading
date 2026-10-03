from __future__ import annotations

from datetime import timedelta

import exchange_calendars as xcals
import pandas as pd

from app.libs.market_calendar import enforce_market_continuity


def _frame(index: pd.DatetimeIndex) -> pd.DataFrame:
    values = range(len(index))
    return pd.DataFrame(
        {"Open": [100 + value for value in values], "High": [101 + value for value in range(len(index))], "Low": [99 + value for value in range(len(index))], "Close": [100.5 + value for value in range(len(index))]},
        index=index,
    )


def _session_bars(calendar_name: str, start: str, end: str, frequency: str = "30min") -> pd.DatetimeIndex:
    calendar = xcals.get_calendar(calendar_name)
    schedule = calendar.schedule.loc[start:end]
    delta = pd.Timedelta(frequency)
    parts = [pd.date_range(row.open, row.close - delta, freq=delta, tz="UTC") for row in schedule.itertuples()]
    result = parts[0]
    for part in parts[1:]:
        result = result.append(part)
    return result


def test_known_calendar_preserves_holiday_and_early_close_as_trading_bar_adjacency():
    index = _session_bars("XNYS", "2024-11-27", "2024-11-29")
    result = enforce_market_continuity(_frame(index), timeframe_delta=timedelta(minutes=30), calendar_name="XNYS")
    assert result.frame.index.equals(index)
    assert result.report["segments"] == 1
    assert result.report["missing_expected_active_bars"] == 0
    assert result.report["scheduled_closure_transitions"] == 1
    assert result.report["early_close_sessions_considered"] >= 1
    assert result.report["calendar_timezone"] == "America/New_York"


def test_missing_expected_active_bar_splits_and_excludes_prior_segment():
    index = _session_bars("XNYS", "2024-11-29", "2024-11-29")
    missing_position = 2
    sparse = index.delete(missing_position)
    result = enforce_market_continuity(_frame(sparse), timeframe_delta=timedelta(minutes=30), calendar_name="XNYS")
    assert result.report["missing_expected_active_bars"] == 1
    assert result.report["segments"] == 2
    assert result.frame.index[0] == index[missing_position + 1]
    assert result.report["excluded_before_latest_gap"] == missing_position


def test_dst_shift_is_schedule_not_missing_data():
    index = _session_bars("XNYS", "2024-03-08", "2024-03-11")
    result = enforce_market_continuity(_frame(index), timeframe_delta=timedelta(minutes=30), calendar_name="XNYS")
    session_starts = [timestamp for timestamp in index if timestamp.minute == 30 and timestamp.hour in {13, 14}]
    assert pd.Timestamp("2024-03-08T14:30:00Z") in session_starts
    assert pd.Timestamp("2024-03-11T13:30:00Z") in session_starts
    assert result.report["segments"] == 1
    assert result.report["missing_expected_active_bars"] == 0


def test_continuous_calendar_keeps_weekend_but_detects_sparse_feed():
    index = pd.date_range("2024-06-07T22:00:00Z", periods=12, freq="1h")
    complete = enforce_market_continuity(_frame(index), timeframe_delta=timedelta(hours=1), calendar_name="24/7")
    assert complete.report["segments"] == 1
    assert complete.report["scheduled_closure_transitions"] == 0
    sparse = enforce_market_continuity(_frame(index.delete(7)), timeframe_delta=timedelta(hours=1), calendar_name="24/7")
    assert sparse.report["missing_expected_active_bars"] == 1
    assert sparse.report["segments"] == 2


def test_unknown_calendar_never_infers_closure_and_uses_strict_fallback():
    index = pd.DatetimeIndex(["2024-01-05T20:00:00Z", "2024-01-05T21:00:00Z", "2024-01-08T14:00:00Z", "2024-01-08T15:00:00Z"])
    result = enforce_market_continuity(_frame(index), timeframe_delta=timedelta(hours=1), calendar_name="unknown")
    assert result.report["missing_expected_active_bars"] is None
    assert result.report["unclassified_gap_transitions"] == 1
    assert result.report["segments"] == 2
    assert list(result.frame.index) == list(index[-2:])
