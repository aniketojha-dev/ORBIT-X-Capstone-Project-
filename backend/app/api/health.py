"""Health/liveness endpoint (used by hosting platforms for health checks)."""
from fastapi import APIRouter
from fastapi.responses import JSONResponse
from sqlalchemy import text

from app.core.config import settings
from app.core.database import engine

router = APIRouter(tags=["health"])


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
