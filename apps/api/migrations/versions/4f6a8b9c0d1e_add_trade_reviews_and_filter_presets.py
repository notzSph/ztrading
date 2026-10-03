"""add trade review metadata and scoped filter presets

Revision ID: 4f6a8b9c0d1e
Revises: 6a1b2c3d4e5f
Create Date: 2026-10-03 13:20:00.000000
"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op


revision: str = "4f6a8b9c0d1e"
down_revision: Union[str, Sequence[str], None] = "6a1b2c3d4e5f"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "trades",
        sa.Column("reviewed", sa.Boolean(), nullable=False, server_default=sa.false()),
    )
    op.add_column("trades", sa.Column("reviewed_at", sa.DateTime(timezone=True), nullable=True))
    op.add_column(
        "trades",
        sa.Column(
            "reviewed_by_user_id",
            sa.Integer(),
            sa.ForeignKey("users.id", ondelete="SET NULL"),
            nullable=True,
        ),
    )
    op.create_index("ix_trades_reviewed_by_user_id", "trades", ["reviewed_by_user_id"])

    op.create_table(
        "trade_filter_presets",
        sa.Column("id", sa.String(length=36), primary_key=True),
        sa.Column(
            "owner_user_id",
            sa.Integer(),
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("scope_key", sa.String(length=64), nullable=False),
        sa.Column(
            "organization_id",
            sa.Integer(),
            sa.ForeignKey("organizations.id", ondelete="CASCADE"),
            nullable=True,
        ),
        sa.Column("name", sa.String(length=80), nullable=False),
        sa.Column("name_key", sa.String(length=80), nullable=False),
        sa.Column("config", sa.JSON(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.UniqueConstraint(
            "owner_user_id",
            "scope_key",
            "name_key",
            name="ux_trade_filter_presets_owner_scope_name",
        ),
    )
    op.create_index("ix_trade_filter_presets_owner_user_id", "trade_filter_presets", ["owner_user_id"])
    op.create_index("ix_trade_filter_presets_scope_key", "trade_filter_presets", ["scope_key"])
    op.create_index("ix_trade_filter_presets_organization_id", "trade_filter_presets", ["organization_id"])


def downgrade() -> None:
    op.drop_index("ix_trade_filter_presets_organization_id", table_name="trade_filter_presets")
    op.drop_index("ix_trade_filter_presets_scope_key", table_name="trade_filter_presets")
    op.drop_index("ix_trade_filter_presets_owner_user_id", table_name="trade_filter_presets")
    op.drop_table("trade_filter_presets")
    op.drop_index("ix_trades_reviewed_by_user_id", table_name="trades")
    op.drop_column("trades", "reviewed_by_user_id")
    op.drop_column("trades", "reviewed_at")
    op.drop_column("trades", "reviewed")
