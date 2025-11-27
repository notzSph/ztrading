from __future__ import annotations

from datetime import date
from typing import Literal

from pydantic import BaseModel


class SessionWindowConfig(BaseModel):
    label: str
    start: str
    end: str


class SessionWindowStats(BaseModel):
    label: str
    samples: int
    bullish_count: int
    bullish_rate: float
    bearish_count: int
    bearish_rate: float
    average_delta: float
    average_abs_delta: float
    median_abs_delta: float


class SessionMagnitudeComparison(BaseModel):
    samples: int
    second_bigger_count: int
    second_bigger_rate: float
    first_bigger_count: int
    first_bigger_rate: float
    equal_abs_delta_count: int
    equal_abs_delta_rate: float


class SessionDirectionalMatrixRow(BaseModel):
    first_direction: Literal["bullish", "bearish"]
    second_direction: Literal["bullish", "bearish"]
    count: int
    rate: float


class SessionConditionalBreakdown(BaseModel):
    samples: int
    second_bullish_count: int
    second_bullish_rate: float
    second_bearish_count: int
    second_bearish_rate: float
    second_bigger_count: int
    second_bigger_rate: float
    first_bigger_count: int
    first_bigger_rate: float
    equal_abs_delta_count: int
    equal_abs_delta_rate: float
    average_second_delta: float
    average_second_abs_delta: float


class SessionConditionalSet(BaseModel):
    first_bullish: SessionConditionalBreakdown
    first_bearish: SessionConditionalBreakdown


class SessionPerTradingDayRow(BaseModel):
    trading_week: date
    trading_date: date
    first_delta: float
    first_abs_delta: float
    first_direction: Literal["bullish", "bearish"]
    second_delta: float
    second_abs_delta: float
    second_direction: Literal["bullish", "bearish"]
    direction_relation: Literal["same", "opposite"]
    second_bigger: bool
    first_bigger: bool
    equal_abs_delta: bool


class SessionComparisonResponse(BaseModel):
    symbol: str
    timeframe: str
    timezone: str
    trading_day_start: str
    trading_day_end: str
    requested_start_date: date
    requested_end_date: date
    analyzed_start_date: date
    analyzed_end_date: date
    total_bars: int
    total_samples: int
    first_window: SessionWindowConfig
    second_window: SessionWindowConfig
    first_window_stats: SessionWindowStats
    second_window_stats: SessionWindowStats
    same_direction_count: int
    same_direction_rate: float
    opposite_direction_count: int
    opposite_direction_rate: float
    same_direction_comparison: SessionMagnitudeComparison
    opposite_direction_comparison: SessionMagnitudeComparison
    directional_matrix: list[SessionDirectionalMatrixRow]
    conditionals: SessionConditionalSet
    per_trading_day_rows: list[SessionPerTradingDayRow]
