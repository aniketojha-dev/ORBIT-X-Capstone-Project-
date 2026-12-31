"""ORBIT-X FastAPI application entrypoint."""
import logging
import uuid
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException

from app.api import analyses, areas, auth, health, projects, satellite
from app.core.config import settings
from app.core.database import init_db
from app.core.errors import AppError, RateLimitedError

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
log = logging.getLogger("orbitx.api")


@asynccontextmanager
async def lifespan(app: FastAPI):
    init_db()
    if settings.demo_enabled and settings.demo_seed:
        _seed_demo()
    if settings.run_worker:
        from app.workers import start_worker, stop_worker

        start_worker()
        yield
        stop_worker()
    else:
        yield


def _seed_demo() -> None:
    from app.core.database import SessionLocal
    from app.services.demo_service import seed_demo

    db = SessionLocal()
    try:
        seed_demo(db)
    except Exception:  # noqa: BLE001  (the demo must never block startup)
        log.exception("demo seeding failed")
    finally:
        db.close()


app = FastAPI(title="ORBIT-X API", version="1.0.0", lifespan=lifespan)

origins = [o.strip() for o in settings.cors_origins.split(",") if o.strip()]
app.add_middleware(
    CORSMiddleware,
    allow_origins=origins,
    allow_credentials=False,  # bearer tokens, no cookies
    allow_methods=["GET", "POST", "PUT", "DELETE", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type", "X-Request-ID"],
    expose_headers=["X-Request-ID", "Retry-After"],
)


@app.middleware("http")
async def request_id_and_headers(request: Request, call_next):
    request_id = request.headers.get("X-Request-ID") or uuid.uuid4().hex[:12]
    request.state.request_id = request_id
    response = await call_next(request)
    response.headers["X-Request-ID"] = request_id
    response.headers.setdefault("X-Content-Type-Options", "nosniff")
    response.headers.setdefault("Referrer-Policy", "no-referrer")
    response.headers.setdefault("X-Frame-Options", "DENY")
    # The API only returns JSON and images, never pages, so nothing may load.
    # The interactive docs (development only) need their own scripts.
    if not request.url.path.startswith(("/docs", "/redoc")):
        response.headers.setdefault("Content-Security-Policy", "default-src 'none'; frame-ancestors 'none'")
    if settings.is_production:
        response.headers.setdefault("Strict-Transport-Security", "max-age=31536000; includeSubDomains")
    return response


def _error(status: int, code: str, message: str, request: Request, **extra) -> JSONResponse:
    body = {"success": False, "error": {"code": code, "message": message, **extra}}
    headers = {"X-Request-ID": getattr(request.state, "request_id", "")}
    return JSONResponse(status_code=status, content=body, headers=headers)


@app.exception_handler(AppError)
async def app_error_handler(request: Request, exc: AppError):
    resp = _error(exc.status_code, exc.code, exc.message, request)
    if isinstance(exc, RateLimitedError) and isinstance(exc.data, dict) and "retry_after" in exc.data:
        resp.headers["Retry-After"] = str(exc.data["retry_after"])
    return resp


@app.exception_handler(RequestValidationError)
async def validation_error_handler(request: Request, exc: RequestValidationError):
    fields = []
    for err in exc.errors():
        loc = [str(p) for p in err.get("loc", []) if p not in ("body", "query", "path")]
        msg = str(err.get("msg", "Invalid value")).removeprefix("Value error, ")
        fields.append({"field": ".".join(loc), "message": msg})
    errors = exc.errors()
    message = _plain_message(errors[0], fields[0]["field"]) if errors else "Invalid request"
    return _error(422, "VALIDATION_ERROR", message, request, fields=fields)


def _plain_message(err: dict, field: str) -> str:
    """One readable sentence for people; ``fields`` keeps the technical detail."""
    name = field.rsplit(".", 1)[-1].replace("_", " ") or "value"
    label = name[:1].upper() + name[1:]
    kind = err.get("type", "")
    msg = str(err.get("msg", "Invalid value")).removeprefix("Value error, ")
    if "email" in name and ("email" in msg.lower() or kind == "value_error"):
        return "Enter a valid email address."
    if kind == "missing":
        return f"{label} is required."
    if kind == "string_too_short":
        return f"{label} is too short."
    if kind == "string_too_long":
        return f"{label} is too long."
    if kind.startswith("value_error") or kind == "assertion_error":
        return msg  # our own validators already write full sentences
    return f"{label}: {msg}" if field else msg


@app.exception_handler(StarletteHTTPException)
async def http_error_handler(request: Request, exc: StarletteHTTPException):
    code = {404: "NOT_FOUND", 405: "METHOD_NOT_ALLOWED", 401: "UNAUTHORIZED"}.get(exc.status_code, "HTTP_ERROR")
    return _error(exc.status_code, code, str(exc.detail), request)


@app.exception_handler(Exception)
async def unhandled_error_handler(request: Request, exc: Exception):
    rid = getattr(request.state, "request_id", "")
    log.exception("unhandled error (request %s)", rid)
    # Never leak internal details to clients.
    return _error(500, "INTERNAL_ERROR", f"Something went wrong on our side (ref {rid}).", request)


prefix = settings.api_prefix
for module in (health, auth, projects, areas, satellite, analyses):
    app.include_router(module.router, prefix=prefix)
