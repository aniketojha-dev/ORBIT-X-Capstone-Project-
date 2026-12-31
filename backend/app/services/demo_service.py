"""Public demo account.

When ``DEMO_ENABLED=true`` visitors can press "Try the demo" and get a session
for one shared demo user, with no sign-up. On startup the demo workspace is
seeded with an example analysis (the Navi Mumbai airport site, 2017 to 2024),
which the
background worker runs against live Sentinel-2 data, so the first thing a
visitor sees is a finished result.

The demo user has no usable password: the only way in is the demo endpoint,
which is rate-limited per IP. All normal per-user limits still apply.
"""
import logging

from sqlalchemy import select

from app.core.config import settings
from app.geospatial.validate import validate_aoi
from app.models.Analysis import Analysis
from app.models.User import User
from app.repositories.analysis_repo import ACTIVE_STATUSES, AnalysisRepository
from app.repositories.aoi_repo import AOIRepository
from app.repositories.project_repo import ProjectRepository
from app.repositories.user_repo import UserRepository

log = logging.getLogger("orbitx.demo")

# Not a bcrypt hash, so bcrypt.checkpw rejects every password for this user.
_NO_PASSWORD = "!demo-account-has-no-password"

# A new airport built on cleared land: about a fifth of the area changes, so
# the first result a visitor sees shows the product clearly.
DEMO_AREA_NAME = "Navi Mumbai airport site"
DEMO_AOI = {
    "type": "Polygon",
    "coordinates": [[[73.045, 18.975], [73.095, 18.975], [73.095, 19.015], [73.045, 19.015], [73.045, 18.975]]],
}
DEMO_ANALYSIS = {
    "before_date": "2017-01-15",
    "after_date": "2024-01-15",
    "source": "sentinel-2",
    "max_cloud_cover": 15.0,
}


def get_or_create_demo_user(db) -> User:
    user = UserRepository.get_by_email(db, settings.demo_email)
    if user is None:
        user = UserRepository.create(
            db, email=settings.demo_email.lower(), name=settings.demo_name, password_hash=_NO_PASSWORD
        )
        log.info("created demo user %s", user.email)
    return user


def seed_demo(db) -> str | None:
    """Queue the example analysis unless the demo workspace already has a
    finished or running one. Returns the queued analysis uid, if any."""
    user = get_or_create_demo_user(db)
    existing = db.execute(
        select(Analysis.id).where(
            Analysis.user_id == user.id,
            Analysis.status.in_(("COMPLETED", *ACTIVE_STATUSES)),
        ).limit(1)
    ).first()
    if existing:
        return None

    project = ProjectRepository.create(db, user.id, "Demo workspace")
    geojson, area_sqkm = validate_aoi(DEMO_AOI)
    area = AOIRepository.create(db, project.id, DEMO_AREA_NAME, geojson, area_sqkm)
    analysis = AnalysisRepository.create(
        db, user_id=user.id, project_id=project.id, area_id=area.id, **DEMO_ANALYSIS
    )
    log.info("queued demo analysis %s", analysis.analysis_uid)
    return analysis.analysis_uid
