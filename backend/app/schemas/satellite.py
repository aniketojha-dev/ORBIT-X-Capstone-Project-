from datetime import date
from typing import Literal

from pydantic import BaseModel, Field, field_validator, model_validator

Source = Literal["sentinel-2", "landsat"]


class SceneOut(BaseModel):
    scene_id: str
    platform: str
    datetime: str | None = None
    cloud_cover: float | None = None
    bbox: list[float] | None = None
    bands: list[str] = []
    # Grid tile (MGRS tile for Sentinel-2, WRS path/row for Landsat). Scenes on
    # the same tile line up pixel-for-pixel, which makes comparisons cleaner.
    tile: str | None = None
    # band name -> asset href, plus the QA asset (used by the processing pipeline)
    assets: dict[str, str] = {}
    reflectance_scale: float = 1e-4
    reflectance_offset: float = 0.0


class SceneSearchQuery(BaseModel):
    bbox: list[float] = Field(..., min_length=4, max_length=4)
    start_date: date
    end_date: date
    source: Source = "sentinel-2"
    max_cloud_cover: float = Field(default=10.0, ge=0, le=100)
    limit: int = Field(default=10, ge=1, le=50)

    @field_validator("bbox")
    @classmethod
    def _check_bbox(cls, v: list[float]) -> list[float]:
        minx, miny, maxx, maxy = v
        if not (-180 <= minx < maxx <= 180 and -90 <= miny < maxy <= 90):
            raise ValueError("bbox must be [minLon, minLat, maxLon, maxLat] within valid ranges")
        if (maxx - minx) > 5 or (maxy - miny) > 5:
            raise ValueError("bbox is too large (max 5 degrees per side)")
        return v

    @model_validator(mode="after")
    def _check_dates(self) -> "SceneSearchQuery":
        if self.end_date < self.start_date:
            raise ValueError("end_date must be on or after start_date")
        return self
