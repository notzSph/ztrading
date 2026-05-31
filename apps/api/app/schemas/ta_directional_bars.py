from __future__ import annotations

from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel


class DirectionalBarMetricSummary(BaseModel):
    key: str
    label: str
    unit: Literal["minutes", "percent", "ratio"]
    mean: float
    percentile_25: float
    percentile_75: float


class DirectionalBarBucketSummary(BaseModel):
    key: Literal["overall", "aligned_up", "misaligned_up", "aligned_down", "misaligned_down"]
    label: Literal["Overall", "Aligned Up", "Misaligned Up", "Aligned Down", "Misaligned Down"]
    samples: int
    share_rate: float
    metrics: list[DirectionalBarMetricSummary]


class DirectionalBarAnalysisResponse(BaseModel):
    symbol: str
    timezone: str
    source_timeframe: str
    analysis_timeframe: str
    bar_start_time_filter: str | None
    available_bar_start_times: list[str]
    requested_start_date: date
    requested_end_date: date
    data_start: datetime | None
    data_end: datetime | None
    total_source_bars: int
    total_analysis_bars: int
    classified_bars: int
    excluded_doji_bars: int
    excluded_flat_extreme_order_bars: int
    summaries: list[DirectionalBarBucketSummary]
