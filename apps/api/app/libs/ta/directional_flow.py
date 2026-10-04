from __future__ import annotations

import pandas as pd


DELTA_UNAVAILABLE_REASON = (
    "Directional-flow PO3 is unavailable: stored delta OHLC values do not record "
    "their units or whether they are per-bar, cumulative, or session-reset. "
    "CVD and aggressive-delta conditions remain disabled rather than inferring semantics."
)


def build_directional_flow_intersection(
    df: pd.DataFrame,
    *,
    entry_minutes: int = 10,
    cvd_lookback_bars: int = 6,
    rolling_level_bars: int = 48,
    touch_bps: float = 5.0,
) -> dict[str, object]:
    """Keep the legacy route explicit while unresolved stored-delta semantics are disabled."""
    del df, entry_minutes, cvd_lookback_bars, rolling_level_bars, touch_bps
    raise ValueError(DELTA_UNAVAILABLE_REASON)
