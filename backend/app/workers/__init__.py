"""Background analysis worker.

A small in-process job queue serviced by a daemon thread. Each analysis is
dispatched to the worker which opens its OWN DB session (never the request
session) and calls the analysis service. This keeps HTTP request handlers
non-blocking while running heavy raster work off the request path.

For a production deployment this would be replaced by a proper task queue
(Celery/RQ/ARQ) without changing the analysis service.
"""
import logging
import threading
from queue import Queue

from app.core.database import SessionLocal
from app.models.Analysis import Analysis
from app.services.analysis_service import run_analysis

log = logging.getLogger("orbitx.worker")

_queue: Queue = Queue()
_started = False
_lock = threading.Lock()


def _worker_loop() -> None:
    while True:
        analysis_id = _queue.get()
        try:
            _process(analysis_id)
        except Exception:  # noqa: BLE001
            log.exception("unhandled worker error for analysis %s", analysis_id)
        finally:
            _queue.task_done()


def _process(analysis_id: int) -> None:
    db = SessionLocal()
    try:
        analysis = db.get(Analysis, analysis_id)
        if analysis is None:
            log.warning("analysis %s not found, skipping", analysis_id)
            return
        # The progress callback is only for telemetry; the analysis service
        # persists stage/progress itself using the same session.
        run_analysis(db, analysis, progress=lambda p: log.info("analysis %s at %d%%", analysis_id, p))
    except Exception:  # noqa: BLE001  (already recorded by run_analysis)
        log.exception("analysis %s failed", analysis_id)
    finally:
        db.close()


def submit(analysis_id: int) -> None:
    """Enqueue an analysis for background processing."""
    global _started
    with _lock:
        if not _started:
            t = threading.Thread(target=_worker_loop, name="orbitx-worker", daemon=True)
            t.start()
            _started = True
    _queue.put(analysis_id)
