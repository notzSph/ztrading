"""add order flow fields to OHLC datafeed

Revision ID: f3a4b5c6d7e8
Revises: e1b2c3d4e5f6
Create Date: 2026-07-27
"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op


revision: str = "f3a4b5c6d7e8"
down_revision: Union[str, Sequence[str], None] = "e1b2c3d4e5f6"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("ohlc", sa.Column("volume", sa.Float(), nullable=True))
    op.add_column("ohlc", sa.Column("vol_delta_open", sa.Float(), nullable=True))
    op.add_column("ohlc", sa.Column("vol_delta_high", sa.Float(), nullable=True))
    op.add_column("ohlc", sa.Column("vol_delta_low", sa.Float(), nullable=True))
    op.add_column("ohlc", sa.Column("vol_delta_close", sa.Float(), nullable=True))
    op.add_column("ohlc", sa.Column("open_interest", sa.Float(), nullable=True))


def downgrade() -> None:
    op.drop_column("ohlc", "open_interest")
    op.drop_column("ohlc", "vol_delta_close")
    op.drop_column("ohlc", "vol_delta_low")
    op.drop_column("ohlc", "vol_delta_high")
    op.drop_column("ohlc", "vol_delta_open")
    op.drop_column("ohlc", "volume")
