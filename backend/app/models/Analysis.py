from sqlalchemy import DateTime, Float, ForeignKey, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base
from app.models.base import TimestampMixin


class Analysis(Base, TimestampMixin):
    __tablename__ = "analyses"

    id: Mapped[int] = mapped_column(primary_key=True)
    analysis_uid: Mapped[str] = mapped_column(String(64), unique=True, index=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    project_id: Mapped[int] = mapped_column(ForeignKey("projects.id", ondelete="CASCADE"), index=True)
    area_id: Mapped[int] = mapped_column(ForeignKey("areas_of_interest.id", ondelete="CASCADE"), index=True)

    before_date: Mapped[str] = mapped_column(String(32))
    after_date: Mapped[str] = mapped_column(String(32))
    max_cloud_cover: Mapped[float] = mapped_column(default=10.0)
    source: Mapped[str] = mapped_column(String(32), default="sentinel-2")

    # Selected scenes
    before_scene_id: Mapped[str | None] = mapped_column(String(255), nullable=True)
    after_scene_id: Mapped[str | None] = mapped_column(String(255), nullable=True)

    # State machine
    status: Mapped[str] = mapped_column(String(32), default="QUEUED", index=True)
    progress: Mapped[int] = mapped_column(default=0)
    stage: Mapped[str | None] = mapped_column(String(64), nullable=True)
    error_code: Mapped[str | None] = mapped_column(String(64), nullable=True)
    error_message: Mapped[str | None] = mapped_column(Text, nullable=True)

    # Results summary (JSON)
    change_summary: Mapped[str | None] = mapped_column(Text, nullable=True)
    spectral: Mapped[str | None] = mapped_column(Text, nullable=True)
    explanation: Mapped[str | None] = mapped_column(Text, nullable=True)
    report_markdown: Mapped[str | None] = mapped_column(Text, nullable=True)

    started_at: Mapped[str | None] = mapped_column(String(64), nullable=True)
    completed_at: Mapped[str | None] = mapped_column(String(64), nullable=True)
    duration_ms: Mapped[int | None] = mapped_column(nullable=True)
    models: Mapped[str | None] = mapped_column(Text, nullable=True)

    project: Mapped["Project"] = relationship(back_populates="analyses")
    area: Mapped["AreaOfInterest"] = relationship(back_populates="analyses")
    regions: Mapped[list["ChangeRegion"]] = relationship(
        back_populates="analysis", cascade="all, delete-orphan"
    )


class ChangeRegion(Base, TimestampMixin):
    __tablename__ = "change_regions"

    id: Mapped[int] = mapped_column(primary_key=True)
    analysis_id: Mapped[int] = mapped_column(
        ForeignKey("analyses.id", ondelete="CASCADE"), index=True
    )
    region_uid: Mapped[str] = mapped_column(String(64))
    area_m2: Mapped[float] = mapped_column(default=0.0)
    change_score: Mapped[float] = mapped_column(default=0.0)
    classification: Mapped[str | None] = mapped_column(String(64), nullable=True)
    geometry: Mapped[str] = mapped_column(Text)  # GeoJSON
    bbox: Mapped[str] = mapped_column(Text, default="[]")

    analysis: Mapped["Analysis"] = relationship(back_populates="regions")
