from __future__ import annotations

from dataclasses import dataclass
from datetime import date, datetime, time, timedelta, timezone
from zoneinfo import ZoneInfo

import pandas as pd

NEW_YORK_TIMEZONE = "America/New_York"
NEW_YORK_TZ = ZoneInfo(NEW_YORK_TIMEZONE)
SESSION_CLOCK_START_MINUTE = 18 * 60
SESSION_CLOCK_END_OFFSET_MINUTE = ((17 * 60) - SESSION_CLOCK_START_MINUTE) % 1440
TRADING_DAY_SHIFT_HOURS = 6

RANGE_BREAK_CLASSIFICATIONS = (
    "inside_no_break",
    "upper_continuation",
    "upper_failed_break",
    "lower_continuation",
    "lower_failed_break",
    "both_lower_then_upper_close_above",
    "both_lower_then_upper_close_inside",
    "both_lower_then_upper_close_below",
    "both_upper_then_lower_close_above",
    "both_upper_then_lower_close_inside",
    "both_upper_then_lower_close_below",
    "both_same_bar_ambiguous_close_above",
    "both_same_bar_ambiguous_close_inside",
    "both_same_bar_ambiguous_close_below",
)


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


def futures_trading_date(value: datetime) -> date:
    """Attribute an aware instant to the canonical 18:00-17:00 New York futures day."""
    if value.tzinfo is None or value.utcoffset() is None:
        raise ValueError("futures trading-day attribution requires an aware timestamp")
    local = value.astimezone(NEW_YORK_TZ)
    session_minute = (
        (local.hour * 60 + local.minute - SESSION_CLOCK_START_MINUTE) % 1440
    )
    if session_minute > SESSION_CLOCK_END_OFFSET_MINUTE:
        raise ValueError(
            "timestamp falls in the 17:00-18:00 America/New_York maintenance interval"
        )
    return (local + timedelta(hours=TRADING_DAY_SHIFT_HOURS)).date()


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


def _close_location(close: float, reference_high: float, reference_low: float) -> str:
    if close > reference_high:
        return "above"
    if close < reference_low:
        return "below"
    return "inside"


def _classify_range_break(
    second_window: pd.DataFrame,
    *,
    reference_high: float,
    reference_low: float,
) -> dict[str, object]:
    second_high = float(second_window["High"].max())
    second_low = float(second_window["Low"].min())
    second_close = float(second_window["Close"].iloc[-1])
    upper_breaches = second_window.loc[second_window["High"] > reference_high]
    lower_breaches = second_window.loc[second_window["Low"] < reference_low]
    upper_breached = not upper_breaches.empty
    lower_breached = not lower_breaches.empty
    close_location = _close_location(second_close, reference_high, reference_low)

    if not upper_breached and not lower_breached:
        breach_order = "none"
        classification = "inside_no_break"
    elif upper_breached and not lower_breached:
        breach_order = "upper_only"
        classification = "upper_continuation" if close_location == "above" else "upper_failed_break"
    elif lower_breached and not upper_breached:
        breach_order = "lower_only"
        classification = "lower_continuation" if close_location == "below" else "lower_failed_break"
    else:
        first_upper_bar = upper_breaches.index.min()
        first_lower_bar = lower_breaches.index.min()
        if first_upper_bar == first_lower_bar:
            breach_order = "ambiguous_same_bar"
            prefix = "both_same_bar_ambiguous"
        elif first_lower_bar < first_upper_bar:
            breach_order = "lower_then_upper"
            prefix = "both_lower_then_upper"
        else:
            breach_order = "upper_then_lower"
            prefix = "both_upper_then_lower"
        classification = f"{prefix}_close_{close_location}"

    reference_range = reference_high - reference_low
    if reference_range > 0:
        upper_excursion = max(second_high - reference_high, 0.0) / reference_range
        lower_excursion = max(reference_low - second_low, 0.0) / reference_range
    else:
        upper_excursion = None
        lower_excursion = None

    return {
        "classification": classification,
        "breach_order": breach_order,
        "close_location": close_location,
        "reference_high": reference_high,
        "reference_low": reference_low,
        "reference_range": reference_range,
        "second_high": second_high,
        "second_low": second_low,
        "second_close": second_close,
        "upper_excursion_range_units": upper_excursion,
        "lower_excursion_range_units": lower_excursion,
    }


