"""add COT trader position groups

Revision ID: 7d18e9f0a1b2
Revises: 5c07a6b8d9e0
Create Date: 2026-08-10 06:30:00.000000
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


revision: str = "7d18e9f0a1b2"
down_revision: Union[str, Sequence[str], None] = "5c07a6b8d9e0"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "cot_reports",
        sa.Column("position_groups", postgresql.JSONB(), nullable=False, server_default=sa.text("'{}'::jsonb")),
    )


def downgrade() -> None:
    op.drop_column("cot_reports", "position_groups")
