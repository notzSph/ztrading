"""add typed journal metadata to trades

Revision ID: d8e9f0a1b2c3
Revises: c7d8e9f0a1b2
Create Date: 2026-10-03 12:31:00.000000
"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op


revision: str = "d8e9f0a1b2c3"
down_revision: Union[str, Sequence[str], None] = "c7d8e9f0a1b2"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("trades", sa.Column("journal_note", sa.String(length=4000), nullable=True))
    op.add_column(
        "trades",
        sa.Column(
            "setup_tags",
            sa.JSON(),
            server_default=sa.text("'[]'::json"),
            nullable=False,
        ),
    )
    op.add_column(
        "trades",
        sa.Column(
            "mistake_tags",
            sa.JSON(),
            server_default=sa.text("'[]'::json"),
            nullable=False,
        ),
    )
    op.add_column("trades", sa.Column("plan_adherence", sa.String(length=16), nullable=True))


def downgrade() -> None:
    op.drop_column("trades", "plan_adherence")
    op.drop_column("trades", "mistake_tags")
    op.drop_column("trades", "setup_tags")
    op.drop_column("trades", "journal_note")
