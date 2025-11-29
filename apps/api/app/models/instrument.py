# apps/api/app/models/instrument.py
from sqlalchemy import Column, DateTime, Integer, String
from sqlalchemy.sql import func
from sqlalchemy.orm import relationship

from app.core.db import Base


class Instrument(Base):
    __tablename__ = "instruments"

    # ID
    id = Column(Integer, primary_key=True, autoincrement=True)

    # Asset Infos
    symbol = Column(String, unique=True, nullable=False, index=True)
    name = Column(String, nullable=True)
    market = Column(String, nullable=True)
    exchange = Column(String, nullable=True)
    asset_type = Column(String, nullable=True)

    created_at = Column(
        DateTime(timezone=True),
        server_default=func.now(),
        nullable=False,
    )

    # Relationships
    bars = relationship("OHLC", back_populates="instrument")
    trades = relationship("Trade", back_populates="instrument", lazy="selectin")
