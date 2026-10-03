from __future__ import annotations

from sqlalchemy import Column, DateTime, ForeignKey, Integer, JSON, String
from sqlalchemy.sql import func

from app.core.db import Base


class TradeImportBatch(Base):
    """Immutable parsed import snapshot used by preview and one confirmation."""

    __tablename__ = "trade_import_batches"

    id = Column(String(36), primary_key=True)
    confirmation_token_hash = Column(String(64), nullable=False)
    created_by_user_id = Column(
        Integer,
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    organization_id = Column(
        Integer,
        ForeignKey("organizations.id", ondelete="CASCADE"),
        nullable=True,
        index=True,
    )
    target_account_id = Column(
        Integer,
        ForeignKey("accounts.id", ondelete="CASCADE"),
        nullable=True,
        index=True,
    )
    source_filename = Column(String(255), nullable=True)
    source_sha256 = Column(String(64), nullable=False)
    source_timezone = Column(String(255), nullable=False)
    parser_version = Column(String(32), nullable=False)
    parsed_rows = Column(JSON, nullable=False)
    status = Column(String(16), nullable=False, default="pending", index=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    expires_at = Column(DateTime(timezone=True), nullable=False)
    confirmed_at = Column(DateTime(timezone=True), nullable=True)
    created_count = Column(Integer, nullable=True)
    duplicate_count = Column(Integer, nullable=True)
    source_duplicate_count = Column(Integer, nullable=False, default=0)


class TradeImportItem(Base):
    """Persistent provenance link from an import batch to each created trade."""

    __tablename__ = "trade_import_items"

    id = Column(Integer, primary_key=True, autoincrement=True)
    import_id = Column(
        String(36),
        ForeignKey("trade_import_batches.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    trade_pk = Column(
        Integer,
        ForeignKey("trades.pk", ondelete="CASCADE"),
        nullable=False,
        unique=True,
        index=True,
    )
    external_trade_id = Column(String, nullable=False)
