from datetime import date, datetime
from decimal import Decimal
from typing import Any

from pydantic import BaseModel, ConfigDict, Field


class AgentTokenCreate(BaseModel):
    name: str = Field(min_length=1, max_length=100)
    scopes: list[str] = Field(min_length=1)
    expires_at: datetime | None = None


class AgentTokenCreated(BaseModel):
    id: int
    name: str
    scopes: list[str]
    expires_at: datetime | None
    token: str


class AgentTokenRead(BaseModel):
    id: int
    name: str
    scopes: list[str]
    expires_at: datetime | None
    revoked: bool
    created_at: datetime
    last_used_at: datetime | None
    model_config = ConfigDict(from_attributes=True)


class TradingDayPlanWrite(BaseModel):
    max_daily_loss: Decimal | None = Field(default=None, ge=0)
    execution_cap: int = Field(default=15, ge=1, le=100)
    status: str = Field(default="planned", pattern="^(planned|active|closed)$")
    plan: dict[str, Any] = Field(default_factory=dict)


class TradingDayReviewWrite(BaseModel):
    status: str = Field(default="closed", pattern="^(active|closed)$")
    review: dict[str, Any] = Field(default_factory=dict)


class TradingDayRead(BaseModel):
    trade_date: date
    status: str
    max_daily_loss: Decimal | None
    execution_cap: int
    plan: dict[str, Any]
    review: dict[str, Any]
    model_config = ConfigDict(from_attributes=True)
