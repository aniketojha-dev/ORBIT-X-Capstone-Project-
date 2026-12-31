"""Analysis routes: create (queued), poll status, fetch result, list, images.

Analyses are addressable directly by their uid (``/analyses/{uid}``); the
older project-scoped paths are kept for compatibility.
"""
import json
from datetime import timezone
import logging

from fastapi import APIRouter, Depends, Query
from fastapi.responses import Response
from sqlalchemy.orm import Session

from app.api.deps import get_aoi_or_404, get_current_user, get_project_or_404
from app.core.config import settings
from app.core.database import get_db
from app.core.errors import (
    ConflictError,
    ForbiddenError,
    NotFoundError,
    RateLimitedError,
    ServiceUnavailableError,
)
from app.core.rate_limit import limiter
from app.core.storage import StorageError, get_storage
from app.models.Analysis import Analysis
from app.models.User import User
from app.repositories.analysis_repo import AnalysisRepository
from app.satellite import check_provider_config
from app.schemas.analysis import (
    AnalysisCreate,
    AnalysisImagesOut,
    AnalysisResultOut,
    AnalysisStatusOut,
    AnalysisSummaryOut,
    ChangeRegionOut,
)
from app.workers import submit

router = APIRouter(tags=["analyses"])
log = logging.getLogger("orbitx.api.analyses")

_IMAGE_NAMES = ("before.png", "after.png", "mask.png", "overlay.png")



def _utc_iso(value) -> str | None:
    """ISO time with an explicit UTC offset.

    SQLite returns stored times without their time zone, which browsers then
    read as local time, so created and finished times disagreed by hours.
    """
    if value is None:
        return None
    if value.tzinfo is None:
        value = value.replace(tzinfo=timezone.utc)
    return value.astimezone(timezone.utc).isoformat()

def _loads(value):
    return json.loads(value) if value else None


def _images_out(analysis_uid: str) -> AnalysisImagesOut:
    base = f"{settings.api_prefix}/analyses/{analysis_uid}/images"
    return AnalysisImagesOut(
        before=f"{base}/before.png", after=f"{base}/after.png",
        mask=f"{base}/mask.png", overlay=f"{base}/overlay.png",
    )


def _status_out(a: Analysis) -> AnalysisStatusOut:
    return AnalysisStatusOut(
        analysis_id=a.analysis_uid, status=a.status, progress=a.progress, stage=a.stage,
        error_code=a.error_code, error_message=a.error_message,
    )


def _summary_fields(a: Analysis) -> dict:
    return dict(
        analysis_id=a.analysis_uid,
        project_id=a.project_id,
        area_id=a.area_id,
        area_name=a.area.name if a.area else None,
        status=a.status,
        progress=a.progress,
        stage=a.stage,
        error_code=a.error_code,
        source=a.source,
        max_cloud_cover=a.max_cloud_cover,
        before_date=a.before_date,
        after_date=a.after_date,
        change_summary=_loads(a.change_summary),
        created_at=_utc_iso(a.created_at),
        completed_at=a.completed_at,
    )


def _result_out(a: Analysis) -> AnalysisResultOut:
    regions = [
        ChangeRegionOut(
            region_id=r.region_uid, area_m2=r.area_m2, change_score=r.change_score,
            classification=r.classification, geometry=json.loads(r.geometry), bbox=json.loads(r.bbox),
        )
        for r in a.regions
    ]
    return AnalysisResultOut(
        **_summary_fields(a),
        error_message=a.error_message,
        before_scene_id=a.before_scene_id,
        after_scene_id=a.after_scene_id,
        before_scene_date=a.before_scene_date,
        after_scene_date=a.after_scene_date,
        area_geojson=_loads(a.area.geojson) if a.area else None,
        spectral=_loads(a.spectral),
        explanation=_loads(a.explanation),
        report_markdown=a.report_markdown,
        regions=regions,
        models=_loads(a.models),
        images=_images_out(a.analysis_uid) if a.status == "COMPLETED" and a.images_ready else None,
        duration_ms=a.duration_ms,
    )


def _get_owned(db, user: User, analysis_uid: str, *, with_regions=False, project_id=None) -> Analysis:
    a = AnalysisRepository.get_by_uid(db, user.id, analysis_uid, with_regions=with_regions)
    if a is None or (project_id is not None and a.project_id != project_id):
        raise NotFoundError("Analysis not found", "ANALYSIS_NOT_FOUND")
    return a


def _image_response(analysis: Analysis, image_name: str) -> Response:
    if image_name not in _IMAGE_NAMES or not analysis.images_ready:
        raise NotFoundError("Image not found", "IMAGE_NOT_FOUND")
    try:
        data = get_storage().get(f"{analysis.analysis_uid}/{image_name}")
    except StorageError as exc:
        log.warning("image fetch failed: %s", exc)
        raise ServiceUnavailableError("Image storage is temporarily unavailable.", "STORAGE_UNAVAILABLE") from exc
    if data is None:
        raise NotFoundError("Image not found", "IMAGE_NOT_FOUND")
    return Response(content=data, media_type="image/png", headers={"Cache-Control": "private, max-age=86400"})


