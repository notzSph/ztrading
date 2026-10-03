from __future__ import annotations

from sqlalchemy import Boolean, Column, DateTime, ForeignKey, Index, Integer, JSON, String, Text, text
from sqlalchemy.orm import relationship

from app.core.db import Base


class ModelJobAdmissionLock(Base):
    __tablename__ = "model_job_admission_lock"

    id = Column(Integer, primary_key=True)
    touched_at = Column(DateTime(timezone=True), nullable=False)


class ModelJobRecord(Base):
    __tablename__ = "model_jobs"
    __table_args__ = (
        Index("ix_model_jobs_owner_created", "owner_id", "created_at"),
        Index("ix_model_jobs_status_lease", "status", "lease_expires_at"),
        Index("ix_model_jobs_owner_cache", "owner_id", "cache_key"),
        Index(
            "uq_model_jobs_active_owner_cache",
            "owner_id",
            "cache_key",
            unique=True,
            postgresql_where=text("status IN ('queued', 'running')"),
            sqlite_where=text("status IN ('queued', 'running')"),
        ),
        Index("ix_model_jobs_expires", "expires_at"),
    )

    id = Column(String(36), primary_key=True)
    owner_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    model = Column(String(32), nullable=False)
    status = Column(String(32), nullable=False)
    schema_version = Column(Integer, nullable=False)
    cache_key = Column(String(64), nullable=False)
    cache_manifest = Column(JSON, nullable=False)
    config = Column(JSON, nullable=False)
    input_payload = Column(JSON, nullable=False)
    timeframe = Column(String(8), nullable=False)
    market_calendar = Column(String(32), nullable=False)
    as_of = Column(DateTime(timezone=True), nullable=False)
    created_at = Column(DateTime(timezone=True), nullable=False)
    started_at = Column(DateTime(timezone=True), nullable=True)
    finished_at = Column(DateTime(timezone=True), nullable=True)
    expires_at = Column(DateTime(timezone=True), nullable=False)
    lease_owner = Column(String(64), nullable=True)
    lease_expires_at = Column(DateTime(timezone=True), nullable=True)
    attempt_count = Column(Integer, nullable=False, default=0)
    cancel_requested = Column(Boolean, nullable=False, default=False)
    result = Column(JSON, nullable=True)
    error = Column(Text, nullable=True)

    owner = relationship("User")
