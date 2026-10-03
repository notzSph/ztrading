"""hash password reset tokens

Revision ID: 6a1b2c3d4e5f
Revises: d8e9f0a1b2c3
Create Date: 2026-10-03 12:50:00.000000
"""

from alembic import op
import sqlalchemy as sa


revision = "6a1b2c3d4e5f"
down_revision = "d8e9f0a1b2c3"
branch_labels = None
depends_on = None


def upgrade() -> None:
    # Existing values are plaintext bearer secrets and cannot be converted
    # safely. Invalidate them before changing the column contract.
    op.execute(sa.text("UPDATE users SET reset_token = NULL, reset_token_expires_at = NULL"))
    op.drop_index("ix_users_reset_token", table_name="users")
    op.alter_column(
        "users",
        "reset_token",
        new_column_name="reset_token_hash",
        existing_type=sa.String(),
        type_=sa.String(length=64),
        existing_nullable=True,
    )
    op.create_index(
        "ix_users_reset_token_hash",
        "users",
        ["reset_token_hash"],
        unique=True,
    )


def downgrade() -> None:
    # A hash must never become a usable bearer token under the old schema.
    op.execute(sa.text("UPDATE users SET reset_token_hash = NULL, reset_token_expires_at = NULL"))
    op.drop_index("ix_users_reset_token_hash", table_name="users")
    op.alter_column(
        "users",
        "reset_token_hash",
        new_column_name="reset_token",
        existing_type=sa.String(length=64),
        type_=sa.String(),
        existing_nullable=True,
    )
    op.create_index("ix_users_reset_token", "users", ["reset_token"], unique=False)
