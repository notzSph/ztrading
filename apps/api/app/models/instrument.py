# apps/api/app/models/instrument.py
from sqlalchemy import Column, DateTime, Index, Integer, String, text
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func

from app.core.db import Base
from app.libs.ticker_logo import resolve_ticker_logo


class Instrument(Base):
    __tablename__ = "instruments"
    __table_args__ = (
        Index("ix_instruments_symbol", "symbol"),
        Index("ix_instruments_ticker", "ticker"),
        Index(
            "uq_instruments_ticker_not_null",
            "ticker",
            unique=True,
            postgresql_where=text("ticker IS NOT NULL"),
        ),
        Index(
            "uq_instruments_symbol_root",
            "symbol",
            unique=True,
            postgresql_where=text("ticker IS NULL"),
        ),
    )

    # ID
    id = Column(Integer, primary_key=True, autoincrement=True)

    # Asset Infos
    ticker = Column(String, nullable=True)
    symbol = Column(String, nullable=False)
    name = Column(String, nullable=True)
    market = Column(String, nullable=True)
    exchange = Column(String, nullable=True)
    asset_type = Column(String, nullable=True)

    created_at = Column(
        DateTime(timezone=True),
        server_default=func.now(),
        nullable=False,
    )

    @property
    def logo_url(self) -> str | None:
        return resolve_ticker_logo(self.symbol)

    # Relationships
    bars = relationship("OHLC", back_populates="instrument")
    trades = relationship("Trade", back_populates="instrument", lazy="selectin")
