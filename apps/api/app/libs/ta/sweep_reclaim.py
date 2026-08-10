from __future__ import annotations

from datetime import date

import pandas as pd

PERIOD_FREQUENCIES = {"D": "D", "W": "W-FRI"}


def _period_keys(index: pd.DatetimeIndex, level_period: str) -> pd.PeriodIndex:
    if level_period not in PERIOD_FREQUENCIES:
        raise ValueError("level_period must be D (prior day) or W (prior week).")
    local = index.tz_convert("America/New_York").tz_localize(None)
    return local.to_period(PERIOD_FREQUENCIES[level_period])


def build_sweep_reclaim_analysis(
    df: pd.DataFrame,
    *,
    start_date: date,
    end_date: date,
    level_period: str = "D",
    forward_bars: int = 12,
    sweep_bps: float = 0.0,
) -> dict[str, object]:
    """Measure first sweeps of prior completed period extremes without look-ahead."""
    if forward_bars < 1 or sweep_bps < 0:
        raise ValueError("forward_bars must be positive and sweep_bps cannot be negative.")

    frame = df.dropna(subset=["High", "Low", "Close"]).copy().sort_index()
    if len(frame) <= forward_bars:
        raise ValueError("Not enough OHLC bars for the requested forward horizon.")

    periods = _period_keys(frame.index, level_period)
    completed_levels = (
        frame.groupby(periods)
        .agg(level_high=("High", "max"), level_low=("Low", "min"))
        .shift(1)
    )
    frame["prior_high"] = periods.map(completed_levels["level_high"])
    frame["prior_low"] = periods.map(completed_levels["level_low"])

    requested_start = pd.Timestamp(start_date, tz="UTC")
    requested_end = pd.Timestamp(end_date, tz="UTC") + pd.Timedelta(days=1)
    seen: set[tuple[pd.Period, str]] = set()
    events: list[dict[str, object]] = []

    for position, (timestamp, row) in enumerate(frame.iloc[:-forward_bars].iterrows()):
        if timestamp < requested_start or timestamp >= requested_end:
            continue
        future = frame.iloc[position + 1 : position + forward_bars + 1]
        current_period = periods[position]
        entry = float(row["Close"])
        checks = (
            ("high", row["prior_high"], float(row["High"]), float(row["Close"])),
            ("low", row["prior_low"], float(row["Low"]), float(row["Close"])),
        )
        for side, level, extreme, close in checks:
            if pd.isna(level) or (current_period, side) in seen:
                continue
            level = float(level)
            swept = (
                extreme >= level * (1.0 + sweep_bps / 10_000.0)
                if side == "high"
                else extreme <= level * (1.0 - sweep_bps / 10_000.0)
            )
            if not swept:
                continue
            seen.add((current_period, side))
            reclaim = close < level if side == "high" else close > level
            setup = "reclaim" if reclaim else "continuation"
            direction = -1.0 if (side == "high") == reclaim else 1.0
            forward_return = (float(future["Close"].iloc[-1]) / entry - 1.0) * 100.0
            directional_return = direction * forward_return
            if direction > 0:
                mfe = (float(future["High"].max()) / entry - 1.0) * 100.0
                mae = (float(future["Low"].min()) / entry - 1.0) * 100.0
            else:
                mfe = (entry / float(future["Low"].min()) - 1.0) * 100.0
                mae = (entry / float(future["High"].max()) - 1.0) * 100.0
            events.append(
                {
                    "side": side,
                    "setup": setup,
                    "direction": "long" if direction > 0 else "short",
                    "return": directional_return,
                    "mfe": mfe,
                    "mae": mae,
                }
            )

    event_frame = pd.DataFrame(events)
    if event_frame.empty:
        raise ValueError("No first sweeps of prior completed levels were found in the selected range.")
    rows: list[dict[str, object]] = []
    for (side, setup, direction), group in event_frame.groupby(["side", "setup", "direction"]):
        rows.append(
            {
                "side": side,
                "setup": setup,
                "direction": direction,
                "samples": int(len(group)),
                "win_rate": float((group["return"] > 0).mean() * 100.0),
                "avg_directional_forward_return_percent": float(group["return"].mean()),
                "median_directional_forward_return_percent": float(group["return"].median()),
                "avg_mfe_percent": float(group["mfe"].mean()),
                "avg_mae_percent": float(group["mae"].mean()),
            }
        )
    return {"total_bars": int(len(frame)), "events": int(len(event_frame)), "rows": rows}
