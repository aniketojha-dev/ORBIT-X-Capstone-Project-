"""Health endpoints.

- ``/health/live``: liveness, used by Render's health check. It never touches
  the database, so a slow or paused database cannot make the host restart a
  healthy server (and kill a running analysis) in a loop.
- ``/health``: readiness, checks the database too. Used by the keep-alive
  job (which keeps the free Supabase project active) and for monitoring.
"""
from fastapi import APIRouter
from fastapi.responses import JSONResponse
from sqlalchemy import text

from app.core.config import settings
from app.core.database import engine

router = APIRouter(tags=["health"])


@router.get("/health/live")
def live():
    return {"status": "ok", "service": "orbitx-api"}


@router.get("/health")
def health():
    db_ok = True
    try:
        with engine.connect() as conn:
            conn.execute(text("SELECT 1"))
    except Exception:  # noqa: BLE001
        db_ok = False
    from app import workers

    body = {
        "status": "ok" if db_ok else "degraded",
        "service": "orbitx-api",
        "env": settings.app_env,
        "database": "ok" if db_ok else "unreachable",
        "worker": "running" if workers.runner is not None else "disabled",
        "storage": settings.resolved_storage_backend,
        "demo": settings.demo_enabled,
    }
    return JSONResponse(body, status_code=200 if db_ok else 503)
