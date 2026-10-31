from typing import Any

from pydantic import BaseModel, Field


class SceneOut(BaseModel):
    scene_id: str
    platform: str
    datetime: str | None = None
    cloud_cover: float | None = None
    bbox: list[float] | None = None
    bands: list[str] = []
    # optional band->asset href map (used by the processing pipeline)
    assets: dict[str, str] = {}


class SceneSearchQuery(BaseModel):
    bbox: list[float] = Field(..., min_length=4, max_length=4)
    start_date: str
    end_date: str
    source: str = "sentinel-2"
    max_cloud_cover: float = Field(default=10.0, ge=0, le=100)
    limit: int = Field(default=10, ge=1, le=50)


class SceneSelection(BaseModel):
    # recommended best scenes
    before: SceneOut | None = None
    after: SceneOut | None = None


class ScenePick(BaseModel):
    before_scene_id: str
    after_scene_id: str


class SatelliteSearchQuery(BaseModel):
    source: str = "sentinel-2"
    before_date: str
    after_date: str
    max_cloud_cover: float = Field(default=10.0, ge=0, le=100)
