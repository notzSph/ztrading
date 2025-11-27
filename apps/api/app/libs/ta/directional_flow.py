from __future__ import annotations

import pandas as pd


def build_directional_flow_intersection(df: pd.DataFrame, *, entry_minutes: int = 10, cvd_lookback_bars: int = 6, rolling_level_bars: int = 48, touch_bps: float = 5.0) -> dict[str, object]:
    """Research the flow state at the early extreme of a completed 1h directional bar.

    This is intentionally a historical intersection study: the target is whether the
    hour ultimately closed in the expected direction after its early high/low.
    """
    f = df.dropna(subset=["Open", "High", "Low", "Close", "VolDeltaClose"]).copy().sort_index()
    if len(f) < rolling_level_bars + cvd_lookback_bars + 12:
        raise ValueError("Not enough delta bars for the selected rolling-level and CVD windows.")
    f["cvd"] = f["VolDeltaClose"].cumsum()
    f["cvd_prior_min"] = f["cvd"].rolling(cvd_lookback_bars).min().shift(1)
    f["cvd_prior_max"] = f["cvd"].rolling(cvd_lookback_bars).max().shift(1)
    f["rolling_low"] = f["Low"].rolling(rolling_level_bars).min().shift(1)
    f["rolling_high"] = f["High"].rolling(rolling_level_bars).max().shift(1)
    rows: list[dict[str, object]] = []
    for _, hour in f.groupby(pd.Grouper(freq="1h")):
        if len(hour) < 2 or hour["cvd_prior_min"].isna().all():
            continue
        is_up = hour["Close"].iloc[-1] > hour["Open"].iloc[0]
        is_down = hour["Close"].iloc[-1] < hour["Open"].iloc[0]
        if not (is_up or is_down):
            continue
        event_ts = hour["Low"].idxmin() if is_up else hour["High"].idxmax()
        event = hour.loc[event_ts]
        elapsed = (event_ts - hour.index[0]).total_seconds() / 60.0
        if elapsed > entry_minutes:
            continue
        side = "low" if is_up else "high"
        level = event["rolling_low"] if is_up else event["rolling_high"]
        near_level = pd.notna(level) and (event["Low"] <= level * (1 + touch_bps / 10_000) if is_up else event["High"] >= level * (1 - touch_bps / 10_000))
        cvd_diverges = event["cvd"] > event["cvd_prior_min"] if is_up else event["cvd"] < event["cvd_prior_max"]
        aggressive_delta = event["VolDeltaClose"] < 0 if is_up else event["VolDeltaClose"] > 0
        if near_level and cvd_diverges and aggressive_delta:
            bucket = "structural_absorption"
        elif cvd_diverges:
            bucket = "cvd_divergence"
        elif near_level:
            bucket = "structural_level_only"
        else:
            bucket = "early_extreme_only"
        move = ((hour["Close"].iloc[-1] - event["Low"]) / event["Low"] * 100) if is_up else ((event["High"] - hour["Close"].iloc[-1]) / event["High"] * 100)
        rows.append({"side": side, "bucket": bucket, "move": float(move), "minutes": elapsed})
    out = pd.DataFrame(rows)
    if out.empty:
        raise ValueError("No early directional-bar extremes were found for the selected settings.")
    summaries=[]
    for (side,bucket),g in out.groupby(["side","bucket"]):
        summaries.append({"side":side,"bucket":bucket,"samples":int(len(g)),"share_rate":float(len(g)/len(out)*100),"avg_completion_move_percent":float(g["move"].mean()),"median_completion_move_percent":float(g["move"].median()),"avg_extreme_time_minutes":float(g["minutes"].mean())})
    return {"total_intersections":int(len(out)),"summaries":summaries}
