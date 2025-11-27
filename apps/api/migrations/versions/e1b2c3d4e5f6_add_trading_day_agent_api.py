"""add trading days and scoped agent API tokens

Revision ID: e1b2c3d4e5f6
Revises: d9e0f1a2b3c4
Create Date: 2026-07-27
"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op


revision: str = "e1b2c3d4e5f6"
down_revision: Union[str, Sequence[str], None] = "d9e0f1a2b3c4"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "trading_days",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column("owner_user_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("trade_date", sa.Date(), nullable=False),
        sa.Column("status", sa.String(), nullable=False, server_default="planned"),
        sa.Column("max_daily_loss", sa.Numeric(18, 2), nullable=True),
        sa.Column("execution_cap", sa.Integer(), nullable=False, server_default="15"),
        sa.Column("plan", sa.JSON(), nullable=False, server_default=sa.text("'{}'")),
        sa.Column("review", sa.JSON(), nullable=False, server_default=sa.text("'{}'")),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.UniqueConstraint("owner_user_id", "trade_date", name="ux_trading_days_owner_date"),
    )
    op.create_index("ix_trading_days_owner_user_id", "trading_days", ["owner_user_id"])
    op.create_index("ix_trading_days_trade_date", "trading_days", ["trade_date"])
    op.create_table(
        "agent_api_tokens",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column("owner_user_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("name", sa.String(), nullable=False),
        sa.Column("token_hash", sa.String(), nullable=False, unique=True),
        sa.Column("scopes", sa.String(), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("revoked", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("last_used_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.create_index("ix_agent_api_tokens_owner_user_id", "agent_api_tokens", ["owner_user_id"])
    op.create_index("ix_agent_api_tokens_token_hash", "agent_api_tokens", ["token_hash"], unique=True)


def downgrade() -> None:
    op.drop_index("ix_agent_api_tokens_token_hash", table_name="agent_api_tokens")
    op.drop_index("ix_agent_api_tokens_owner_user_id", table_name="agent_api_tokens")
    op.drop_table("agent_api_tokens")
    op.drop_index("ix_trading_days_trade_date", table_name="trading_days")
    op.drop_index("ix_trading_days_owner_user_id", table_name="trading_days")
    op.drop_table("trading_days")
