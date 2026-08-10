"""add COT reports

Revision ID: 5c07a6b8d9e0
Revises: f3a4b5c6d7e8
Create Date: 2026-08-10 00:00:00.000000
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "5c07a6b8d9e0"
down_revision: Union[str, Sequence[str], None] = "f3a4b5c6d7e8"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "cot_reports",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column("symbol", sa.String(), nullable=False),
        sa.Column("cftc_contract_market_code", sa.String(), nullable=False),
        sa.Column("market_name", sa.String(), nullable=False),
        sa.Column("report_date", sa.Date(), nullable=False),
        sa.Column("open_interest", sa.Integer(), nullable=False),
        sa.Column("commercial_long", sa.Integer(), nullable=False),
        sa.Column("commercial_short", sa.Integer(), nullable=False),
        sa.Column("noncommercial_long", sa.Integer(), nullable=False),
        sa.Column("noncommercial_short", sa.Integer(), nullable=False),
        sa.Column("fetched_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.UniqueConstraint("symbol", "report_date", name="uq_cot_reports_symbol_date"),
    )
    op.create_index("ix_cot_reports_symbol_date", "cot_reports", ["symbol", "report_date"])


def downgrade() -> None:
    op.drop_index("ix_cot_reports_symbol_date", table_name="cot_reports")
    op.drop_table("cot_reports")
