from __future__ import annotations

from typing import Literal

import pandas as pd

XotxTimeframe = Literal["D", "W", "M", "Q", "Y"]
XotxDistribution = Literal["hour", "day"]
XotxDirection = Literal["all", "bullish", "bearish", "neutral"]

DAY_LABELS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]
DIRECTION_ORDER: tuple[XotxDirection, ...] = ("all", "bullish", "bearish", "neutral")
SUNDAY_WEEKDAY = 6
SESSION_REOPEN_HOUR = 18


def _to_xotx_session_clock_index(index: pd.DatetimeIndex) -> pd.DatetimeIndex:
    """
    Interpret the stored OHLC wall clock as the session clock for XOTX bucketing only.

    This is intentionally feature-local. The current OHLC import contract is not
    being rewritten in this pass, so XOTX groups off the stored clock values
    directly rather than applying real timezone offsets.
    """

    if index.tz is not None:
        return index.tz_convert("UTC").tz_localize(None)
    return index.copy()


def _to_trading_session_index(index: pd.DatetimeIndex) -> pd.DatetimeIndex:
    """
    Align timestamps to the trading-session calendar used by the XOTX studies.

    The requested rule set is intentionally narrow:
    - buckets use the stored OHLC wall clock as the session clock
    - Sunday 18:00+ belongs to Monday's trading day / trading week
    - Friday remains the trading-week close
    """

    local_index = _to_xotx_session_clock_index(index)
    sunday_evening_mask = (
        (local_index.weekday == SUNDAY_WEEKDAY)
        & (local_index.hour >= SESSION_REOPEN_HOUR)
    )
    if not sunday_evening_mask.any():
        return local_index

    return local_index + pd.to_timedelta(
        sunday_evening_mask.astype(int),
        unit="D",
    )


def _to_period_index(index: pd.DatetimeIndex, timeframe: XotxTimeframe) -> pd.PeriodIndex:
    trading_index = _to_trading_session_index(index).tz_localize(None)
    period_freq = "W-FRI" if timeframe == "W" else timeframe
    return trading_index.to_period(period_freq)


def label_xotx(
    df: pd.DataFrame,
    *,
    xotx_timeframe: XotxTimeframe,
) -> pd.DataFrame:
    """
    Port of zQuant's XOTX labeling logic:
    - HOTX marks rows where High equals the period max
    - LOTX marks rows where Low equals the period min
    """

    if df.empty:
        empty = df.copy()
        empty["is_hotx"] = pd.Series(dtype=bool)
        empty["is_lotx"] = pd.Series(dtype=bool)
        empty["period_direction"] = pd.Series(dtype=str)
        return empty

    working = df.copy()
    period_index = _to_period_index(working.index, xotx_timeframe)
    period_high = working.groupby(period_index)["High"].transform("max")
    period_low = working.groupby(period_index)["Low"].transform("min")
    period_open = working.groupby(period_index)["Open"].transform("first")
    period_close = working.groupby(period_index)["Close"].transform("last")

    working["is_hotx"] = working["High"] == period_high
    working["is_lotx"] = working["Low"] == period_low
    working["period_direction"] = "neutral"
    working.loc[period_close > period_open, "period_direction"] = "bullish"
    working.loc[period_close < period_open, "period_direction"] = "bearish"

    return working


def build_xotx_distribution(
    df: pd.DataFrame,
    *,
    xotx_timeframe: XotxTimeframe,
    distribution: XotxDistribution,
) -> dict[str, object]:
    labeled = label_xotx(df, xotx_timeframe=xotx_timeframe)
    period_index = _to_period_index(labeled.index, xotx_timeframe)
    total_periods = int(period_index.nunique()) if len(period_index) else 0
    trading_index = _to_trading_session_index(labeled.index)

    if distribution == "hour":
        bucket_values = pd.Series(trading_index.hour, index=labeled.index)
        bucket_range = range(24)
        labels = {bucket: f"{bucket:02d}:00" for bucket in bucket_range}
    else:
        bucket_values = pd.Series(trading_index.dayofweek, index=labeled.index)
        bucket_range = range(7)
        labels = {bucket: DAY_LABELS[bucket] for bucket in bucket_range}

    unique_periods = pd.DataFrame(
        {
            "period": period_index,
            "period_direction": labeled["period_direction"].to_numpy(),
        }
    ).drop_duplicates(subset="period")
    periods_by_direction = (
        unique_periods["period_direction"].value_counts().to_dict()
        if not unique_periods.empty
        else {}
    )

    rows: list[dict[str, object]] = []
    totals = {"hot": 0, "lot": 0}
    direction_summaries: list[dict[str, object]] = []

    for direction in DIRECTION_ORDER:
        if direction == "all":
            scoped = labeled
            scoped_periods = total_periods
        else:
            scoped = labeled[labeled["period_direction"] == direction]
            scoped_periods = int(periods_by_direction.get(direction, 0))

        direction_hot_total = 0
        direction_lot_total = 0

        for xotx_type, column_name, total_key in (
            ("HOT", "is_hotx", "hot"),
            ("LOT", "is_lotx", "lot"),
        ):
            filtered = scoped[scoped[column_name]]
            counts = (
                bucket_values.loc[filtered.index]
                .value_counts()
                .reindex(bucket_range, fill_value=0)
                .sort_index()
            )

            total_hits = int(counts.sum())
            if direction == "all":
                totals[total_key] = total_hits
            elif total_key == "hot":
                direction_hot_total = total_hits
            else:
                direction_lot_total = total_hits

            if direction != "all" and scoped_periods == 0:
                continue

            for bucket_value, count in counts.items():
                percentage = (float(count) / total_hits * 100.0) if total_hits else 0.0
                rows.append(
                    {
                        "period_direction": direction,
                        "xotx_type": xotx_type,
                        "bucket_value": int(bucket_value),
                        "bucket_label": labels[int(bucket_value)],
                        "count": int(count),
                        "percentage": percentage,
                    }
                )

        direction_summaries.append(
            {
                "period_direction": direction,
                "periods": scoped_periods,
                "hot": totals["hot"] if direction == "all" else direction_hot_total,
                "lot": totals["lot"] if direction == "all" else direction_lot_total,
            }
        )

    return {
        "total_periods": total_periods,
        "totals": totals,
        "direction_summaries": direction_summaries,
        "rows": rows,
    }
