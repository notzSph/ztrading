from sqlalchemy import Column, DateTime, ForeignKey, Integer, JSON, String, UniqueConstraint
from sqlalchemy.sql import func

from app.core.db import Base


class InsiderDigest(Base):
    __tablename__ = "insider_digests"
    __table_args__ = (UniqueConstraint("owner_user_id", "period", "run_key"),)

    id = Column(Integer, primary_key=True)
    owner_user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    period = Column(String(8), nullable=False, index=True)
    run_key = Column(String(64), nullable=False)
    generated_at = Column(DateTime(timezone=True), nullable=False)
    digest_text = Column(String, nullable=False)
    signals = Column(JSON, nullable=False, default=list)
    failures = Column(JSON, nullable=False, default=list)
    bars_count = Column(Integer, nullable=False, default=0)
    signals_count = Column(Integer, nullable=False, default=0)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
