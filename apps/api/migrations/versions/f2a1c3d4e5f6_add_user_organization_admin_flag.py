"""add user organization admin flag

Revision ID: f2a1c3d4e5f6
Revises: 9e4d5f6a7b8c
Create Date: 2026-04-05 00:00:02.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = "f2a1c3d4e5f6"
down_revision: Union[str, Sequence[str], None] = "9e4d5f6a7b8c"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        "users",
        sa.Column(
            "is_organization_admin",
            sa.Boolean(),
            nullable=False,
            server_default=sa.false(),
        ),
    )
    op.execute(
        sa.text(
            "UPDATE users "
            "SET is_organization_admin = TRUE "
            "WHERE organization_id IS NOT NULL"
        )
    )


def downgrade() -> None:
    op.drop_column("users", "is_organization_admin")
