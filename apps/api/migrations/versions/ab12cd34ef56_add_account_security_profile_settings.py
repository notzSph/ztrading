"""add secure account profile settings and organization media

Revision ID: ab12cd34ef56
Revises: 8f3c1a2b4d5e
Create Date: 2026-10-02 15:10:00.000000
"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op


revision: str = "ab12cd34ef56"
down_revision: Union[str, Sequence[str], None] = "8f3c1a2b4d5e"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("users", sa.Column("preference_theme", sa.String(length=16), nullable=False, server_default="night"))
    op.add_column("users", sa.Column("public_profile_enabled", sa.Boolean(), nullable=False, server_default=sa.false()))
    op.add_column("users", sa.Column("public_profile_token", sa.String(length=64), nullable=True))
    op.add_column("users", sa.Column("public_profile_show_best_asset", sa.Boolean(), nullable=False, server_default=sa.false()))
    op.create_index("ix_users_public_profile_token", "users", ["public_profile_token"], unique=True)
    op.add_column("organizations", sa.Column("logo_filename", sa.String(), nullable=True))


def downgrade() -> None:
    op.drop_column("organizations", "logo_filename")
    op.drop_index("ix_users_public_profile_token", table_name="users")
    op.drop_column("users", "public_profile_show_best_asset")
    op.drop_column("users", "public_profile_token")
    op.drop_column("users", "public_profile_enabled")
    op.drop_column("users", "preference_theme")
