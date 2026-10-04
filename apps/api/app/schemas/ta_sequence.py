from __future__ import annotations

from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel


class SequenceTimeHitRate(BaseModel):
    minutes: int
    hit_rate: float


class SequenceReferenceTimeHitRate(BaseModel):
    minutes: int
    eligible: int
    touches: int
    probability: float | None
    hit_rate: float | None


class SequenceLevelRow(BaseModel):
    side: Literal["up", "down"]
    label: str
    offset: float
    samples: int
    hits: int
    hit_rate: float
    average_minutes_to_hit: float | None
    median_minutes_to_hit: float | None
    hit_rates_by_time: list[SequenceTimeHitRate]


class SequenceCombinationRow(BaseModel):
    furthest_down: str
    furthest_up: str
    count: int
    rate: float


class SequenceReferenceLevel(BaseModel):
    side: Literal["up", "down"]
    label: Literal["projected_up_1r", "projected_down_1r"]
    touch_convention: str
    eligible: int
    touches: int
    censored: int
    truncated: int
    unavailable: int
    touch_probability: float | None
    touch_rate: float | None
    average_minutes_to_hit: float | None
    median_minutes_to_hit: float | None
    hit_rates_by_time: list[SequenceReferenceTimeHitRate]


class SequenceReferenceDistribution(BaseModel):
    samples: int
    average: float | None
    median: float | None
    minimum: float | None
    maximum: float | None
    p25: float | None
    p75: float | None
    p90: float | None


class SequenceTouchOrderRow(BaseModel):
    order: Literal["none", "up_only", "down_only", "up_then_down", "down_then_up", "unknown_same_source_bar"]
    count: int
    eligible: int
    probability: float | None


class SequenceReferenceSessionRow(BaseModel):
    reference_open: datetime
    sequence_open: datetime
    sequence_close: datetime
    sequence_open_local: datetime
    sequence_close_local: datetime
    trading_date: date | None
    status: Literal["completed", "truncated", "unavailable"]
    unavailable_reason: Literal[
        "reference_not_fully_known", "missing_reference_bars", "missing_evaluation_bars",
        "reference_boundary_gap", "reference_internal_gap", "evaluation_boundary_gap",
        "evaluation_internal_gap", "reference_missing_active_bars",
        "reference_unclassified_gap", "reference_unexpected_bars",
        "evaluation_missing_active_bars", "evaluation_unclassified_gap",
        "evaluation_unexpected_bars", "zero_reference_range",
    ] | None
    reference_bars: int
    evaluation_bars: int
    reference_high: float | None
    reference_low: float | None
    reference_range: float | None
    projected_up_level: float | None
    projected_down_level: float | None
    up_state: Literal["completed", "censored", "truncated", "unavailable"]
    down_state: Literal["completed", "censored", "truncated", "unavailable"]
    up_touched: bool | None
    down_touched: bool | None
    up_touch_at: datetime | None
    down_touch_at: datetime | None
    up_minutes_to_hit: float | None
    down_minutes_to_hit: float | None
    touch_order: Literal["none", "up_only", "down_only", "up_then_down", "down_then_up", "unknown_same_source_bar"] | None
    upper_excursion_range_units: float | None
    lower_excursion_range_units: float | None


class SequenceReferenceDrilldown(BaseModel):
    limit: int
    total_count: int
    returned_count: int
    omitted_count: int
    rows: list[SequenceReferenceSessionRow]


class SequenceReferenceExcursions(BaseModel):
    eligible: int
    unavailable_zero_range: int
    upper_range_units: SequenceReferenceDistribution
    lower_range_units: SequenceReferenceDistribution


class SequenceReferenceRangeAnalysis(BaseModel):
    definitions: dict[str, str]
    candidate_sessions: int
    eligible_sessions: int
    status_counts: dict[str, int]
    observation_state_counts: dict[str, int]
    unavailable_reason_counts: dict[str, int]
    projected_levels: list[SequenceReferenceLevel]
    touch_order_distribution: list[SequenceTouchOrderRow]
    excursions: SequenceReferenceExcursions
    drilldown: SequenceReferenceDrilldown


class SequenceSessionCandle(BaseModel):
    time: int
    timestamp: datetime
    open: float
    high: float
    low: float
    close: float


class SequenceClockOption(BaseModel):
    index: int
    label: str
    start: datetime
    end: datetime
    available: bool


class SequenceSessionDetailResponse(BaseModel):
    symbol: str
    timeframe: str
    timezone: Literal["America/New_York"]
    session: SequenceReferenceSessionRow
    clock_options: list[SequenceClockOption]
    bars_total: int
    bars_returned: int
    truncated: bool
    bars: list[SequenceSessionCandle]


class SequenceSourceContract(BaseModel):
    timestamp_semantics: Literal["bar_open_utc"]
    completed_bar_rule: str
    as_of: datetime | None
    timezone: Literal["America/New_York"]
    timezone_offset_at_as_of: str | None
    requested_date_semantics: str
    calendar: str
    calendar_timezone: str | None
    calendar_source: str
    sequence_clock_policy: str
    dst_policy: str
    trading_day_policy: str
    duration_units: str
    join_key_policy: str
    gap_policy: str
    completed_windows: int
    truncated_windows: int
    unavailable_windows: int
    missing_sequence_open_bar_windows: int
    scheduled_closed_bar_slots: int | None
    missing_expected_active_bars: int | None
    unclassified_gap_slots: int | None
    unexpected_bar_opens: int
    loaded_rows: int
    retained_rows: int
    excluded_duplicate_rows: int
    excluded_non_finite_rows: int
    excluded_invalid_ohlc_rows: int
    excluded_incomplete_rows: int
    input_boundary: str


class SequenceAnalysisResponse(BaseModel):
    symbol: str
    timeframe: str
    level_mode: Literal["points", "percent"]
    requested_start_date: date
    requested_end_date: date
    data_start: datetime
    data_end: datetime
    total_samples: int
    rows: list[SequenceLevelRow]
    combinations: list[SequenceCombinationRow]
    source_contract: SequenceSourceContract
    reference_range_analysis: SequenceReferenceRangeAnalysis
