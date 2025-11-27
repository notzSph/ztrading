from __future__ import annotations

from dataclasses import dataclass
from datetime import date, datetime, time, timedelta, timezone
from zoneinfo import ZoneInfo

import pandas as pd

NEW_YORK_TZ = ZoneInfo("America/New_York")
SESSION_CLOCK_START_MINUTE = 18 * 60
SESSION_CLOCK_END_OFFSET_MINUTE = ((17 * 60) - SESSION_CLOCK_START_MINUTE) % 1440
TRADING_DAY_SHIFT_HOURS = 6


@dataclass(frozen=True)
class SessionWindow:
    start: str
    end: str
    start_offset: int
    end_offset: int

    @property
    def label(self) -> str:
        return f"{self.start}-{self.end}"


def _rate(count: int, total: int) -> float:
    return (float(count) / float(total) * 100.0) if total else 0.0


def _mean(series: pd.Series) -> float:
    return float(series.mean()) if not series.empty else 0.0


def _median(series: pd.Series) -> float:
    return float(series.median()) if not series.empty else 0.0


def _parse_hhmm(value: str) -> time:
    try:
        return datetime.strptime(value, "%H:%M").time()
    except ValueError as exc:
        raise ValueError(f"Invalid time '{value}'. Use HH:MM in 24-hour format.") from exc


def _to_session_offset(value: time) -> int:
    total_minutes = (value.hour * 60) + value.minute
    offset = (total_minutes - SESSION_CLOCK_START_MINUTE) % 1440
    if offset > SESSION_CLOCK_END_OFFSET_MINUTE:
        raise ValueError(
            "Window times must stay within the 18:00-17:00 America/New_York trading-session clock."
        )
    return offset


def parse_session_window(start: str, end: str) -> SessionWindow:
    start_time = _parse_hhmm(start)
    end_time = _parse_hhmm(end)
    start_offset = _to_session_offset(start_time)
    end_offset = _to_session_offset(end_time)

    if end_offset <= start_offset:
        raise ValueError(
            "Window must stay within a single trading day in the 18:00-17:00 America/New_York session model."
        )

    return SessionWindow(
        start=start,
        end=end,
        start_offset=start_offset,
        end_offset=end_offset,
    )


def get_trading_date_query_bounds(start_date: date, end_date: date) -> tuple[datetime, datetime]:
    if end_date < start_date:
        raise ValueError("End date must be on or after start date.")

    start_local = datetime.combine(
        start_date - timedelta(days=1),
        time(hour=18, minute=0),
        tzinfo=NEW_YORK_TZ,
    )
    end_local = datetime.combine(
        end_date,
        time(hour=17, minute=0),
        tzinfo=NEW_YORK_TZ,
    )
    return start_local.astimezone(timezone.utc), end_local.astimezone(timezone.utc)


def _prepare_trading_day_frame(df: pd.DataFrame) -> pd.DataFrame:
    if df.empty:
        return pd.DataFrame(
            columns=["Open", "High", "Low", "Close", "trading_date", "trading_week", "session_minute"]
        )

    working = df.copy().sort_index()
    if working.index.tz is None:
        working.index = working.index.tz_localize(timezone.utc)

    ny_index = working.index.tz_convert(NEW_YORK_TZ)
    working.index = ny_index

    session_minute = ((ny_index.hour * 60 + ny_index.minute - SESSION_CLOCK_START_MINUTE) % 1440).astype(int)
    valid_mask = session_minute <= SESSION_CLOCK_END_OFFSET_MINUTE
    if not valid_mask.any():
        return pd.DataFrame(
            columns=["Open", "High", "Low", "Close", "trading_date", "trading_week", "session_minute"]
        )

    working = working.loc[valid_mask].copy()
    filtered_index = working.index
    trading_date = pd.Index((filtered_index + pd.Timedelta(hours=TRADING_DAY_SHIFT_HOURS)).date, name="trading_date")
    trading_week = pd.Index(
        pd.PeriodIndex(pd.to_datetime(trading_date), freq="W-FRI").end_time.date,
        name="trading_week",
    )
    working["session_minute"] = session_minute[valid_mask]
    working["trading_date"] = trading_date
    working["trading_week"] = trading_week
    return working