# ---- create ------------------------------------------------------------------------
@router.post("/projects/{project_id}/analyses", response_model=AnalysisStatusOut, status_code=202)
def create_analysis(
    project_id: int,
    body: AnalysisCreate,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    project = get_project_or_404(db, user, project_id)
    get_aoi_or_404(db, project, body.area_id)
    limiter.hit(f"analysis:{user.id}", settings.rate_limit_analysis)
    active = AnalysisRepository.count_active_for_user(db, user.id)
    if active >= settings.max_active_analyses_per_user:
        raise RateLimitedError(
            f"You already have {active} analyses running. Wait for one to finish before starting another.",
            "TOO_MANY_ACTIVE_ANALYSES",
        )
    check_provider_config()  # cached; fails fast only if the catalogue is known to be down
    analysis = AnalysisRepository.create(
        db,
        user_id=user.id,
        project_id=project.id,
        area_id=body.area_id,
        before_date=body.before_date.isoformat(),
        after_date=body.after_date.isoformat(),
        max_cloud_cover=body.max_cloud_cover,
        source=body.source,
        before_scene_id=body.before_scene_id or None,
        after_scene_id=body.after_scene_id or None,
    )
    submit(analysis.id)
    return _status_out(analysis)


# ---- uid-addressed (preferred) ------------------------------------------------------
@router.get("/analyses", response_model=list[AnalysisSummaryOut])
def list_analyses(
    limit: int = Query(50, ge=1, le=200),
    offset: int = Query(0, ge=0),
    status: str | None = Query(None, pattern="^(running|queued|completed|failed|QUEUED|COMPLETED|FAILED)$"),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    rows = AnalysisRepository.list_for_user(db, user.id, limit=limit, offset=offset, status=status)
    return [AnalysisSummaryOut(**_summary_fields(a)) for a in rows]


@router.get("/analyses/{analysis_uid}", response_model=AnalysisResultOut)
def get_analysis(analysis_uid: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return _result_out(_get_owned(db, user, analysis_uid, with_regions=True))


@router.get("/analyses/{analysis_uid}/status", response_model=AnalysisStatusOut)
def get_analysis_status(analysis_uid: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return _status_out(_get_owned(db, user, analysis_uid))


@router.delete("/analyses/{analysis_uid}", status_code=204)
def delete_analysis(analysis_uid: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    if user.email.lower() == settings.demo_email.lower():
        raise ForbiddenError(
            "Analyses in the shared demo workspace can't be deleted. Create your own account to manage your analyses.",
            "DEMO_READ_ONLY",
        )
    analysis = _get_owned(db, user, analysis_uid)
    if not AnalysisRepository.delete_finished(db, analysis):
        raise ConflictError(
            "This analysis is still running. Wait for it to finish, then delete it.", "ANALYSIS_RUNNING"
        )
    # The record is gone; now remove its images. A storage hiccup only leaves
    # unreachable files behind, so it is logged rather than failing the request.
    try:
        get_storage().delete([f"{analysis_uid}/{name}" for name in _IMAGE_NAMES])
    except StorageError as exc:
        log.warning("images of deleted analysis %s were not removed: %s", analysis_uid, exc)
    return Response(status_code=204)


@router.get("/analyses/{analysis_uid}/images/{image_name}")
def get_image(analysis_uid: str, image_name: str, user: User = Depends(get_current_user),
              db: Session = Depends(get_db)):
    return _image_response(_get_owned(db, user, analysis_uid), image_name)


# ---- project-scoped (compatibility) ---------------------------------------------------
@router.get("/projects/{project_id}/analyses/{analysis_uid}/status", response_model=AnalysisStatusOut)
def get_status(project_id: int, analysis_uid: str, user: User = Depends(get_current_user),
               db: Session = Depends(get_db)):
    return _status_out(_get_owned(db, user, analysis_uid, project_id=project_id))


@router.get("/projects/{project_id}/analyses/{analysis_uid}", response_model=AnalysisResultOut)
def get_result(project_id: int, analysis_uid: str, user: User = Depends(get_current_user),
               db: Session = Depends(get_db)):
    return _result_out(_get_owned(db, user, analysis_uid, with_regions=True, project_id=project_id))


@router.get("/projects/{project_id}/analyses/{analysis_uid}/images/{image_name}")
def get_analysis_image(project_id: int, analysis_uid: str, image_name: str,
                       user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return _image_response(_get_owned(db, user, analysis_uid, project_id=project_id), image_name)
