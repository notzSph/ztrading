"""add durable owner-scoped model jobs

Revision ID: aa11bb22cc33
Revises: c4d5e6f7a8b9
Create Date: 2026-10-03
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "aa11bb22cc33"
down_revision: Union[str, Sequence[str], None] = "c4d5e6f7a8b9"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "model_job_admission_lock",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("touched_at", sa.DateTime(timezone=True), nullable=False),
        sa.PrimaryKeyConstraint("id"),
    )
    op.execute(sa.text("INSERT INTO model_job_admission_lock (id, touched_at) VALUES (1, CURRENT_TIMESTAMP)"))
    op.create_table(
        "model_jobs",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("owner_id", sa.Integer(), nullable=False),
        sa.Column("model", sa.String(length=32), nullable=False),
        sa.Column("status", sa.String(length=32), nullable=False),
        sa.Column("schema_version", sa.Integer(), nullable=False),
        sa.Column("cache_key", sa.String(length=64), nullable=False),
        sa.Column("cache_manifest", sa.JSON(), nullable=False),
        sa.Column("config", sa.JSON(), nullable=False),
        sa.Column("input_payload", sa.JSON(), nullable=False),
        sa.Column("timeframe", sa.String(length=8), nullable=False),
        sa.Column("market_calendar", sa.String(length=32), nullable=False),
        sa.Column("as_of", sa.DateTime(timezone=True), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("started_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("finished_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("lease_owner", sa.String(length=64), nullable=True),
        sa.Column("lease_expires_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("attempt_count", sa.Integer(), nullable=False),
        sa.Column("cancel_requested", sa.Boolean(), nullable=False),
        sa.Column("result", sa.JSON(), nullable=True),
        sa.Column("error", sa.Text(), nullable=True),
        sa.ForeignKeyConstraint(["owner_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_model_jobs_owner_created", "model_jobs", ["owner_id", "created_at"])
    op.create_index("ix_model_jobs_status_lease", "model_jobs", ["status", "lease_expires_at"])
    op.create_index("ix_model_jobs_owner_cache", "model_jobs", ["owner_id", "cache_key"])
    op.create_index("ix_model_jobs_expires", "model_jobs", ["expires_at"])
    op.create_index(
        "uq_model_jobs_active_owner_cache",
        "model_jobs",
        ["owner_id", "cache_key"],
        unique=True,
        postgresql_where=sa.text("status IN ('queued', 'running')"),
        sqlite_where=sa.text("status IN ('queued', 'running')"),
    )


def downgrade() -> None:
    op.drop_index("uq_model_jobs_active_owner_cache", table_name="model_jobs")
    op.drop_index("ix_model_jobs_expires", table_name="model_jobs")
    op.drop_index("ix_model_jobs_owner_cache", table_name="model_jobs")
    op.drop_index("ix_model_jobs_status_lease", table_name="model_jobs")
    op.drop_index("ix_model_jobs_owner_created", table_name="model_jobs")
    op.drop_table("model_jobs")
    op.drop_table("model_job_admission_lock")
