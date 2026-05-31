"""add organizations and accounts

Revision ID: 9e4d5f6a7b8c
Revises: c6f9d7d3a4b2
Create Date: 2026-04-05 00:00:01.000000

"""
from __future__ import annotations

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = "9e4d5f6a7b8c"
down_revision: Union[str, Sequence[str], None] = "c6f9d7d3a4b2"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "organizations",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("name", sa.String(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(op.f("ix_organizations_name"), "organizations", ["name"], unique=False)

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

    op.create_table(
        "accounts",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("user_id", sa.Integer(), nullable=False),
        sa.Column("name", sa.String(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("user_id", "name", name="ux_accounts_user_name"),
    )
    op.create_index(op.f("ix_accounts_name"), "accounts", ["name"], unique=False)
    op.create_index(op.f("ix_accounts_user_id"), "accounts", ["user_id"], unique=False)

    op.add_column("trades", sa.Column("account_id", sa.Integer(), nullable=True))
    op.create_index(op.f("ix_trades_account_id"), "trades", ["account_id"], unique=False)
    op.create_foreign_key(
        "fk_trades_account_id_accounts",
        "trades",
        "accounts",
        ["account_id"],
        ["id"],
        ondelete="SET NULL",
    )

    connection = op.get_bind()
    trades = sa.table(
        "trades",
        sa.column("pk", sa.Integer()),
        sa.column("user_id", sa.Integer()),
        sa.column("account", sa.String()),
        sa.column("account_id", sa.Integer()),
    )
    accounts = sa.table(
        "accounts",
        sa.column("id", sa.Integer()),
        sa.column("user_id", sa.Integer()),
        sa.column("name", sa.String()),
    )

    distinct_accounts = connection.execute(
        sa.select(trades.c.user_id, trades.c.account)
        .where(
            trades.c.user_id.is_not(None),
            trades.c.account.is_not(None),
            trades.c.account != "",
        )
        .distinct()
        .order_by(trades.c.user_id, trades.c.account)
    ).all()

    account_ids: dict[tuple[int, str], int] = {}
    for user_id, account_name in distinct_accounts:
        account_id = connection.execute(
            sa.insert(accounts)
            .values(user_id=user_id, name=account_name)
            .returning(accounts.c.id)
        ).scalar_one()
        account_ids[(user_id, account_name)] = account_id

    trade_rows = connection.execute(
        sa.select(trades.c.pk, trades.c.user_id, trades.c.account)
        .where(
            trades.c.user_id.is_not(None),
            trades.c.account.is_not(None),
            trades.c.account != "",
        )
        .order_by(trades.c.pk)
    ).all()

    for trade_pk, user_id, account_name in trade_rows:
        account_id = account_ids.get((user_id, account_name))
        if account_id is None:
            continue

        connection.execute(
            sa.update(trades)
            .where(trades.c.pk == trade_pk)
            .values(account_id=account_id)
        )


def downgrade() -> None:
    op.drop_constraint("fk_trades_account_id_accounts", "trades", type_="foreignkey")
    op.drop_index(op.f("ix_trades_account_id"), table_name="trades")
    op.drop_column("trades", "account_id")

    op.drop_index(op.f("ix_accounts_user_id"), table_name="accounts")
    op.drop_index(op.f("ix_accounts_name"), table_name="accounts")
    op.drop_table("accounts")

    op.drop_constraint("fk_users_organization_id_organizations", "users", type_="foreignkey")
    op.drop_index(op.f("ix_users_organization_id"), table_name="users")
    op.drop_column("users", "organization_id")

    op.drop_index(op.f("ix_organizations_name"), table_name="organizations")
    op.drop_table("organizations")
