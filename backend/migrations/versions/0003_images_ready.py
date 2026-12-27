"""Track whether an analysis's output images were stored.

Images may live in remote object storage, so the API records success in the
database instead of checking for files on every request.

Revision ID: 0003_images_ready
Revises: 0002_job_queue
"""
import sqlalchemy as sa
from alembic import op

revision = "0003_images_ready"
down_revision = "0002_job_queue"
branch_labels = None
depends_on = None


def upgrade() -> None:
    with op.batch_alter_table("analyses") as batch:
        batch.add_column(sa.Column("images_ready", sa.Boolean(), nullable=False, server_default=sa.false()))
    # Analyses completed before this migration rendered images to local disk.
    op.execute("UPDATE analyses SET images_ready = (status = 'COMPLETED')")


def downgrade() -> None:
    with op.batch_alter_table("analyses") as batch:
        batch.drop_column("images_ready")