def get_session_delta(df: pd.DataFrame, window: SessionWindow) -> pd.DataFrame:
    if df.empty:
        return pd.DataFrame(columns=["delta", "abs_delta"])

    scoped = df.loc[
        (df["session_minute"] >= window.start_offset)
        & (df["session_minute"] <= window.end_offset)
    ].copy()
    if scoped.empty:
        return pd.DataFrame(columns=["delta", "abs_delta"])

    grouped = scoped.groupby(["trading_week", "trading_date"], sort=True)
    window_open = grouped["Open"].first()
    window_close = grouped["Close"].last()
    delta = (window_close - window_open).rename("delta")
    abs_delta = delta.abs().rename("abs_delta")
    return pd.concat([delta, abs_delta], axis=1)


def _build_window_stats(window: SessionWindow, delta_frame: pd.DataFrame) -> dict[str, object]:
    total = int(len(delta_frame))
    bullish = int((delta_frame["delta"] > 0).sum()) if total else 0
    bearish = total - bullish

    return {
        "label": window.label,
        "samples": total,
        "bullish_count": bullish,
        "bullish_rate": _rate(bullish, total),
        "bearish_count": bearish,
        "bearish_rate": _rate(bearish, total),
        "average_delta": _mean(delta_frame["delta"]) if total else 0.0,
        "average_abs_delta": _mean(delta_frame["abs_delta"]) if total else 0.0,
        "median_abs_delta": _median(delta_frame["abs_delta"]) if total else 0.0,
    }


def _build_size_comparison(first_abs: pd.Series, second_abs: pd.Series) -> dict[str, object]:
    total = int(len(first_abs))
    second_bigger = int((second_abs > first_abs).sum()) if total else 0
    first_bigger = int((first_abs > second_abs).sum()) if total else 0
    equal_abs_delta = total - second_bigger - first_bigger

    return {
        "samples": total,
        "second_bigger_count": second_bigger,
        "second_bigger_rate": _rate(second_bigger, total),
        "first_bigger_count": first_bigger,
        "first_bigger_rate": _rate(first_bigger, total),
        "equal_abs_delta_count": equal_abs_delta,
        "equal_abs_delta_rate": _rate(equal_abs_delta, total),
    }


def _build_directional_matrix(aligned: pd.DataFrame) -> list[dict[str, object]]:
    total = int(len(aligned))
    rows: list[dict[str, object]] = []

    for first_direction in ("bullish", "bearish"):
        for second_direction in ("bullish", "bearish"):
            count = int(
                (
                    (aligned["first_direction"] == first_direction)
                    & (aligned["second_direction"] == second_direction)
                ).sum()
            )
            rows.append(
                {
                    "first_direction": first_direction,
                    "second_direction": second_direction,
                    "count": count,
                    "rate": _rate(count, total),
                }
            )

    return rows


def _build_conditional_breakdown(aligned: pd.DataFrame, *, first_direction: str) -> dict[str, object]:
    scoped = aligned.loc[aligned["first_direction"] == first_direction].copy()
    total = int(len(scoped))
    second_bullish = int((scoped["second_direction"] == "bullish").sum()) if total else 0
    second_bearish = total - second_bullish
    second_bigger = int((scoped["second_abs_delta"] > scoped["first_abs_delta"]).sum()) if total else 0
    first_bigger = int((scoped["first_abs_delta"] > scoped["second_abs_delta"]).sum()) if total else 0
    equal_abs_delta = total - second_bigger - first_bigger

    return {
        "samples": total,
        "second_bullish_count": second_bullish,
        "second_bullish_rate": _rate(second_bullish, total),
        "second_bearish_count": second_bearish,
        "second_bearish_rate": _rate(second_bearish, total),
        "second_bigger_count": second_bigger,
        "second_bigger_rate": _rate(second_bigger, total),
        "first_bigger_count": first_bigger,
        "first_bigger_rate": _rate(first_bigger, total),
        "equal_abs_delta_count": equal_abs_delta,
        "equal_abs_delta_rate": _rate(equal_abs_delta, total),
        "average_second_delta": _mean(scoped["second_delta"]) if total else 0.0,
        "average_second_abs_delta": _mean(scoped["second_abs_delta"]) if total else 0.0,
    }


