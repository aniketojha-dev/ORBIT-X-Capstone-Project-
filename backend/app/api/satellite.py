"""Satellite scene discovery and search.

Scene search is intentionally public (usable for exploration without auth),
mirroring the earlier verified live search. Heavy processing happens only
inside authenticated analyses.
"""
from fastapi import APIRouter

from app.core.config import settings
from app.core.errors import InvalidDateRangeError
from app.satellite import check_provider_config, get_provider
from app.schemas.satellite import SceneOut, SceneSearchQuery

router = APIRouter(prefix="/satellite", tags=["satellite"])


@router.get("/status")
def provider_status():
    """Report satellite provider configuration / connectivity health.

    Returns 200 with a structured status even on failure (never a 500), so the
    frontend can surface an actionable banner.
    """
    key_configured = bool(settings.planetary_computer_subscription_key)
    result = {
        "provider": settings.satellite_provider,
        "configured": True,
        "key_configured": key_configured,
        "reachable": False,
        "auth_failed": False,
        "message": "Satellite service unavailable. Please check satellite provider configuration.",
        "ready": False,
    }
    try:
        check_provider_config()
        result.update(
            configured=True,
            reachable=True,
            message="Satellite service is available.",
            ready=True,
        )
    except Exception as exc:  # noqa: BLE001
        from app.core.errors import AppError

        if isinstance(exc, AppError):
            result["message"] = exc.message
            result["auth_failed"] = exc.code == "SATELLITE_AUTH_FAILED"
            result["ready"] = False
        else:
            result["message"] = str(exc)
    return result


@router.post("/search", response_model=list[SceneOut])
def search_scenes(query: SceneSearchQuery):
    if not query.start_date or not query.end_date:
        raise InvalidDateRangeError("start_date and end_date are required")
    if query.end_date < query.start_date:
        raise InvalidDateRangeError("end_date must be after start_date")
    provider = get_provider()
    scenes = provider.search(
        query.bbox,
        query.start_date,
        query.end_date,
        source=query.source,
        max_cloud_cover=query.max_cloud_cover,
        limit=query.limit,
    )
    return scenes
