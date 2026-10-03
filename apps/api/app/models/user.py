from sqlalchemy import Boolean, Column, DateTime, Integer, String
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func

from app.core.db import Base


class User(Base):
    __tablename__ = "users"

    # ID
    id = Column(Integer, primary_key=True, autoincrement=True)

    # Credentials
    username = Column(String, unique=True, nullable=False, index=True)
    email = Column(String, unique=True, nullable=False, index=True)
    hashed_password = Column(String, nullable=False)
    profile_pic = Column(String, nullable=True)
    preference_theme = Column(String, nullable=False, default="night", server_default="night")
    public_profile_enabled = Column(Boolean, nullable=False, default=False, server_default="false")
    public_profile_token = Column(String(64), unique=True, nullable=True, index=True)
    public_profile_show_best_asset = Column(Boolean, nullable=False, default=False, server_default="false")

    # Password reset
    reset_token_hash = Column(String(64), unique=True, nullable=True, index=True)
    reset_token_expires_at = Column(DateTime(timezone=True), nullable=True)

    # Metadata
    created_at = Column(
        DateTime(timezone=True),
        server_default=func.now(),
        nullable=False,
    )

    # Relationships
    trades = relationship(
        "Trade",
        back_populates="user",
        cascade="all, delete-orphan",
        passive_deletes=True,
        foreign_keys="Trade.user_id",
    )

    operated_trades = relationship(
        "Trade",
        back_populates="operator_user",
        passive_deletes=True,
        foreign_keys="Trade.operator_user_id",
    )

    sessions = relationship(
        "UserSession",
        back_populates="user",
        cascade="all, delete-orphan",
        passive_deletes=True,
    )

    memberships = relationship(
        "OrganizationMembership",
        back_populates="user",
        cascade="all, delete-orphan",
        passive_deletes=True,
        lazy="selectin",
    )

    owned_accounts = relationship(
        "Account",
        back_populates="owner_user",
        cascade="all, delete-orphan",
        passive_deletes=True,
        foreign_keys="Account.owner_user_id",
        lazy="selectin",
    )

    assigned_accounts = relationship(
        "Account",
        back_populates="assigned_user",
        passive_deletes=True,
        foreign_keys="Account.assigned_user_id",
        lazy="selectin",
    )

    trading_days = relationship(
        "TradingDay",
        back_populates="owner",
        cascade="all, delete-orphan",
        passive_deletes=True,
    )

    agent_api_tokens = relationship(
        "AgentApiToken",
        back_populates="owner",
        cascade="all, delete-orphan",
        passive_deletes=True,
    )

    @property
    def profile_type(self) -> str:
        return "business" if any(membership.is_admin for membership in self.memberships) else "individual"

    @property
    def organizations(self):
        return [membership.organization for membership in self.memberships if membership.organization is not None]
