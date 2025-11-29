from datetime import datetime
from decimal import Decimal

from pydantic import BaseModel

from app.models.trade import TradeType  # reuse your enum


class TradeBase(BaseModel):
    # external business ID (ticket)
    id: str

    account: str
    market: str
    ticker: str

    instrument_id: int | None = None

    entry_time: datetime
    entry_price: Decimal
    exit_time: datetime
    exit_price: Decimal

    type: TradeType  # "Long" / "Short"

    quantity: Decimal
    fees: Decimal | None = None
    swap: Decimal | None = None

    gross_pnl: Decimal | None = None
    net_pnl: Decimal | None = None
    cumulative_pnl: Decimal | None = None


class TradeCreate(TradeBase):
    """
    We don’t expose user_id here – we’ll set trade.user_id from the
    authenticated user in the route (current_user).
    """
    pass


class TradeRead(TradeBase):
    pk: int          # internal DB primary key
    user_id: int

    class Config:
        from_attributes = True
