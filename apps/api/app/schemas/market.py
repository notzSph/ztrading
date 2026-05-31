from app.schemas.overview import TimedTradeOverviewRead


class MarketOverviewRead(TimedTradeOverviewRead):
    market: str
