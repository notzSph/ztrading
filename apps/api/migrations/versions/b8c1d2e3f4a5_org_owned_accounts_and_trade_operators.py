"""org owned accounts and trade operators

Revision ID: b8c1d2e3f4a5
Revises: a7b8c9d0e1f2
Create Date: 2026-04-17 00:00:00.000000

"""
from __future__ import annotations

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = "b8c1d2e3f4a5"
down_revision: Union[str, Sequence[str], None] = "a7b8c9d0e1f2"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("accounts", sa.Column("owner_user_id", sa.Integer(), nullable=True))
    op.add_column("accounts", sa.Column("assigned_user_id", sa.Integer(), nullable=True))

    op.execute(
        sa.text(
            """
            UPDATE accounts
            SET owner_user_id = user_id
            WHERE organization_id IS NULL
            """
        )
    )
    op.execute(
        sa.text(
            """
            UPDATE accounts
            SET assigned_user_id = user_id,
                owner_user_id = NULL
            WHERE organization_id IS NOT NULL
            """
        )
    )

    op.drop_constraint("ux_accounts_user_organization_name", "accounts", type_="unique")
    op.drop_constraint("accounts_user_id_fkey", "accounts", type_="foreignkey")
    op.drop_constraint(
        "fk_accounts_organization_id_organizations",
        "accounts",
        type_="foreignkey",
    )
    op.drop_index(op.f("ix_accounts_user_id"), table_name="accounts")
    op.drop_column("accounts", "user_id")

    op.create_index(
        op.f("ix_accounts_owner_user_id"),
        "accounts",
        ["owner_user_id"],
        unique=False,
    )
    op.create_index(
        op.f("ix_accounts_assigned_user_id"),
        "accounts",
        ["assigned_user_id"],
        unique=False,
    )
    op.create_foreign_key(
        "fk_accounts_owner_user_id_users",
        "accounts",
        "users",
        ["owner_user_id"],
        ["id"],
        ondelete="CASCADE",
    )
    op.create_foreign_key(
        "fk_accounts_assigned_user_id_users",
        "accounts",
        "users",
        ["assigned_user_id"],
        ["id"],
        ondelete="SET NULL",
    )
    op.create_foreign_key(
        "fk_accounts_organization_id_organizations",
        "accounts",
        "organizations",
        ["organization_id"],
        ["id"],
        ondelete="CASCADE",
    )

    op.create_index(
        "ux_accounts_personal_owner_name",
        "accounts",
        ["owner_user_id", "name"],
        unique=True,
        postgresql_where=sa.text("organization_id IS NULL"),
    )
    op.create_index(
        "ux_accounts_org_name",
        "accounts",
        ["organization_id", "name"],
        unique=True,
        postgresql_where=sa.text("organization_id IS NOT NULL"),
    )

    op.create_check_constraint(
        "ck_accounts_explicit_owner_scope",
        "accounts",
        """
        (
            organization_id IS NULL
            AND owner_user_id IS NOT NULL
        )
        OR
        (
            organization_id IS NOT NULL
            AND owner_user_id IS NULL
        )
        """,
    )

    op.add_column("trades", sa.Column("operator_user_id", sa.Integer(), nullable=True))

    op.execute(
        sa.text(
            """
            UPDATE trades
            SET operator_user_id = user_id
            """
        )
    )

    op.drop_constraint("trades_user_id_fkey", "trades", type_="foreignkey")

    op.alter_column("trades", "user_id", existing_type=sa.Integer(), nullable=True)

    op.execute(
        sa.text(
            """
            UPDATE trades
            SET user_id = NULL
            WHERE account_id IN (
                SELECT id
                FROM accounts
                WHERE organization_id IS NOT NULL
            )
            """
        )
    )

    op.create_index(
        op.f("ix_trades_operator_user_id"),
        "trades",
        ["operator_user_id"],
        unique=False,
    )

    op.create_foreign_key(
        "trades_user_id_fkey",
        "trades",
        "users",
        ["user_id"],
        ["id"],
        ondelete="SET NULL",
    )

    op.create_foreign_key(
        "fk_trades_operator_user_id_users",
        "trades",
        "users",
        ["operator_user_id"],
        ["id"],
        ondelete="SET NULL",
    )

    op.drop_index(op.f("ix_trades_id"), table_name="trades")
    op.create_index(op.f("ix_trades_id"), "trades", ["id"], unique=False)

    op.create_unique_constraint(
        "ux_trades_account_external_id",
        "trades",
        ["account_id", "id"],
    )


def downgrade() -> None:
    op.execute(
        sa.text(
            """
            UPDATE trades
            SET user_id = operator_user_id
            WHERE user_id IS NULL
              AND operator_user_id IS NOT NULL
            """
        )
    )

    op.drop_constraint("ux_trades_account_external_id", "trades", type_="unique")
    op.drop_index(op.f("ix_trades_id"), table_name="trades")
    op.create_index(op.f("ix_trades_id"), "trades", ["id"], unique=True)

    op.drop_constraint("fk_trades_operator_user_id_users", "trades", type_="foreignkey")
    op.drop_constraint("trades_user_id_fkey", "trades", type_="foreignkey")

    op.alter_column("trades", "user_id", existing_type=sa.Integer(), nullable=False)

    op.create_foreign_key(
        "trades_user_id_fkey",
        "trades",
        "users",
        ["user_id"],
        ["id"],
        ondelete="CASCADE",
    )

    op.drop_index(op.f("ix_trades_operator_user_id"), table_name="trades")
    op.drop_column("trades", "operator_user_id")

    op.add_column("accounts", sa.Column("user_id", sa.Integer(), nullable=True))
    op.execute(
        sa.text(
            """
            UPDATE accounts
            SET user_id = COALESCE(owner_user_id, assigned_user_id)
            """
        )
    )
    op.alter_column("accounts", "user_id", existing_type=sa.Integer(), nullable=False)

    op.drop_constraint("ck_accounts_explicit_owner_scope", "accounts", type_="check")
    op.drop_constraint("fk_accounts_organization_id_organizations", "accounts", type_="foreignkey")
    op.drop_constraint("fk_accounts_assigned_user_id_users", "accounts", type_="foreignkey")
    op.drop_constraint("fk_accounts_owner_user_id_users", "accounts", type_="foreignkey")
    op.drop_index("ux_accounts_org_name", table_name="accounts")
    op.drop_index("ux_accounts_personal_owner_name", table_name="accounts")
    op.drop_index(op.f("ix_accounts_assigned_user_id"), table_name="accounts")
    op.drop_index(op.f("ix_accounts_owner_user_id"), table_name="accounts")

    op.create_index(op.f("ix_accounts_user_id"), "accounts", ["user_id"], unique=False)
    op.create_foreign_key(
        "accounts_user_id_fkey",
        "accounts",
        "users",
        ["user_id"],
        ["id"],
        ondelete="CASCADE",
    )
    op.create_foreign_key(
        "fk_accounts_organization_id_organizations",
        "accounts",
        "organizations",
        ["organization_id"],
        ["id"],
        ondelete="SET NULL",
    )
    op.create_unique_constraint(
        "ux_accounts_user_organization_name",
        "accounts",
        ["user_id", "organization_id", "name"],
    )
    op.drop_column("accounts", "assigned_user_id")
    op.drop_column("accounts", "owner_user_id")