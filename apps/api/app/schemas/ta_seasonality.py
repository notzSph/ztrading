from datetime import date
from pydantic import BaseModel

class SeasonalPoint(BaseModel): slot: int; value: float
class SeasonalActualPoint(SeasonalPoint): date: date
class SeasonalMonthRead(BaseModel): month: int; average_return: float; win_rate: float; samples: int
class SeasonalityRead(BaseModel):
    symbol: str; ticker: str; data_start: date; data_end: date; years_available: int
    models: dict[str, list[SeasonalPoint]]; monthly: dict[str, list[SeasonalMonthRead]]; actual: list[SeasonalActualPoint]
