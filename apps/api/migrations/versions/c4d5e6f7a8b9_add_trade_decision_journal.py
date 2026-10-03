"""add persisted trade decision journal

Revision ID: c4d5e6f7a8b9
Revises: 4f6a8b9c0d1e
Create Date: 2026-10-03 15:00:00.000000
"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op


revision: str = "c4d5e6f7a8b9"
down_revision: Union[str, Sequence[str], None] = "4f6a8b9c0d1e"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "trade_journal_comments",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("trade_pk", sa.Integer(), nullable=False),
        sa.Column("author_user_id", sa.Integer(), nullable=False),
        sa.Column("body", sa.Text(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.ForeignKeyConstraint(["author_user_id"], ["users.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["trade_pk"], ["trades.pk"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_trade_journal_comments_trade_pk", "trade_journal_comments", ["trade_pk"])
    op.create_index("ix_trade_journal_comments_author_user_id", "trade_journal_comments", ["author_user_id"])

    op.create_table(
        "trade_journal_attachments",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("trade_pk", sa.Integer(), nullable=False),
        sa.Column("uploaded_by_user_id", sa.Integer(), nullable=False),
        sa.Column("storage_filename", sa.String(length=36), nullable=False),
        sa.Column("original_filename", sa.String(length=120), nullable=False),
        sa.Column("content_type", sa.String(length=32), nullable=False),
        sa.Column("byte_size", sa.Integer(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.ForeignKeyConstraint(["trade_pk"], ["trades.pk"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["uploaded_by_user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("storage_filename"),
    )
    op.create_index("ix_trade_journal_attachments_trade_pk", "trade_journal_attachments", ["trade_pk"])
    op.create_index("ix_trade_journal_attachments_uploaded_by_user_id", "trade_journal_attachments", ["uploaded_by_user_id"])


def downgrade() -> None:
    op.drop_index("ix_trade_journal_attachments_uploaded_by_user_id", table_name="trade_journal_attachments")
    op.drop_index("ix_trade_journal_attachments_trade_pk", table_name="trade_journal_attachments")
    op.drop_table("trade_journal_attachments")
    op.drop_index("ix_trade_journal_comments_author_user_id", table_name="trade_journal_comments")
    op.drop_index("ix_trade_journal_comments_trade_pk", table_name="trade_journal_comments")
    op.drop_table("trade_journal_comments")
