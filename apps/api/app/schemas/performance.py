from typing import Optional, Any, Dict, List, Literal

from pydantic import BaseModel, Field, ConfigDict, field_serializer
from decimal import Decimal

MAX_CSV_CHARS = 2_000_000
MAX_TRADES = 200_000

ByValue = Optional[
    Literal[
        "All",
        "dayofweek", "month", "hour",
        "duration_bucket",
        "account", "market", "ticker", "symbol", "session", "quantity",
    ]
]
class TradeIn(BaseModel):
    PnL: float
    Position: Optional[str] = None
    extra: Dict[str, Any] = Field(default_factory=dict)

    model_config = ConfigDict(extra="forbid")

class PerfRequest(BaseModel):
    csv_data: Optional[str] = Field(default=None, max_length=MAX_CSV_CHARS)
    trades: Optional[List[TradeIn]] = None
    by: ByValue = None
    compact: bool = True
    user_id: int | None = None
    trade_type: str | None = None

    model_config = ConfigDict(extra="forbid")


DrilldownMetric = Literal[
    "Gross PnL", "Fees", "Swap", "Net PnL",
    "Won Trades", "Lost Trades", "Total Trades", "Win Rate (%)",
    "Avg Win", "Avg Loss", "Max Win", "Max Loss",
    "Profit Factor", "Expectancy",
    "Mean", "Std", "Median", "skewness", "kurtosis_excess", "VaR", "CVaR", "tail_ratio",
]


class PerformanceDrilldownRequest(BaseModel):
    """Resolve a displayed metric to its mathematically defined source trades."""

    metric: DrilldownMetric
    by: ByValue = None
    group: str = Field(default="All", min_length=1, max_length=128)
    user_id: int | None = None
    limit: int = Field(default=100, ge=1, le=250)

    model_config = ConfigDict(extra="forbid")


class PerformanceTradeIdentity(BaseModel):
    pk: int
    account_id: int
    trade_id: str


class PerformanceDrilldownResponse(BaseModel):
    metric: DrilldownMetric
    by: ByValue
    group: str
    scope_mode: str
    definition: str
    membership: str
    denominator_count: int
    contributors_count: int
    contributors_returned: int
    truncated: bool
    exact_additive_total: Decimal | None = None
    exact_additive_unit: Literal["native_pnl"] | None = None
    members: list[PerformanceTradeIdentity]
    omissions: list[str] = Field(default_factory=list)

    @field_serializer("exact_additive_total", when_used="json")
    def serialize_exact_total(self, value: Decimal | None) -> str | None:
        if value is None:
            return None
        serialized = format(value, "f")
        return serialized if "." in serialized else f"{serialized}.0"


class PerformanceAnalysisResponse(BaseModel):
    performance: dict[str, dict[str, Any]]