def _build_range_break_taxonomy(
    prepared: pd.DataFrame,
    *,
    first_window: SessionWindow,
    second_window: SessionWindow,
) -> dict[str, object]:
    if second_window.start_offset <= first_window.end_offset:
        raise ValueError(
            "Window 2 must start after Window 1 ends so the reference range is known before observation begins."
        )

    rows: list[dict[str, object]] = []
    counts = {classification: 0 for classification in RANGE_BREAK_CLASSIFICATIONS}
    unavailable_reasons = {
        "missing_first_window": 0,
        "missing_second_window": 0,
        "unfinished_second_window": 0,
    }
    zero_range_days = 0

    for (trading_week, trading_date), day in prepared.groupby(
        ["trading_week", "trading_date"], sort=True
    ):
        first = day.loc[
            (day["session_minute"] >= first_window.start_offset)
            & (day["session_minute"] <= first_window.end_offset)
        ].sort_index()
        second = day.loc[
            (day["session_minute"] >= second_window.start_offset)
            & (day["session_minute"] <= second_window.end_offset)
        ].sort_index()
        observed_through_second_end = bool(
            (day["session_minute"] >= second_window.end_offset).any()
        )

        base_row: dict[str, object] = {
            "trading_week": trading_week,
            "trading_date": trading_date,
            "status": "classified",
            "unavailable_reason": None,
            "first_window_bars": int(len(first)),
            "second_window_bars": int(len(second)),
            "classification": None,
            "breach_order": None,
            "close_location": None,
            "reference_high": None,
            "reference_low": None,
            "reference_range": None,
            "second_high": None,
            "second_low": None,
            "second_close": None,
            "upper_excursion_range_units": None,
            "lower_excursion_range_units": None,
        }

        reason: str | None = None
        if first.empty:
            reason = "missing_first_window"
        elif not observed_through_second_end:
            reason = "unfinished_second_window"
        elif second.empty:
            reason = "missing_second_window"

        if reason is not None:
            unavailable_reasons[reason] += 1
            base_row["status"] = "unavailable"
            base_row["unavailable_reason"] = reason
            rows.append(base_row)
            continue

        reference_high = float(first["High"].max())
        reference_low = float(first["Low"].min())
        result = _classify_range_break(
            second,
            reference_high=reference_high,
            reference_low=reference_low,
        )
        classification = str(result["classification"])
        counts[classification] += 1
        if float(result["reference_range"]) == 0.0:
            zero_range_days += 1
        base_row.update(result)
        rows.append(base_row)

    samples = sum(counts.values())
    unavailable_days = sum(unavailable_reasons.values())
    upper_excursions = [
        float(row["upper_excursion_range_units"])
        for row in rows
        if row["upper_excursion_range_units"] is not None
    ]
    lower_excursions = [
        float(row["lower_excursion_range_units"])
        for row in rows
        if row["lower_excursion_range_units"] is not None
    ]

    return {
        "definitions": {
            "reference": "Window 1 high/low from observed OHLC bars.",
            "breach": "Strictly above the reference high or strictly below the reference low; equality is a touch, not a breach.",
            "continuation": "A one-side breach whose completed Window 2 close remains strictly beyond that boundary.",
            "failed_break": "A one-side breach whose completed Window 2 close is at the boundary or back inside the range.",
            "both_side_order": "Order is reported only when first breaches occur on distinct source bars; a dual breach on one bar is ambiguous.",
            "excursion": "Distance beyond each reference boundary divided by Window 1 range; unavailable when that range is zero.",
            "availability": "Classification uses observed bars only and requires Window 1 bars, Window 2 bars, and data observed through Window 2 end. No exchange calendar or missing-bar cadence is inferred.",
        },
        "samples": samples,
        "candidate_days": int(len(rows)),
        "unavailable_days": unavailable_days,
        "missing_first_window_days": unavailable_reasons["missing_first_window"],
        "missing_second_window_days": unavailable_reasons["missing_second_window"],
        "unfinished_second_window_days": unavailable_reasons["unfinished_second_window"],
        "zero_range_days": zero_range_days,
        "distribution": [
            {
                "classification": classification,
                "count": count,
                "rate": _rate(count, samples),
            }
            for classification, count in counts.items()
        ],
        "excursions": {
            "samples": len(upper_excursions),
            "average_upper_range_units": (
                sum(upper_excursions) / len(upper_excursions) if upper_excursions else None
            ),
            "average_lower_range_units": (
                sum(lower_excursions) / len(lower_excursions) if lower_excursions else None
            ),
        },
        "rows": rows,
    }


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

    if second_window.start_offset <= first_window.end_offset:
        raise ValueError(
            "Window 2 must start after Window 1 ends so the reference range is known before observation begins."
        )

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
        "range_break_taxonomy": _build_range_break_taxonomy(
            prepared,
            first_window=first_window,
            second_window=second_window,
        ),
    }
