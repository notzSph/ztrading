from datetime import datetime

from pydantic import BaseModel


class InstrumentBase(BaseModel):
    symbol: str
    name: str | None = None
    market: str | None = None
    exchange: str | None = None
    asset_type: str | None = None


class InstrumentCreate(InstrumentBase):
    pass


class InstrumentRead(InstrumentBase):
    id: int
    created_at: datetime

    class Config:
        from_attributes = True
