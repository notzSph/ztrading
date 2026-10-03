from __future__ import annotations

from typing import Any

from pydantic import BaseModel, ConfigDict, Field


class RegimeExplorerResponse(BaseModel):
    """Stable envelope; row/metric dictionaries remain extensible for model adapters."""

    model_config = ConfigDict(extra="forbid")

    symbol: str
    timeframe: str
    requested_start: str
    requested_end: str
    contract: dict[str, Any]
    semantics: dict[str, str]
    quality: dict[str, Any]
    fit: dict[str, Any]
    evaluation: dict[str, Any]
    statistics: dict[str, Any]
    counts: dict[str, int]
    rows: list[dict[str, Any]] = Field(max_length=50_000)
