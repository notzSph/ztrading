"""add combined session scope

Revision ID: d9e0f1a2b3c4
Revises: b8c1d2e3f4a5
"""

from alembic import op
import sqlalchemy as sa


revision = "d9e0f1a2b3c4"
down_revision = "b8c1d2e3f4a5"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "user_sessions",
        sa.Column(
            "active_scope",
            sa.String(),
            nullable=False,
            server_default="personal",
        ),
    )


def downgrade() -> None:
    op.drop_column("user_sessions", "active_scope")
