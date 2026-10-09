from sqlalchemy import (
    CheckConstraint,
    Column,
    DateTime,
    ForeignKey,
    Integer,
    Numeric,
    String,
    UniqueConstraint,
)
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func

from app.core.db import Base


class Account(Base):
    __tablename__ = "accounts"
    __table_args__ = (
        UniqueConstraint(
            "owner_user_id",
            "organization_id",
            "name",
            name="ux_accounts_owner_organization_name",
        ),
        CheckConstraint(
            """
            (
                organization_id IS NULL
                AND owner_user_id IS NOT NULL
            )
            OR
            (
                organization_id IS NOT NULL
                AND owner_user_id IS NULL
            )
            """,
            name="ck_accounts_explicit_owner_scope",
        ),
    )

    id = Column(Integer, primary_key=True, autoincrement=True)

    owner_user_id = Column(
        Integer,
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=True,
        index=True,
    )
    owner_user = relationship(
        "User",
        back_populates="owned_accounts",
        foreign_keys=[owner_user_id],
    )

    organization_id = Column(
        Integer,
        ForeignKey("organizations.id", ondelete="CASCADE"),
        nullable=True,
        index=True,
    )
    organization = relationship("Organization", back_populates="accounts", lazy="selectin")

    assigned_user_id = Column(
        Integer,
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    assigned_user = relationship(
        "User",
        back_populates="assigned_accounts",
        foreign_keys=[assigned_user_id],
    )

    name = Column(String, nullable=False, index=True)

    starting_balance = Column(Numeric(18, 6), nullable=True)
    risk_unit_mode = Column(String(16), nullable=False, default="fixed", server_default="fixed")
    risk_unit_value = Column(Numeric(18, 6), nullable=True)

    created_at = Column(
        DateTime(timezone=True),
        server_default=func.now(),
        nullable=False,
    )

    trades = relationship("Trade", back_populates="account_ref")
