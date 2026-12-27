"""Baseline schema (matches the original create_all tables).

Revision ID: 0001_initial
Revises:
"""
import sqlalchemy as sa
from alembic import op

revision = "0001_initial"
down_revision = None
branch_labels = None
depends_on = None


def _timestamps():
    return [
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=True),
    ]


def upgrade() -> None:
    op.create_table(
        "users",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("email", sa.String(255), nullable=False),
        sa.Column("name", sa.String(255), nullable=False),
        sa.Column("password_hash", sa.String(255), nullable=False),
        *_timestamps(),
    )
    op.create_index("ix_users_email", "users", ["email"], unique=True)

    op.create_table(
        "projects",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("user_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("name", sa.String(255), nullable=False),
        *_timestamps(),
    )
    op.create_index("ix_projects_user_id", "projects", ["user_id"])

    op.create_table(
        "areas_of_interest",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("project_id", sa.Integer(), sa.ForeignKey("projects.id", ondelete="CASCADE"), nullable=False),
        sa.Column("name", sa.String(255), nullable=False),
        sa.Column("geojson", sa.Text(), nullable=False),
        sa.Column("area_sqkm", sa.Float(), nullable=False),
        *_timestamps(),
    )
    op.create_index("ix_areas_of_interest_project_id", "areas_of_interest", ["project_id"])

    op.create_table(
        "satellite_scenes",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("scene_id", sa.String(255), nullable=False),
        sa.Column("platform", sa.String(64), nullable=False),
        sa.Column("datetime", sa.String(64), nullable=False),
        sa.Column("cloud_cover", sa.Float(), nullable=False),
        sa.Column("geojson", sa.Text(), nullable=False),
        sa.Column("assets", sa.Text(), nullable=False),
        *_timestamps(),
    )
    op.create_index("ix_satellite_scenes_scene_id", "satellite_scenes", ["scene_id"])

    op.create_table(
        "analyses",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("analysis_uid", sa.String(64), nullable=False),
        sa.Column("user_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("project_id", sa.Integer(), sa.ForeignKey("projects.id", ondelete="CASCADE"), nullable=False),
        sa.Column("area_id", sa.Integer(), sa.ForeignKey("areas_of_interest.id", ondelete="CASCADE"), nullable=False),
        sa.Column("before_date", sa.String(32), nullable=False),
        sa.Column("after_date", sa.String(32), nullable=False),
        sa.Column("max_cloud_cover", sa.Float(), nullable=False),
        sa.Column("source", sa.String(32), nullable=False),
        sa.Column("before_scene_id", sa.String(255), nullable=True),
        sa.Column("after_scene_id", sa.String(255), nullable=True),
        sa.Column("status", sa.String(32), nullable=False),
        sa.Column("progress", sa.Integer(), nullable=False),
        sa.Column("stage", sa.String(64), nullable=True),
        sa.Column("error_code", sa.String(64), nullable=True),
        sa.Column("error_message", sa.Text(), nullable=True),
        sa.Column("change_summary", sa.Text(), nullable=True),
        sa.Column("spectral", sa.Text(), nullable=True),
        sa.Column("explanation", sa.Text(), nullable=True),
        sa.Column("report_markdown", sa.Text(), nullable=True),
        sa.Column("started_at", sa.String(64), nullable=True),
        sa.Column("completed_at", sa.String(64), nullable=True),
        sa.Column("duration_ms", sa.Integer(), nullable=True),
        sa.Column("models", sa.Text(), nullable=True),
        *_timestamps(),
    )
    op.create_index("ix_analyses_analysis_uid", "analyses", ["analysis_uid"], unique=True)
    op.create_index("ix_analyses_user_id", "analyses", ["user_id"])
    op.create_index("ix_analyses_project_id", "analyses", ["project_id"])
    op.create_index("ix_analyses_area_id", "analyses", ["area_id"])
    op.create_index("ix_analyses_status", "analyses", ["status"])

    op.create_table(
        "change_regions",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("analysis_id", sa.Integer(), sa.ForeignKey("analyses.id", ondelete="CASCADE"), nullable=False),
        sa.Column("region_uid", sa.String(64), nullable=False),
        sa.Column("area_m2", sa.Float(), nullable=False),
        sa.Column("change_score", sa.Float(), nullable=False),
        sa.Column("classification", sa.String(64), nullable=True),
        sa.Column("geometry", sa.Text(), nullable=False),
        sa.Column("bbox", sa.Text(), nullable=False),
        *_timestamps(),
    )
    op.create_index("ix_change_regions_analysis_id", "change_regions", ["analysis_id"])


def downgrade() -> None:
    for table in ("change_regions", "analyses", "satellite_scenes", "areas_of_interest", "projects", "users"):
        op.drop_table(table)
