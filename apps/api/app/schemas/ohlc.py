from datetime import datetime

from pydantic import BaseModel


class OHLCBase(BaseModel):
    instrument_id: int
    timeframe: str
    timestamp: datetime
    open: float
    high: float
    low: float
    close: float


class OHLCCreate(OHLCBase):
    pass


class OHLCRead(OHLCBase):
    id: int

    class Config:
        from_attributes = True
