from __future__ import annotations

from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel


class SequenceTimeHitRate(BaseModel):
    minutes: int
    hit_rate: float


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
