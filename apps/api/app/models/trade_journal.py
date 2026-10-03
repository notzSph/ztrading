from sqlalchemy import Column, DateTime, ForeignKey, Integer, String, Text
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func

from app.core.db import Base


class TradeJournalComment(Base):
    __tablename__ = "trade_journal_comments"

    id = Column(Integer, primary_key=True, autoincrement=True)
    trade_pk = Column(Integer, ForeignKey("trades.pk", ondelete="CASCADE"), nullable=False, index=True)
    author_user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    body = Column(Text, nullable=False)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)

    trade = relationship("Trade", back_populates="journal_comments")


class TradeJournalAttachment(Base):
    __tablename__ = "trade_journal_attachments"

    id = Column(Integer, primary_key=True, autoincrement=True)
    trade_pk = Column(Integer, ForeignKey("trades.pk", ondelete="CASCADE"), nullable=False, index=True)
    uploaded_by_user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    storage_filename = Column(String(36), nullable=False, unique=True)
    original_filename = Column(String(120), nullable=False)
    content_type = Column(String(32), nullable=False)
    byte_size = Column(Integer, nullable=False)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)

    trade = relationship("Trade", back_populates="journal_attachments")
