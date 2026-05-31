from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field

from app.schemas.overview import EquityPointRead


class InstrumentBase(BaseModel):
    ticker: str | None = None
    symbol: str
    name: str | None = None
    market: str | None = None
    exchange: str | None = None
    asset_type: str | None = None

    model_config = ConfigDict(from_attributes=True)


class InstrumentCreate(InstrumentBase):
    pass


class InstrumentRead(InstrumentBase):
    id: int
    created_at: datetime
    logo_url: str | None = None


class InstrumentOverviewRead(BaseModel):
    requested_identifier: str
    resolved_identifier: str
    scope_type: Literal["ticker", "symbol"]
    ticker: str | None = None
    symbol: str
    name: str | None = None
    market: str | None = None
    exchange: str | None = None
    asset_type: str | None = None
    logo_url: str | None = None
    total_trades: int = 0
    performance_summary: dict[str, Any] = Field(default_factory=dict)
    equity_curve: list[EquityPointRead] = Field(default_factory=list)
    timing: dict[str, dict[str, dict[str, Any]]] = Field(default_factory=dict)
