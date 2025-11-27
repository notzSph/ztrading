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
    volume: float | None = None
    vol_delta_open: float | None = None
    vol_delta_high: float | None = None
    vol_delta_low: float | None = None
    vol_delta_close: float | None = None
    open_interest: float | None = None


class OHLCCreate(OHLCBase):
    pass


class OHLCRead(OHLCBase):
    id: int

    class Config:
        from_attributes = True

class OHLCTV(BaseModel):
    time: int   # Unix seconds
    open: float
    high: float
    low: float
    close: float


class OhlcFeedOption(BaseModel):
    symbol: str
    timeframe: str
    bars: int
    first_bar: datetime
    last_bar: datetime

class OhlcCsvImport(BaseModel):
    symbol: str                 # e.g. "EURUSD"
    timeframe: str = "5m"       # "5m", "1h", etc.
    csv_data: str     
