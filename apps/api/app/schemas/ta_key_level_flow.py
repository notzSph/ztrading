from datetime import date, datetime
from pydantic import BaseModel

class KeyLevelFlowRow(BaseModel):
    level: str
    side: str
    setup: str
    samples: int
    avg_directional_forward_return_percent: float
    median_directional_forward_return_percent: float
    follow_through_rate: float

class KeyLevelFlowResponse(BaseModel):
    symbol: str
    timeframe: str
    requested_start_date: date
    requested_end_date: date
    data_start: datetime | None
    data_end: datetime | None
    lookback_bars: int
    forward_bars: int
    touch_bps: float
    total_delta_bars: int
    events: int
    rows: list[KeyLevelFlowRow]
