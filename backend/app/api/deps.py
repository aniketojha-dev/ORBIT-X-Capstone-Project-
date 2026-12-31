"""Shared FastAPI dependencies."""
from app.core.errors import NotFoundError
from app.models.area_of_interest import AreaOfInterest
from app.models.project import Project
from app.repositories.aoi_repo import AOIRepository
from app.repositories.project_repo import ProjectRepository
from app.services.auth_service import get_current_user  # noqa: F401


def get_project_or_404(db, user, project_id: int) -> Project:
    project = ProjectRepository.get_for_user(db, user.id, project_id)
    if project is None:
        raise NotFoundError("Project not found", "PROJECT_NOT_FOUND")
    return project


def get_aoi_or_404(db, project: Project, area_id: int) -> AreaOfInterest:
    aoi = AOIRepository.get_for_project(db, project.id, area_id)
    if aoi is None:
        raise NotFoundError("AOI not found", "AOI_NOT_FOUND")
    return aoi
