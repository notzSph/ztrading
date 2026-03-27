from pydantic import BaseModel, Field
from typing import List, Literal, Optional

CorrMethod = Literal["pearson", "spearman", "kendall"]
CorrSeries = Literal["close", "pct_return", "log_return"]
Timeframe = Literal["M15", "H1", "H4", "D1"]

class CorrelationRequest(BaseModel):
    pairs: List[str] = Field(min_length=2)  # e.g. ["EU","GU","DX"]
    timeframe: Timeframe = "H1"
    series: CorrSeries = "log_return"
    method: CorrMethod = "pearson"
    lookback_bars: int = 1500

    # TODO optional: later add start/end, window, alignment mode, etc.


class CorrelationResponse(BaseModel):
    pairs: List[str]
    timeframe: str
    series: str
    method: str
    start: str
    end: str
    n: int
    matrix: List[List[float]]