"""Satellite provider status and scene search (authenticated, rate limited)."""
from fastapi import APIRouter, Depends, Query

from app.api.deps import get_current_user
from app.core.config import settings
from app.core.rate_limit import limiter
from app.models.User import User
from app.satellite import get_provider, provider_status
from app.schemas.satellite import SceneOut, SceneSearchQuery

router = APIRouter(prefix="/satellite", tags=["satellite"])


@router.get("/status")
def get_provider_status(refresh: bool = Query(False)):
    """Catalogue connectivity (cached briefly). Always 200 so the UI can show a banner."""
    return provider_status(force=refresh)


@router.post("/search", response_model=list[SceneOut])
def search_scenes(query: SceneSearchQuery, user: User = Depends(get_current_user)):
    limiter.hit(f"search:{user.id}", settings.rate_limit_search)
    return get_provider().search(
        query.bbox,
        query.start_date.isoformat(),
        query.end_date.isoformat(),
        source=query.source,
        max_cloud_cover=query.max_cloud_cover,
        limit=query.limit,
    )
