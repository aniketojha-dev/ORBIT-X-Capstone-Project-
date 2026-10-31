from sqlalchemy import DateTime, Float, ForeignKey, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base
from app.models.base import TimestampMixin


class SatelliteScene(Base, TimestampMixin):
    __tablename__ = "satellite_scenes"

    id: Mapped[int] = mapped_column(primary_key=True)
    scene_id: Mapped[str] = mapped_column(String(255), index=True)
    platform: Mapped[str] = mapped_column(String(64), default="sentinel-2")
    datetime: Mapped[str] = mapped_column(String(64))
    cloud_cover: Mapped[float] = mapped_column(default=100.0)
    geojson: Mapped[str] = mapped_column(Text, default="{}")
    assets: Mapped[str] = mapped_column(Text, default="{}")  # JSON mapping band -> href
