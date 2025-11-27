# apps/api/app/schemas/trade.py
from datetime import datetime
from decimal import Decimal

from pydantic import BaseModel, ConfigDict

from app.models.trade import TradeType  # reuse your enum


class TradeBase(BaseModel):
    # external business ID (ticket)
    id: str

    account: str
    account_id: int | None = None
    market: str | None = None
    ticker: str
    instrument_id: int | None = None

    entry_time: datetime
    entry_price: Decimal
    exit_time: datetime
    exit_price: Decimal

    type: TradeType 

    quantity: Decimal
    fees: Decimal | None = None
    swap: Decimal | None = None

    gross_pnl: Decimal | None = None
    net_pnl: Decimal | None = None
    cumulative_pnl: Decimal | None = None

    model_config = ConfigDict(from_attributes=True)


class TradeCreate(TradeBase):
    """
    For future manual creation endpoints if you want them.
    We don't expose user_id here; the route sets it from current_user.
    """
    pass


class TradeRead(TradeBase):
    pk: int          # internal DB primary key
    user_id: int | None = None
    operator_user_id: int | None = None
    symbol: str | None = None
    name: str | None = None
    logo_url: str | None = None

    # model_config inherited from TradeBase is enough,
    # but you could override here if you want different behaviour.


class TradeCsvImport(BaseModel):
    """
    Payload for the CSV import endpoint.
    """
    csv_data: str
    std_ticker: bool = True
    target_user_id: int | None = None
    target_account_id: int | None = None
