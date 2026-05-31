from __future__ import annotations

from datetime import datetime
from typing import Literal

from pydantic import BaseModel


class XotxTotals(BaseModel):
    hot: int
    lot: int


class XotxDirectionSummary(BaseModel):
    period_direction: Literal["all", "bullish", "bearish", "neutral"]
    periods: int
    hot: int
    lot: int


class XotxDistributionRow(BaseModel):
    period_direction: Literal["all", "bullish", "bearish", "neutral"]
    xotx_type: Literal["HOT", "LOT"]
    bucket_value: int
    bucket_label: str
    count: int
    percentage: float


class XotxAnalysisResponse(BaseModel):
    symbol: str
    timeframe: str
    xotx_timeframe: Literal["D", "W", "M", "Q", "Y"]
    distribution: Literal["hour", "day"]
    total_bars: int
    total_periods: int
    data_start: datetime | None = None
    data_end: datetime | None = None
    totals: XotxTotals
    direction_summaries: list[XotxDirectionSummary]
    rows: list[XotxDistributionRow]
