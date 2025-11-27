from pydantic import BaseModel, Field, ConfigDict
from typing import Optional, Any, Dict, List, Literal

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

    model_config = ConfigDict(extra="forbid")
