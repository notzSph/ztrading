"""add durable trade import preview snapshots and provenance

Revision ID: c7d8e9f0a1b2
Revises: ab12cd34ef56
Create Date: 2026-10-03 12:20:00.000000
"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op


revision: str = "c7d8e9f0a1b2"
down_revision: Union[str, Sequence[str], None] = "ab12cd34ef56"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "trade_import_batches",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("confirmation_token_hash", sa.String(length=64), nullable=False),
        sa.Column("created_by_user_id", sa.Integer(), nullable=False),
        sa.Column("organization_id", sa.Integer(), nullable=True),
        sa.Column("target_account_id", sa.Integer(), nullable=True),
        sa.Column("source_filename", sa.String(length=255), nullable=True),
        sa.Column("source_sha256", sa.String(length=64), nullable=False),
        sa.Column("source_timezone", sa.String(length=255), nullable=False),
        sa.Column("parser_version", sa.String(length=32), nullable=False),
        sa.Column("parsed_rows", sa.JSON(), nullable=False),
        sa.Column("status", sa.String(length=16), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("confirmed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_count", sa.Integer(), nullable=True),
        sa.Column("duplicate_count", sa.Integer(), nullable=True),
        sa.Column("source_duplicate_count", sa.Integer(), nullable=False, server_default="0"),
        sa.ForeignKeyConstraint(["created_by_user_id"], ["users.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["organization_id"], ["organizations.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["target_account_id"], ["accounts.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_trade_import_batches_created_by_user_id", "trade_import_batches", ["created_by_user_id"])
    op.create_index("ix_trade_import_batches_organization_id", "trade_import_batches", ["organization_id"])
    op.create_index("ix_trade_import_batches_target_account_id", "trade_import_batches", ["target_account_id"])
    op.create_index("ix_trade_import_batches_status", "trade_import_batches", ["status"])

    op.create_table(
        "trade_import_items",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("import_id", sa.String(length=36), nullable=False),
        sa.Column("trade_pk", sa.Integer(), nullable=False),
        sa.Column("external_trade_id", sa.String(), nullable=False),
        sa.ForeignKeyConstraint(["import_id"], ["trade_import_batches.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["trade_pk"], ["trades.pk"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_trade_import_items_import_id", "trade_import_items", ["import_id"])
    op.create_index("ix_trade_import_items_trade_pk", "trade_import_items", ["trade_pk"], unique=True)


def downgrade() -> None:
    op.drop_index("ix_trade_import_items_trade_pk", table_name="trade_import_items")
    op.drop_index("ix_trade_import_items_import_id", table_name="trade_import_items")
    op.drop_table("trade_import_items")
    op.drop_index("ix_trade_import_batches_status", table_name="trade_import_batches")
    op.drop_index("ix_trade_import_batches_target_account_id", table_name="trade_import_batches")
    op.drop_index("ix_trade_import_batches_organization_id", table_name="trade_import_batches")
    op.drop_index("ix_trade_import_batches_created_by_user_id", table_name="trade_import_batches")
    op.drop_table("trade_import_batches")
