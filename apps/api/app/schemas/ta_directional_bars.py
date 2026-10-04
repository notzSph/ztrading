from __future__ import annotations

from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel, Field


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


class DirectionalBarRegimeMetricComparison(BaseModel):
    key: str
    unit: Literal["minutes", "percent", "ratio"]
    baseline_count: int
    regime_count: int
    baseline_mean: float | None
    regime_mean: float | None
    mean_difference: float | None
    baseline_percentile_25: float | None
    regime_percentile_25: float | None
    percentile_25_difference: float | None
    baseline_percentile_75: float | None
    regime_percentile_75: float | None
    percentile_75_difference: float | None


class DirectionalBarRegimeCohort(BaseModel):
    join_key: str
    bucket_key: str
    regime: str
    baseline_samples: int
    regime_eligible_samples: int
    regime_samples: int
    excluded_regime_unavailable: int
    excluded_other_regimes: int
    comparison_baseline_samples: int
    comparison_baseline_semantics: str
    metrics: list[DirectionalBarRegimeMetricComparison]


class DirectionalBarRegimeConditioning(BaseModel):
    available: bool
    reason: str | None
    algorithm: str
    algorithm_version: int
    calibration_fraction: float
    feature_window_bars: int
    minimum_completed_analysis_bars: int
    completed_analysis_bars: int
    calibration_count: int
    calibration_end_exclusive: datetime | None
    thresholds: dict[str, float] | None
    state_order: list[str] = Field(default_factory=list)
    causal_contract: str | None = None
    cohorts: list[DirectionalBarRegimeCohort]


class DirectionalBarDrilldownRow(BaseModel):
    join_key: str
    analysis_bar_start_utc: datetime
    setup_as_of_utc: datetime
    bucket_key: str
    regime: str | None
    regime_available: bool
    cohort_join_key: str | None
    overall_cohort_join_key: str | None
    optimal_entry_time_minutes: float | None
    entry_to_exit_span_minutes: float | None
    time_ratio: float | None
    entry_excursion_percent: float | None
    opportunity_move_percent: float | None
    move_ratio_percent: float | None


class DirectionalBarDrilldown(BaseModel):
    row_limit: int
    ordering: str
    omitted_older_rows: int
    rows: list[DirectionalBarDrilldownRow]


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
    as_of: datetime
    timestamp_semantics: Literal["bar_open_utc"]
    completed_bar_rule: str
    source_quality: dict[str, int | str]
    regime_conditioning: DirectionalBarRegimeConditioning
    drilldown: DirectionalBarDrilldown
    summaries: list[DirectionalBarBucketSummary]
