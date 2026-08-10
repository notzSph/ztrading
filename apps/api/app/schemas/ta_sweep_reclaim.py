from datetime import date, datetime

from pydantic import BaseModel


class SweepReclaimRow(BaseModel):
    side: str
    setup: str
    direction: str
    samples: int
    win_rate: float
    avg_directional_forward_return_percent: float
    median_directional_forward_return_percent: float
    avg_mfe_percent: float
    avg_mae_percent: float


class SweepReclaimResponse(BaseModel):
    symbol: str
    timeframe: str
    level_period: str
    requested_start_date: date
    requested_end_date: date
    data_start: datetime | None
    data_end: datetime | None
    forward_bars: int
    sweep_bps: float
    total_bars: int
    events: int
    rows: list[SweepReclaimRow]
