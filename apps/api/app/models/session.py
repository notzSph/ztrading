# apps/api/app/models/session.py
from sqlalchemy import Column, Integer, String, DateTime, ForeignKey
from sqlalchemy.sql import func
from sqlalchemy.orm import relationship

from app.core.db import Base


class UserSession(Base):
    __tablename__ = "user_sessions"

    # ID
    id = Column(Integer, primary_key=True, autoincrement=True)

    # Session Info
    session_token = Column(String, unique=True, index=True, nullable=False)
    user_id = Column(
        Integer,
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    user = relationship("User", back_populates="sessions")

    user_agent = Column(String, nullable=True)
    ip_address = Column(String, nullable=True)
    active_organization_id = Column(
        Integer,
        ForeignKey("organizations.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    active_organization = relationship("Organization", lazy="selectin")
    active_scope = Column(
        String,
        nullable=False,
        default="personal",
        server_default="personal",
    )

    # Timestamps
    created_at = Column(
        DateTime(timezone=True),
        server_default=func.now(),
        nullable=False,
    )
    expires_at = Column(DateTime(timezone=True), nullable=False)
