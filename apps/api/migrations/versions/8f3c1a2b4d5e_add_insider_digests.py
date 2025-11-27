"""add zInsider digests

Revision ID: 8f3c1a2b4d5e
Revises: 7d18e9f0a1b2
Create Date: 2026-08-10 15:35:00.000000
"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op


revision: str = "8f3c1a2b4d5e"
down_revision: Union[str, Sequence[str], None] = "7d18e9f0a1b2"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "insider_digests",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column("owner_user_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("period", sa.String(length=8), nullable=False),
        sa.Column("run_key", sa.String(length=64), nullable=False),
        sa.Column("generated_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("digest_text", sa.String(), nullable=False),
        sa.Column("signals", sa.JSON(), nullable=False, server_default=sa.text("'[]'")),
        sa.Column("failures", sa.JSON(), nullable=False, server_default=sa.text("'[]'")),
        sa.Column("bars_count", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("signals_count", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.text("now()")),
        sa.UniqueConstraint("owner_user_id", "period", "run_key", name="uq_insider_digests_owner_period_run"),
    )
    op.create_index("ix_insider_digests_owner_generated", "insider_digests", ["owner_user_id", "generated_at"])


def downgrade() -> None:
    op.drop_index("ix_insider_digests_owner_generated", table_name="insider_digests")
    op.drop_table("insider_digests")
