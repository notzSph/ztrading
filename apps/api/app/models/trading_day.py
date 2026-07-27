from sqlalchemy import Column, Date, DateTime, ForeignKey, Integer, JSON, Numeric, String, UniqueConstraint
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func

from app.core.db import Base


class TradingDay(Base):
    __tablename__ = "trading_days"
    __table_args__ = (UniqueConstraint("owner_user_id", "trade_date", name="ux_trading_days_owner_date"),)

    id = Column(Integer, primary_key=True, autoincrement=True)
    owner_user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    trade_date = Column(Date, nullable=False, index=True)
    status = Column(String, nullable=False, default="planned")
    max_daily_loss = Column(Numeric(18, 2), nullable=True)
    execution_cap = Column(Integer, nullable=False, default=15)
    plan = Column(JSON, nullable=False, default=dict)
    review = Column(JSON, nullable=False, default=dict)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False)

    owner = relationship("User", back_populates="trading_days")
