from datetime import date
from typing import Any

from pydantic import BaseModel, ConfigDict, Field, model_validator

from app.schemas.satellite import Source


class AnalysisCreate(BaseModel):
    # Unknown fields (e.g. old run_segmentation flags) are ignored.
    model_config = ConfigDict(extra="ignore")

    area_id: int
    before_date: date
    after_date: date
    source: Source = "sentinel-2"
    max_cloud_cover: float = Field(default=20.0, ge=0, le=100)
    before_scene_id: str | None = Field(default=None, max_length=255)
    after_scene_id: str | None = Field(default=None, max_length=255)

    @model_validator(mode="after")
    def _check_dates(self) -> "AnalysisCreate":
        if self.after_date <= self.before_date:
            raise ValueError("after_date must be later than before_date")
        if self.after_date > date.today():
            raise ValueError("after_date cannot be in the future")
        if self.before_date < date(2015, 7, 1):
            raise ValueError("before_date must be on or after 2015-07-01 (start of Sentinel-2)")
        if self.before_scene_id and self.after_scene_id and self.before_scene_id == self.after_scene_id:
            raise ValueError("before and after scenes must be different")
        return self


class AnalysisStatusOut(BaseModel):
    analysis_id: str
    status: str
    progress: int
    stage: str | None = None
    error_code: str | None = None
    error_message: str | None = None


class ChangeRegionOut(BaseModel):
    region_id: str
    area_m2: float
    change_score: float
    classification: str | None = None
    geometry: dict[str, Any]
    bbox: list[float]


class AnalysisImagesOut(BaseModel):
    """URLs (relative, under /api) for generated output images."""

    before: str
    after: str
    mask: str
    overlay: str


class AnalysisSummaryOut(BaseModel):
    """Lightweight row for history / dashboard lists (no report or regions)."""

    analysis_id: str
    project_id: int | None = None
    area_id: int | None = None
    area_name: str | None = None
    status: str
    progress: int
    stage: str | None = None
    error_code: str | None = None
    source: str | None = None
    max_cloud_cover: float | None = None
    before_date: str | None = None
    after_date: str | None = None
    change_summary: dict[str, Any] | None = None
    created_at: str | None = None
    completed_at: str | None = None


class AnalysisResultOut(AnalysisSummaryOut):
    error_message: str | None = None
    before_scene_id: str | None = None
    after_scene_id: str | None = None
    before_scene_date: str | None = None
    after_scene_date: str | None = None
    area_geojson: dict[str, Any] | None = None
    spectral: dict[str, Any] | None = None
    explanation: dict[str, Any] | None = None
    report_markdown: str | None = None
    regions: list[ChangeRegionOut] = []
    models: list[dict[str, Any]] | None = None
    images: AnalysisImagesOut | None = None
    duration_ms: int | None = None
