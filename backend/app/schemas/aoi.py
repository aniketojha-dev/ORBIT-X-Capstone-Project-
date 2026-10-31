from typing import Any

from pydantic import BaseModel, Field


class AOICreate(BaseModel):
    name: str = Field(min_length=1, max_length=255)
    # GeoJSON Feature or Polygon geometry
    geojson: dict[str, Any]


class AOIOut(BaseModel):
    id: int
    name: str
    geojson: dict[str, Any]
    area_sqkm: float
    model_config = {"from_attributes": True}
