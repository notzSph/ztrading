from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field


class InsiderDigestWrite(BaseModel):
    period: Literal["daily", "weekly"]
    run_key: str = Field(min_length=1, max_length=64)
    generated_at: datetime
    digest_text: str
    signals: list[dict[str, Any]] = Field(default_factory=list)
    failures: list[str] = Field(default_factory=list)
    bars_count: int = Field(default=0, ge=0)
    signals_count: int = Field(default=0, ge=0)


class InsiderDigestRead(BaseModel):
    id: int
    period: Literal["daily", "weekly"]
    run_key: str
    generated_at: datetime
    digest_text: str
    signals: list[dict[str, Any]]
    failures: list[str]
    bars_count: int
    signals_count: int
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


class InsiderOverviewRead(BaseModel):
    total_digests: int
    daily_digests: int
    weekly_digests: int
    total_signals: int
    latest_daily: InsiderDigestRead | None
    latest_weekly: InsiderDigestRead | None
