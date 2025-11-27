from datetime import date, datetime

from pydantic import BaseModel


class COTHistoryPointRead(BaseModel):
    report_date: date
    commercial_net: int
    groups: dict[str, dict[str, int]]


class COTMarketRead(BaseModel):
    symbol: str
    market_name: str
    report_date: date
    open_interest: int
    commercial_long: int
    commercial_short: int
    commercial_net: int
    commercial_net_change: int | None
    commercial_net_pct_open_interest: float | None
    five_year_percentile: float
    three_year_cot_index: float
    history: list[COTHistoryPointRead]


class COTOverviewRead(BaseModel):
    markets: list[COTMarketRead]
    updated_at: datetime | None
