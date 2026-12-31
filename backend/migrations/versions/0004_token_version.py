"""Add users.token_version so sessions can be revoked.

Revision ID: 0004_token_version
Revises: 0003_images_ready
"""
import sqlalchemy as sa
from alembic import op

revision = "0004_token_version"
down_revision = "0003_images_ready"
branch_labels = None
depends_on = None


def upgrade() -> None:
    with op.batch_alter_table("users") as batch:
        batch.add_column(sa.Column("token_version", sa.Integer(), nullable=False, server_default="0"))


def downgrade() -> None:
    with op.batch_alter_table("users") as batch:
        batch.drop_column("token_version")
