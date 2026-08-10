from sqlalchemy import Column, Date, DateTime, Index, Integer, String, UniqueConstraint
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.sql import func

from app.core.db import Base


class COTReport(Base):
    """One CFTC Legacy Futures-Only observation for a tracked futures market."""

    __tablename__ = "cot_reports"
    __table_args__ = (
        UniqueConstraint("symbol", "report_date", name="uq_cot_reports_symbol_date"),
        Index("ix_cot_reports_symbol_date", "symbol", "report_date"),
    )

    id = Column(Integer, primary_key=True, autoincrement=True)
    symbol = Column(String, nullable=False)
    cftc_contract_market_code = Column(String, nullable=False)
    market_name = Column(String, nullable=False)
    report_date = Column(Date, nullable=False)
    open_interest = Column(Integer, nullable=False)
    commercial_long = Column(Integer, nullable=False)
    commercial_short = Column(Integer, nullable=False)
    noncommercial_long = Column(Integer, nullable=False)
    noncommercial_short = Column(Integer, nullable=False)
    position_groups = Column(JSONB, nullable=False, server_default="{}")
    fetched_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
