from typing import Any

from pydantic import BaseModel, Field


class AnalysisCreate(BaseModel):
    area_id: int
    before_date: str
    after_date: str
    source: str = "sentinel-2"
    max_cloud_cover: float = Field(default=10.0, ge=0, le=100)
    before_scene_id: str | None = None
    after_scene_id: str | None = None
    run_segmentation: bool = False
    run_object_detection: bool = True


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


class AnalysisResultOut(BaseModel):
    analysis_id: str
    project_id: int | None = None
    area_id: int | None = None
    status: str
    progress: int
    stage: str | None = None
    error_code: str | None = None
    error_message: str | None = None
    before_scene_id: str | None = None
    after_scene_id: str | None = None
    before_date: str | None = None
    after_date: str | None = None
    change_summary: dict[str, Any] | None = None
    spectral: dict[str, Any] | None = None
    explanation: dict[str, Any] | None = None
    report_markdown: str | None = None
    regions: list[ChangeRegionOut] = []
    models: list[dict[str, Any]] | None = None
    images: AnalysisImagesOut | None = None
    created_at: str | None = None
    completed_at: str | None = None
