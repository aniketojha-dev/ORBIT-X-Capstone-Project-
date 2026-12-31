from typing import TYPE_CHECKING

from sqlalchemy import ForeignKey, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base
from app.models.base import TimestampMixin

if TYPE_CHECKING:
    from app.models.Analysis import Analysis
    from app.models.Project import Project


class AreaOfInterest(Base, TimestampMixin):
    __tablename__ = "areas_of_interest"

    id: Mapped[int] = mapped_column(primary_key=True)
    project_id: Mapped[int] = mapped_column(ForeignKey("projects.id", ondelete="CASCADE"), index=True)
    name: Mapped[str] = mapped_column(String(255))
    # GeoJSON geometry stored as text (polygon only for MVP); area in m^2
    geojson: Mapped[str] = mapped_column(Text)
    area_sqkm: Mapped[float] = mapped_column(default=0.0)

    project: Mapped["Project"] = relationship(back_populates="areas")
    analyses: Mapped[list["Analysis"]] = relationship(back_populates="area", cascade="all, delete-orphan")
