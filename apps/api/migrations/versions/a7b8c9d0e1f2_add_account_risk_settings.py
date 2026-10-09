"""add account risk settings

Revision ID: b7c8d9e0f1a2
Revises: aa11bb22cc33
Create Date: 2026-10-08
"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op


revision: str = "b7c8d9e0f1a2"
down_revision: Union[str, Sequence[str], None] = "aa11bb22cc33"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("accounts", sa.Column("starting_balance", sa.Numeric(18, 6), nullable=True))
    op.add_column(
        "accounts",
        sa.Column("risk_unit_mode", sa.String(length=16), server_default="fixed", nullable=False),
    )
    op.add_column("accounts", sa.Column("risk_unit_value", sa.Numeric(18, 6), nullable=True))


def downgrade() -> None:
    op.drop_column("accounts", "risk_unit_value")
    op.drop_column("accounts", "risk_unit_mode")
    op.drop_column("accounts", "starting_balance")
