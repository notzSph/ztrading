from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field, field_validator


MAX_OHLC_CSV_BYTES = 10_000_000
SYMBOL_PATTERN = r"^[A-Za-z0-9][A-Za-z0-9._:/-]{0,63}$"
TIMEFRAME_PATTERN = r"^[1-9][0-9]{0,5}[smhdwM]$"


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
    model_config = ConfigDict(extra="forbid")

    symbol: str = Field(min_length=1, max_length=64, pattern=SYMBOL_PATTERN)
    timeframe: str = Field(default="5m", min_length=2, max_length=8, pattern=TIMEFRAME_PATTERN)
    csv_data: str = Field(min_length=1, max_length=MAX_OHLC_CSV_BYTES)

    @field_validator("symbol", "timeframe", mode="before")
    @classmethod
    def strip_identifier_fields(cls, value):
        return value.strip() if isinstance(value, str) else value

    @field_validator("csv_data")
    @classmethod
    def bound_csv_bytes(cls, value: str) -> str:
        if len(value.encode("utf-8")) > MAX_OHLC_CSV_BYTES:
            raise ValueError("CSV data exceeds the maximum byte size")
        return value
