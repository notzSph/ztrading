from sqlalchemy import Column, DateTime, ForeignKey, Integer, JSON, String, UniqueConstraint
from sqlalchemy.sql import func

from app.core.db import Base


class TradeFilterPreset(Base):
    __tablename__ = "trade_filter_presets"
    __table_args__ = (
        UniqueConstraint(
            "owner_user_id",
            "scope_key",
            "name_key",
            name="ux_trade_filter_presets_owner_scope_name",
        ),
    )

    id = Column(String(36), primary_key=True)
    owner_user_id = Column(
        Integer,
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    # A non-null canonical context identifier prevents PostgreSQL NULL-unique
    # semantics from merging personal, combined, or organization presets.
    scope_key = Column(String(64), nullable=False, index=True)
    organization_id = Column(
        Integer,
        ForeignKey("organizations.id", ondelete="CASCADE"),
        nullable=True,
        index=True,
    )
    name = Column(String(80), nullable=False)
    name_key = Column(String(80), nullable=False)
    config = Column(JSON, nullable=False)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    updated_at = Column(
        DateTime(timezone=True),
        server_default=func.now(),
        onupdate=func.now(),
        nullable=False,
    )
