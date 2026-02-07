# apps/api/app/models/trade.py
import enum

from sqlalchemy import (
    Column,
    DateTime,
    Enum as SAEnum,
    ForeignKey,
    Integer,
    Numeric,
    String,
    UniqueConstraint
)
from sqlalchemy.orm import relationship

from app.core.db import Base


class TradeType(enum.Enum):
    Long = "Long"
    Short = "Short"


class Trade(Base):
    __tablename__ = "trades"
    __table_args__ = (
        UniqueConstraint("user_id", "account", "id", name="ux_trades_user_account_id"),
    )

    # Internal pk
    pk = Column(Integer, primary_key=True, autoincrement=True)

    # External ID (string, trade ticket)
    id = Column(String, index=True, nullable=False)

    # Ownership
    user_id = Column(
        Integer,
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    user = relationship("User", back_populates="trades")

    # Instrument link (optional, can be NULL if symbol not mapped)
    instrument_id = Column(
        Integer,
        ForeignKey("instruments.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    instrument = relationship("Instrument", back_populates="trades")

    # Account / Market / Ticker
    account = Column(String, nullable=False, index=True)
    market = Column(String, nullable=False)              # e.g. "FX", "Stocks", "Crypto"
    ticker = Column(String, nullable=False, index=True)  # e.g. "EURUSD", "AAPL"

    # Trade Details
    entry_time = Column(DateTime(timezone=True), nullable=False)
    entry_price = Column(Numeric(18, 6), nullable=False)
    exit_time = Column(DateTime(timezone=True), nullable=False)
    exit_price = Column(Numeric(18, 6), nullable=False)

    type = Column(SAEnum(TradeType, name="trade_type"), nullable=False)

    # Sizing & costs
    quantity = Column(Numeric(18, 6), nullable=False)
    fees = Column(Numeric(18, 6), nullable=True, default=0)
    swap = Column(Numeric(18, 6), nullable=True, default=0)

    # PnL
    gross_pnl = Column(Numeric(18, 6), nullable=True, default=0)
    net_pnl = Column(Numeric(18, 6), nullable=True, default=0)
    cumulative_pnl = Column(Numeric(18, 6), nullable=True, default=0)
