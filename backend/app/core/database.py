import logging
import time
from collections.abc import Generator
from pathlib import Path

from sqlalchemy import create_engine, event, inspect
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

from app.core.config import settings

log = logging.getLogger("orbitx.db")

BACKEND_DIR = Path(__file__).resolve().parents[2]


class Base(DeclarativeBase):
    pass


def _normalize_url(url: str) -> str:
    # Free Postgres hosts (Neon, Supabase) hand out postgres:// or postgresql://
    # URLs; route both to the psycopg 3 driver that requirements.txt installs.
    for prefix in ("postgres://", "postgresql://"):
        if url.startswith(prefix):
            return "postgresql+psycopg://" + url[len(prefix):]
    return url


DATABASE_URL = _normalize_url(settings.database_url.strip() or "sqlite:///./orbitx.db")
IS_SQLITE = DATABASE_URL.startswith("sqlite")

if IS_SQLITE:
    _engine_kwargs: dict = {"connect_args": {"check_same_thread": False, "timeout": 30}}
else:
    # Hosted Postgres (Supabase pooler) on a free plan:
    # - a small pool: the free pooler allows ~15 server connections in total;
    # - connect_timeout so a paused or unreachable database fails fast
    #   instead of hanging requests and the worker;
    # - TCP keepalives and pool_recycle because poolers and the host's
    #   sleep/wake drop idle connections (pool_pre_ping catches the rest);
    # - prepare_threshold=None so it also works through a transaction-mode
    #   pooler (port 6543), which cannot keep prepared statements.
    _engine_kwargs = {
        "connect_args": {
            "connect_timeout": 10,
            "keepalives": 1,
            "keepalives_idle": 30,
            "keepalives_interval": 10,
            "keepalives_count": 3,
            "prepare_threshold": None,
            "application_name": "orbitx-api",
        },
        "pool_size": 5,
        "max_overflow": 3,
        "pool_timeout": 15,
        "pool_recycle": 300,
    }

engine = create_engine(DATABASE_URL, pool_pre_ping=True, **_engine_kwargs)

if IS_SQLITE:

    @event.listens_for(engine, "connect")
    def _sqlite_pragmas(dbapi_conn, _record):
        # WAL lets the worker thread write while API requests read, and
        # busy_timeout avoids "database is locked" errors under contention.
        cur = dbapi_conn.cursor()
        cur.execute("PRAGMA journal_mode=WAL")
        cur.execute("PRAGMA busy_timeout=30000")
        cur.execute("PRAGMA foreign_keys=ON")
        cur.close()


SessionLocal = sessionmaker(bind=engine, autocommit=False, autoflush=False, expire_on_commit=False)


def _alembic_config():
    from alembic.config import Config

    cfg = Config(str(BACKEND_DIR / "alembic.ini"))
    cfg.set_main_option("script_location", str(BACKEND_DIR / "migrations"))
    cfg.set_main_option("sqlalchemy.url", DATABASE_URL.replace("%", "%%"))
    return cfg


def _db_hint(exc: Exception) -> str:
    msg = str(exc).lower()
    host = engine.url.host or ""
    if host.startswith("db.") and host.endswith(".supabase.co"):
        return ("DATABASE_URL uses Supabase's direct connection, which is IPv6-only on the free plan. "
                "Use the 'Session pooler' connection string instead.")
    if "password authentication failed" in msg:
        return "The database password in DATABASE_URL is wrong."
    if "tenant or user not found" in msg:
        return "The pooler user name must look like postgres.<project-ref>; copy the Session pooler string again."
    return "Check DATABASE_URL, and that the Supabase project is not paused."


def wait_for_db(attempts: int = 6, first_delay: float = 2.0) -> None:
    """Retry the first connection with backoff, so a database that is waking
    up (paused Supabase project, network blip during deploy) does not crash
    the server on start. Raises after ~60 s with a clear hint."""
    from sqlalchemy import text

    delay = first_delay
    for attempt in range(1, attempts + 1):
        try:
            with engine.connect() as conn:
                conn.execute(text("SELECT 1"))
            if attempt > 1:
                log.info("database reachable after %d attempts", attempt)
            return
        except Exception as exc:  # noqa: BLE001
            if attempt == attempts:
                log.error("database unreachable: %s", _db_hint(exc))
                raise
            log.warning("database not reachable yet (attempt %d/%d): %s; retrying in %.0f s",
                        attempt, attempts, type(exc).__name__, delay)
            time.sleep(delay)
            delay = min(delay * 2, 20.0)


def init_db() -> None:
    """Bring the schema to the latest migration.

    Databases created by the old ``create_all`` (no alembic_version table)
    are stamped at the baseline revision first, then upgraded.
    """
    from alembic import command

    if not IS_SQLITE:
        wait_for_db()

    from app import models  # noqa: F401  (register all models)

    cfg = _alembic_config()
    tables = set(inspect(engine).get_table_names())
    if "users" in tables and "alembic_version" not in tables:
        log.info("existing pre-migration database detected; stamping baseline")
        command.stamp(cfg, "0001_initial")
    command.upgrade(cfg, "head")


def get_db() -> Generator[Session, None, None]:
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
