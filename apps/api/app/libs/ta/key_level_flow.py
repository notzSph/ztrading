from __future__ import annotations

import pandas as pd


PERIODS = {"H": "hour", "4H": "4 hour", "D": "day", "W": "week", "M": "month"}


def _period_key(index: pd.DatetimeIndex, period: str) -> pd.PeriodIndex:
    local = index.tz_convert("America/New_York")
    return local.tz_localize(None).to_period({"H": "h", "4H": "4h", "D": "D", "W": "W-FRI", "M": "M"}[period])


def build_key_level_flow_analysis(
    df: pd.DataFrame, *, lookback_bars: int = 12, forward_bars: int = 12, touch_bps: float = 5.0
) -> dict[str, object]:
    """Measure order-flow behaviour when price tests a *previous completed* H/D/W/M extreme."""
    frame = df.dropna(subset=["Open", "High", "Low", "Close", "VolDeltaClose"]).copy().sort_index()
    if len(frame) <= lookback_bars + forward_bars:
        raise ValueError("Not enough bars with delta data for this analysis.")
    frame["cvd"] = frame["VolDeltaClose"].cumsum()
    frame["future_return"] = frame["Close"].shift(-forward_bars) / frame["Close"] * 100.0 - 100.0
    frame["cvd_prior_high"] = frame["cvd"].rolling(lookback_bars).max().shift(1)
    frame["cvd_prior_low"] = frame["cvd"].rolling(lookback_bars).min().shift(1)
    events: list[dict[str, object]] = []

    for code, label in PERIODS.items():
        keys = _period_key(frame.index, code)
        grouped = frame.groupby(keys)
        levels = grouped.agg(level_high=("High", "max"), level_low=("Low", "min")).shift(1)
        mapped = pd.DataFrame({"high": keys.map(levels["level_high"]), "low": keys.map(levels["level_low"])}, index=frame.index)
        tolerance = frame["Close"] * touch_bps / 10_000.0
        high_touch = (frame["High"] >= mapped["high"] - tolerance) & mapped["high"].notna()
        low_touch = (frame["Low"] <= mapped["low"] + tolerance) & mapped["low"].notna()
        for side, mask, level in (("high", high_touch, mapped["high"]), ("low", low_touch, mapped["low"])):
            scoped = frame.loc[mask & frame["future_return"].notna()].copy()
            for ts, row in scoped.iterrows():
                price_break = row["Close"] > level.loc[ts] if side == "high" else row["Close"] < level.loc[ts]
                delta_confirms = row["VolDeltaClose"] > 0 if side == "high" else row["VolDeltaClose"] < 0
                cvd_confirms = row["cvd"] > row["cvd_prior_high"] if side == "high" else row["cvd"] < row["cvd_prior_low"]
                if price_break and delta_confirms and cvd_confirms:
                    setup = "confirmed_break"
                    directional_return = row["future_return"] if side == "high" else -row["future_return"]
                elif not price_break and ((side == "high" and row["VolDeltaClose"] > 0) or (side == "low" and row["VolDeltaClose"] < 0)):
                    setup = "absorption_rejection"
                    directional_return = -row["future_return"] if side == "high" else row["future_return"]
                elif not cvd_confirms:
                    setup = "cvd_divergence"
                    directional_return = -row["future_return"] if side == "high" else row["future_return"]
                else:
                    setup = "unconfirmed_test"
                    directional_return = row["future_return"] if side == "high" else -row["future_return"]
                events.append({"level": code, "side": side, "setup": setup, "return": float(directional_return)})

    event_df = pd.DataFrame(events)
    if event_df.empty:
        raise ValueError("No prior-period level tests were found in the selected range.")
    rows: list[dict[str, object]] = []
    for (level, side, setup), group in event_df.groupby(["level", "side", "setup"]):
        rows.append({"level": level, "side": side, "setup": setup, "samples": int(len(group)),
            "avg_directional_forward_return_percent": float(group["return"].mean()),
            "median_directional_forward_return_percent": float(group["return"].median()),
            "follow_through_rate": float((group["return"] > 0).mean() * 100.0)})
    return {"total_delta_bars": int(len(frame)), "events": int(len(event_df)), "rows": rows}
