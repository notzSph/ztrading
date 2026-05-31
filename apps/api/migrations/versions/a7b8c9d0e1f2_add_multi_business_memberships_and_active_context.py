"""add multi-business memberships and active context

Revision ID: a7b8c9d0e1f2
Revises: f2a1c3d4e5f6
Create Date: 2026-04-07 00:00:00.000000

"""
from __future__ import annotations

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = "a7b8c9d0e1f2"
down_revision: Union[str, Sequence[str], None] = "f2a1c3d4e5f6"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "organization_memberships",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("user_id", sa.Integer(), nullable=False),
        sa.Column("organization_id", sa.Integer(), nullable=False),
        sa.Column(
            "is_admin",
            sa.Boolean(),
            nullable=False,
            server_default=sa.false(),
        ),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(["organization_id"], ["organizations.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint(
            "user_id",
            "organization_id",
            name="ux_organization_memberships_user_organization",
        ),
    )
    op.create_index(
        op.f("ix_organization_memberships_user_id"),
        "organization_memberships",
        ["user_id"],
        unique=False,
    )
    op.create_index(
        op.f("ix_organization_memberships_organization_id"),
        "organization_memberships",
        ["organization_id"],
        unique=False,
    )

    op.add_column("accounts", sa.Column("organization_id", sa.Integer(), nullable=True))
    op.create_index(
        op.f("ix_accounts_organization_id"),
        "accounts",
        ["organization_id"],
        unique=False,
    )
    op.create_foreign_key(
        "fk_accounts_organization_id_organizations",
        "accounts",
        "organizations",
        ["organization_id"],
        ["id"],
        ondelete="SET NULL",
    )

    op.add_column(
        "user_sessions",
        sa.Column("active_organization_id", sa.Integer(), nullable=True),
    )
    op.create_index(
        op.f("ix_user_sessions_active_organization_id"),
        "user_sessions",
        ["active_organization_id"],
        unique=False,
    )
    op.create_foreign_key(
        "fk_user_sessions_active_organization_id_organizations",
        "user_sessions",
        "organizations",
        ["active_organization_id"],
        ["id"],
        ondelete="SET NULL",
    )

    op.execute(
        sa.text(
            """
            INSERT INTO organization_memberships (user_id, organization_id, is_admin)
            SELECT id, organization_id, COALESCE(is_organization_admin, FALSE)
            FROM users
            WHERE organization_id IS NOT NULL
            """
        )
    )
    op.execute(
        sa.text(
            """
            UPDATE accounts
            SET organization_id = (
                SELECT users.organization_id
                FROM users
                WHERE users.id = accounts.user_id
            )
            WHERE EXISTS (
                SELECT 1
                FROM users
                WHERE users.id = accounts.user_id
                  AND users.organization_id IS NOT NULL
            )
            """
        )
    )

    op.drop_constraint("ux_accounts_user_name", "accounts", type_="unique")
    op.create_unique_constraint(
        "ux_accounts_user_organization_name",
        "accounts",
        ["user_id", "organization_id", "name"],
    )

    op.drop_constraint("fk_users_organization_id_organizations", "users", type_="foreignkey")
    op.drop_index(op.f("ix_users_organization_id"), table_name="users")
    op.drop_column("users", "organization_id")
    op.drop_column("users", "is_organization_admin")


def downgrade() -> None:
    op.add_column(
        "users",
        sa.Column(
            "is_organization_admin",
            sa.Boolean(),
            nullable=False,
            server_default=sa.false(),
        ),
    )
    op.add_column("users", sa.Column("organization_id", sa.Integer(), nullable=True))
    op.create_index(op.f("ix_users_organization_id"), "users", ["organization_id"], unique=False)
    op.create_foreign_key(
        "fk_users_organization_id_organizations",
        "users",
        "organizations",
        ["organization_id"],
        ["id"],
        ondelete="SET NULL",
    )

    op.execute(
        sa.text(
            """
            UPDATE users
            SET organization_id = (
                SELECT om.organization_id
                FROM organization_memberships AS om
                WHERE om.user_id = users.id
                ORDER BY om.id ASC
                LIMIT 1
            ),
            is_organization_admin = COALESCE((
                SELECT om.is_admin
                FROM organization_memberships AS om
                WHERE om.user_id = users.id
                ORDER BY om.id ASC
                LIMIT 1
            ), FALSE)
            """
        )
    )

    op.drop_constraint(
        "ux_accounts_user_organization_name",
        "accounts",
        type_="unique",
    )
    op.create_unique_constraint(
        "ux_accounts_user_name",
        "accounts",
        ["user_id", "name"],
    )

    op.drop_constraint(
        "fk_user_sessions_active_organization_id_organizations",
        "user_sessions",
        type_="foreignkey",
    )
    op.drop_index(
        op.f("ix_user_sessions_active_organization_id"),
        table_name="user_sessions",
    )
    op.drop_column("user_sessions", "active_organization_id")

    op.drop_constraint(
        "fk_accounts_organization_id_organizations",
        "accounts",
        type_="foreignkey",
    )
    op.drop_index(op.f("ix_accounts_organization_id"), table_name="accounts")
    op.drop_column("accounts", "organization_id")

    op.drop_index(
        op.f("ix_organization_memberships_organization_id"),
        table_name="organization_memberships",
    )
    op.drop_index(
        op.f("ix_organization_memberships_user_id"),
        table_name="organization_memberships",
    )
    op.drop_table("organization_memberships")
