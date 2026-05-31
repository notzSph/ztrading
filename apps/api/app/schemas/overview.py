from typing import Any

from pydantic import BaseModel, Field


class EquityPointRead(BaseModel):
    trade: int
    time: str
    value: float


class TradeOverviewRead(BaseModel):
    requested_identifier: str
    resolved_identifier: str
    total_trades: int = 0
    performance_summary: dict[str, Any] = Field(default_factory=dict)
    equity_curve: list[EquityPointRead] = Field(default_factory=list)


class TimedTradeOverviewRead(TradeOverviewRead):
    timing: dict[str, dict[str, dict[str, Any]]] = Field(default_factory=dict)
