"""Analysis routes: create (async), poll, result, history."""
import json
from pathlib import Path

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session

from app.api.deps import get_aoi_or_404, get_current_user, get_project_or_404
from app.core.config import settings
from app.core.database import get_db
from app.models.User import User
from app.repositories.analysis_repo import AnalysisRepository
from app.satellite import check_provider_config
from app.schemas.analysis import (
    AnalysisCreate,
    AnalysisImagesOut,
    AnalysisResultOut,
    AnalysisStatusOut,
    ChangeRegionOut,
)
from app.workers import submit

router = APIRouter(tags=["analyses"])

# Image files that render_outputs writes for every analysis.
_IMAGE_NAMES = ("before.png", "after.png", "mask.png", "overlay.png")


def _analysis_output_dir(analysis_uid: str) -> Path:
    return (Path(settings.analysis_output_dir) / analysis_uid).resolve()


def _images_out(analysis_uid: str, project_id: int | None) -> AnalysisImagesOut | None:
    """Return images URLs if the output files exist for this analysis."""
    out_dir = _analysis_output_dir(analysis_uid)
    if project_id is None or not out_dir.is_dir():
        return None
    if not all((out_dir / name).is_file() for name in _IMAGE_NAMES):
        return None
    base = f"{settings.api_prefix}/projects/{project_id}/analyses/{analysis_uid}/images"
    return AnalysisImagesOut(
        before=base + "/before.png",
        after=base + "/after.png",
        mask=base + "/mask.png",
        overlay=base + "/overlay.png",
    )


def _status_out(analysis) -> AnalysisStatusOut:
    return AnalysisStatusOut(
        analysis_id=analysis.analysis_uid,
        status=analysis.status,
        progress=analysis.progress,
        stage=analysis.stage,
        error_code=analysis.error_code,
        error_message=analysis.error_message,
    )


def _result_out(analysis) -> AnalysisResultOut:
    regions = [
        ChangeRegionOut(
            region_id=r.region_uid,
            area_m2=r.area_m2,
            change_score=r.change_score,
            classification=r.classification,
            geometry=json.loads(r.geometry),
            bbox=json.loads(r.bbox),
        )
        for r in analysis.regions
    ]
    return AnalysisResultOut(
        analysis_id=analysis.analysis_uid,
        project_id=analysis.project_id,
        area_id=analysis.area_id,
        status=analysis.status,
        progress=analysis.progress,
        stage=analysis.stage,
        error_code=analysis.error_code,
        error_message=analysis.error_message,
        before_scene_id=analysis.before_scene_id,
        after_scene_id=analysis.after_scene_id,
        before_date=analysis.before_date,
        after_date=analysis.after_date,
        change_summary=json.loads(analysis.change_summary) if analysis.change_summary else None,
        spectral=json.loads(analysis.spectral) if analysis.spectral else None,
        explanation=json.loads(analysis.explanation) if analysis.explanation else None,
        report_markdown=analysis.report_markdown,
        regions=regions,
        models=json.loads(analysis.models) if analysis.models else None,
        images=_images_out(analysis.analysis_uid, analysis.project_id),
        created_at=analysis.created_at.isoformat() if analysis.created_at else None,
        completed_at=analysis.completed_at,
    )


@router.post("/projects/{project_id}/analyses", response_model=AnalysisStatusOut, status_code=202)
def create_analysis(
    project_id: int,
    body: AnalysisCreate,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    project = get_project_or_404(db, user, project_id)
    get_aoi_or_404(db, project, body.area_id)
    # Validate satellite provider config/connectivity up-front so the user gets
    # a clear, actionable error instead of a mid-pipeline failure.
    check_provider_config()
    analysis = AnalysisRepository.create(
        db,
        user_id=user.id,
        project_id=project.id,
        area_id=body.area_id,
        before_date=body.before_date,
        after_date=body.after_date,
        max_cloud_cover=body.max_cloud_cover,
        source=body.source,
    )
    submit(analysis.id)
    return _status_out(analysis)


@router.get("/projects/{project_id}/analyses/{analysis_uid}/status", response_model=AnalysisStatusOut)
def get_status(
    project_id: int,
    analysis_uid: str,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    get_project_or_404(db, user, project_id)
    analysis = AnalysisRepository.get_by_uid(db, user.id, analysis_uid)
    if analysis is None or analysis.project_id != project_id:
        from app.core.errors import NotFoundError

        raise NotFoundError("Analysis not found", "ANALYSIS_NOT_FOUND")
    return _status_out(analysis)


@router.get("/projects/{project_id}/analyses/{analysis_uid}", response_model=AnalysisResultOut)
def get_result(
    project_id: int,
    analysis_uid: str,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    get_project_or_404(db, user, project_id)
    analysis = AnalysisRepository.get_by_uid(db, user.id, analysis_uid)
    if analysis is None or analysis.project_id != project_id:
        from app.core.errors import NotFoundError

        raise NotFoundError("Analysis not found", "ANALYSIS_NOT_FOUND")
    return _result_out(analysis)


@router.get("/projects/{project_id}/analyses/{analysis_uid}/images/{image_name}")
def get_analysis_image(
    project_id: int,
    analysis_uid: str,
    image_name: str,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    get_project_or_404(db, user, project_id)
    analysis = AnalysisRepository.get_by_uid(db, user.id, analysis_uid)
    if analysis is None or analysis.project_id != project_id:
        from app.core.errors import NotFoundError

        raise NotFoundError("Analysis not found", "ANALYSIS_NOT_FOUND")
    if image_name not in _IMAGE_NAMES:
        raise HTTPException(status_code=404, detail="Image not found")
    image_path = _analysis_output_dir(analysis_uid) / image_name
    if not image_path.is_file():
        raise HTTPException(status_code=404, detail="Image not found")
    return FileResponse(
        str(image_path), media_type="image/png", filename=image_name
    )


@router.get("/analyses", response_model=list[AnalysisResultOut])
def list_analyses(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    analyses = AnalysisRepository.list_for_user(db, user.id)
    return [_result_out(a) for a in analyses]
