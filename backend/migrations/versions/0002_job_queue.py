"""Durable job queue columns and selected-scene dates.

Revision ID: 0002_job_queue
Revises: 0001_initial
"""
import sqlalchemy as sa
from alembic import op

revision = "0002_job_queue"
down_revision = "0001_initial"
branch_labels = None
depends_on = None


def upgrade() -> None:
    with op.batch_alter_table("analyses") as batch:
        batch.add_column(sa.Column("before_scene_date", sa.String(64), nullable=True))
        batch.add_column(sa.Column("after_scene_date", sa.String(64), nullable=True))
        batch.add_column(sa.Column("attempts", sa.Integer(), nullable=False, server_default="0"))
        batch.add_column(sa.Column("worker_id", sa.String(128), nullable=True))
        batch.add_column(sa.Column("claimed_at", sa.DateTime(timezone=True), nullable=True))
        batch.add_column(sa.Column("heartbeat_at", sa.DateTime(timezone=True), nullable=True))
        batch.create_index("ix_analyses_heartbeat_at", ["heartbeat_at"])
    op.create_index("ix_analyses_status_created", "analyses", ["status", "created_at"])


def downgrade() -> None:
    op.drop_index("ix_analyses_status_created", table_name="analyses")
    with op.batch_alter_table("analyses") as batch:
        batch.drop_index("ix_analyses_heartbeat_at")
        for col in ("heartbeat_at", "claimed_at", "worker_id", "attempts", "after_scene_date", "before_scene_date"):
            batch.drop_column(col)
