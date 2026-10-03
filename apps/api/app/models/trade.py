# apps/api/app/models/trade.py
import enum

from sqlalchemy import (
    Column,
    Boolean,
    DateTime,
    Enum as SAEnum,
    ForeignKey,
    Integer,
    JSON,
    Numeric,
    String,
    UniqueConstraint
)
from sqlalchemy.orm import relationship

from app.core.db import Base
from app.libs.ticker_logo import resolve_ticker_logo


class TradeType(enum.Enum):
    Long = "Long"
    Short = "Short"


class Trade(Base):
    __tablename__ = "trades"
    __table_args__ = (
        UniqueConstraint("account_id", "id", name="ux_trades_account_external_id"),
    )

    # Internal pk
    pk = Column(Integer, primary_key=True, autoincrement=True)

    # External ID (string, trade ticket)
    id = Column(String, index=True, nullable=False)

    # Personal legacy owner. Org-owned trade ownership is anchored by account_id.
    user_id = Column(
        Integer,
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=True,
        index=True,
    )
    user = relationship("User", back_populates="trades", foreign_keys=[user_id])

    operator_user_id = Column(
        Integer,
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    operator_user = relationship(
        "User",
        back_populates="operated_trades",
        foreign_keys=[operator_user_id],
    )

    # Instrument link (optional, can be NULL if symbol not mapped)
    instrument_id = Column(
        Integer,
        ForeignKey("instruments.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    instrument = relationship("Instrument", back_populates="trades", lazy="selectin")

    account_id = Column(
        Integer,
        ForeignKey("accounts.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    account_ref = relationship("Account", back_populates="trades", lazy="selectin")

    # Account / Market / Ticker
    account = Column(String, nullable=False, index=True)
    stored_market = Column("market", String, nullable=False)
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

    # User-authored journal metadata. Imported financial fields remain immutable here.
    journal_note = Column(String(4000), nullable=True)
    setup_tags = Column(JSON, nullable=False, default=list)
    mistake_tags = Column(JSON, nullable=False, default=list)
    plan_adherence = Column(String(16), nullable=True)
    reviewed = Column(Boolean, nullable=False, default=False, server_default="false")
    reviewed_at = Column(DateTime(timezone=True), nullable=True)
    reviewed_by_user_id = Column(
        Integer,
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    reviewed_by_user = relationship("User", foreign_keys=[reviewed_by_user_id])
    journal_comments = relationship(
        "TradeJournalComment",
        back_populates="trade",
        cascade="all, delete-orphan",
        passive_deletes=True,
    )
    journal_attachments = relationship(
        "TradeJournalAttachment",
        back_populates="trade",
        cascade="all, delete-orphan",
        passive_deletes=True,
    )

    @property
    def symbol(self) -> str | None:
        return self.instrument.symbol if self.instrument is not None else None

    @property
    def name(self) -> str | None:
        return self.instrument.name if self.instrument is not None else None

    @property
    def market(self) -> str | None:
        if self.instrument is not None and self.instrument.market:
            return self.instrument.market
        return self.stored_market

    @property
    def logo_url(self) -> str | None:
        if self.instrument is not None and self.instrument.logo_url:
            return self.instrument.logo_url
        return resolve_ticker_logo(self.ticker)