def _build_per_trading_day_rows(aligned: pd.DataFrame) -> list[dict[str, object]]:
    rows: list[dict[str, object]] = []

    for (trading_week, trading_date), row in aligned.iterrows():
        same_direction = row["first_direction"] == row["second_direction"]
        second_bigger = row["second_abs_delta"] > row["first_abs_delta"]
        first_bigger = row["first_abs_delta"] > row["second_abs_delta"]

        rows.append(
            {
                "trading_week": trading_week,
                "trading_date": trading_date,
                "first_delta": float(row["first_delta"]),
                "first_abs_delta": float(row["first_abs_delta"]),
                "first_direction": row["first_direction"],
                "second_delta": float(row["second_delta"]),
                "second_abs_delta": float(row["second_abs_delta"]),
                "second_direction": row["second_direction"],
                "direction_relation": "same" if same_direction else "opposite",
                "second_bigger": bool(second_bigger),
                "first_bigger": bool(first_bigger),
                "equal_abs_delta": bool(not second_bigger and not first_bigger),
            }
        )

    return rows


def build_session_comparison(
    df: pd.DataFrame,
    *,
    start_date: date,
    end_date: date,
    first_window_start: str,
    first_window_end: str,
    second_window_start: str,
    second_window_end: str,
) -> dict[str, object]:
    first_window = parse_session_window(first_window_start, first_window_end)
    second_window = parse_session_window(second_window_start, second_window_end)

    prepared = _prepare_trading_day_frame(df)
    if prepared.empty:
        raise ValueError("No OHLC data is available inside the requested trading-day scope.")

    prepared = prepared.loc[
        (prepared["trading_date"] >= start_date)
        & (prepared["trading_date"] <= end_date)
    ].copy()
    if prepared.empty:
        raise ValueError("No OHLC data is available for the requested trading-date range.")

    first_result = get_session_delta(prepared, first_window)
    second_result = get_session_delta(prepared, second_window)

    if first_result.empty or second_result.empty:
        raise ValueError("One or both windows returned no session samples in the requested range.")

    aligned = (
        first_result.rename(columns={"delta": "first_delta", "abs_delta": "first_abs_delta"})
        .join(
            second_result.rename(columns={"delta": "second_delta", "abs_delta": "second_abs_delta"}),
            how="inner",
        )
        .sort_index()
    )
    if aligned.empty:
        raise ValueError("The requested windows do not overlap on any trading days in the selected range.")

    aligned["first_direction"] = aligned["first_delta"].apply(lambda value: "bullish" if value > 0 else "bearish")
    aligned["second_direction"] = aligned["second_delta"].apply(lambda value: "bullish" if value > 0 else "bearish")

    same_direction = aligned["first_direction"] == aligned["second_direction"]
    opposite_direction = ~same_direction
    total_samples = int(len(aligned))
    same_count = int(same_direction.sum())
    opposite_count = int(opposite_direction.sum())

    same_abs = aligned.loc[same_direction, ["first_abs_delta", "second_abs_delta"]]
    opposite_abs = aligned.loc[opposite_direction, ["first_abs_delta", "second_abs_delta"]]
    trading_dates = aligned.index.get_level_values("trading_date")

    return {
        "timezone": "America/New_York",
        "trading_day_start": "18:00",
        "trading_day_end": "17:00",
        "requested_start_date": start_date,
        "requested_end_date": end_date,
        "analyzed_start_date": trading_dates.min(),
        "analyzed_end_date": trading_dates.max(),
        "total_bars": int(len(prepared)),
        "total_samples": total_samples,
        "first_window": {
            "label": first_window.label,
            "start": first_window.start,
            "end": first_window.end,
        },
        "second_window": {
            "label": second_window.label,
            "start": second_window.start,
            "end": second_window.end,
        },
        "first_window_stats": _build_window_stats(first_window, first_result),
        "second_window_stats": _build_window_stats(second_window, second_result),
        "same_direction_count": same_count,
        "same_direction_rate": _rate(same_count, total_samples),
        "opposite_direction_count": opposite_count,
        "opposite_direction_rate": _rate(opposite_count, total_samples),
        "same_direction_comparison": _build_size_comparison(
            same_abs["first_abs_delta"],
            same_abs["second_abs_delta"],
        ),
        "opposite_direction_comparison": _build_size_comparison(
            opposite_abs["first_abs_delta"],
            opposite_abs["second_abs_delta"],
        ),
        "directional_matrix": _build_directional_matrix(aligned),
        "conditionals": {
            "first_bullish": _build_conditional_breakdown(aligned, first_direction="bullish"),
            "first_bearish": _build_conditional_breakdown(aligned, first_direction="bearish"),
        },
        "per_trading_day_rows": _build_per_trading_day_rows(aligned),
    }
