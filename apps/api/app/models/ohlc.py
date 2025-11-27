# apps/api/app/models/ohlc.py
from sqlalchemy import (
    Column,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    String,
    UniqueConstraint,
)
from sqlalchemy.orm import relationship

from app.core.db import Base


class OHLC(Base):
    __tablename__ = "ohlc"
    __table_args__ = (
        UniqueConstraint(
            "instrument_id",
            "timeframe",
            "timestamp",
            name="uq_ohlc_instrument_timeframe_ts",
        ),
    )

    id = Column(Integer, primary_key=True, autoincrement=True)

    instrument_id = Column(
        Integer,
        ForeignKey("instruments.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )

    timeframe = Column(String, nullable=False)      # "1m", "5m", "1h", "1d", etc.
    timestamp = Column(DateTime(timezone=True), nullable=False)

    open = Column(Float, nullable=False)
    high = Column(Float, nullable=False)
    low = Column(Float, nullable=False)
    close = Column(Float, nullable=False)

    # Optional order-flow fields supplied by footprint/datafeed exports.
    volume = Column(Float, nullable=True)
    vol_delta_open = Column(Float, nullable=True)
    vol_delta_high = Column(Float, nullable=True)
    vol_delta_low = Column(Float, nullable=True)
    vol_delta_close = Column(Float, nullable=True)
    open_interest = Column(Float, nullable=True)

    instrument = relationship("Instrument", back_populates="bars")
