"""Area-of-interest (AOI) routes, nested under projects."""
import json

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.api.deps import get_aoi_or_404, get_current_user, get_project_or_404
from app.core.database import get_db
from app.geospatial.validate import validate_aoi
from app.models.User import User
from app.repositories.aoi_repo import AOIRepository
from app.schemas.aoi import AOICreate, AOIOut

router = APIRouter(tags=["areas"])


@router.post("/projects/{project_id}/areas", response_model=AOIOut)
def create_aoi(
    project_id: int,
    body: AOICreate,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    project = get_project_or_404(db, user, project_id)
    normalized, area_sqkm = validate_aoi(body.geojson)
    aoi = AOIRepository.create(db, project.id, body.name, normalized, area_sqkm)
    return AOIOut(id=aoi.id, name=aoi.name, geojson=json.loads(aoi.geojson), area_sqkm=aoi.area_sqkm)


@router.get("/projects/{project_id}/areas", response_model=list[AOIOut])
def list_aois(
    project_id: int,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    project = get_project_or_404(db, user, project_id)
    aois = AOIRepository.list_for_project(db, project.id)
    return [
        AOIOut(id=a.id, name=a.name, geojson=json.loads(a.geojson), area_sqkm=a.area_sqkm)
        for a in aois
    ]
