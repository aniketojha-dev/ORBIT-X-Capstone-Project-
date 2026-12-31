"""Durable background analysis worker.

The ``analyses`` table IS the queue: a job is a row with status QUEUED.
Worker threads claim rows with an atomic conditional UPDATE, send heartbeats
while they run, and a periodic sweep re-queues jobs whose worker vanished
(crash, redeploy, free-tier sleep). Nothing is lost on restart and it needs
no extra infrastructure (no Redis / Celery), which keeps hosting free.
Several processes can share one database safely.
"""
import logging
import os
import socket
import threading
import time
import uuid
from collections.abc import Callable

from app.core.config import settings
from app.core.database import SessionLocal
from app.models.analysis import Analysis
from app.repositories.analysis_repo import AnalysisRepository, OwnershipLostError

log = logging.getLogger("orbitx.worker")


def _default_run(db, analysis) -> None:
    from app.services.analysis_service import run_analysis

    run_analysis(db, analysis)


class JobRunner:
    def __init__(
        self,
        session_factory=SessionLocal,
        run_fn: Callable = _default_run,
        concurrency: int | None = None,
        poll_seconds: float | None = None,
        heartbeat_seconds: float | None = None,
        stale_seconds: float | None = None,
        max_attempts: int | None = None,
    ):
        self.session_factory = session_factory
        self.run_fn = run_fn
        self.concurrency = concurrency or settings.worker_concurrency
        self.poll_seconds = poll_seconds if poll_seconds is not None else settings.worker_poll_seconds
        self.heartbeat_seconds = heartbeat_seconds or settings.worker_heartbeat_seconds
        self.stale_seconds = stale_seconds or settings.worker_stale_seconds
        self.max_attempts = max_attempts or settings.worker_max_attempts
        self.worker_id = f"{socket.gethostname()}:{os.getpid()}:{uuid.uuid4().hex[:6]}"
        self._wake = threading.Event()
        self._stop = threading.Event()
        self._threads: list[threading.Thread] = []
        self._last_sweep = 0.0
        self._current: set[int] = set()  # analyses this process is running
        self._current_lock = threading.Lock()

    # ---- lifecycle ---------------------------------------------------------------
    def start(self) -> None:
        self.sweep()
        for i in range(self.concurrency):
            t = threading.Thread(target=self._loop, name=f"orbitx-worker-{i}", daemon=True)
            t.start()
            self._threads.append(t)
        log.info("worker %s started with %d thread(s)", self.worker_id, self.concurrency)

    def stop(self, timeout: float = 5.0) -> None:
        self._stop.set()
        self._wake.set()
        self.release_running()
        for t in self._threads:
            t.join(timeout)

    def release_running(self) -> int:
        """Put jobs this process is still running back in the queue, so a
        redeploy or free-tier sleep resumes them right after the restart
        instead of waiting for the stale sweep, without using up a retry.
        The abandoned thread can no longer save: it no longer owns the job."""
        with self._current_lock:
            running = list(self._current)
        released = 0
        for analysis_id in running:
            db = self.session_factory()
            try:
                if AnalysisRepository.release(db, analysis_id, self.worker_id):
                    released += 1
                    log.warning("released analysis %s back to the queue on shutdown", analysis_id)
            except Exception:  # noqa: BLE001  (the stale sweep is the fallback)
                log.exception("could not release analysis %s on shutdown", analysis_id)
            finally:
                db.close()
        return released

    def notify(self) -> None:
        """Wake a sleeping worker right away (called after a job is queued)."""
        self._wake.set()

    # ---- internals -----------------------------------------------------------------
    def sweep(self) -> None:
        db = self.session_factory()
        try:
            requeued, failed = AnalysisRepository.recover_stale(db, self.stale_seconds, self.max_attempts)
            if requeued or failed:
                log.warning("recovered stale analyses: %d re-queued, %d failed", requeued, failed)
        except Exception:  # noqa: BLE001
            log.exception("stale-job sweep failed")
        finally:
            db.close()
        self._last_sweep = time.monotonic()

    def _loop(self) -> None:
        while not self._stop.is_set():
            if time.monotonic() - self._last_sweep > self.stale_seconds / 2:
                self.sweep()
            try:
                processed = self.run_once()
            except Exception:  # noqa: BLE001
                log.exception("worker loop error")
                processed = False
            if not processed:
                self._wake.wait(self.poll_seconds)
                self._wake.clear()

    def run_once(self) -> bool:
        """Claim and run one job. Returns False when the queue is empty."""
        db = self.session_factory()
        try:
            analysis_id = AnalysisRepository.claim_next(db, self.worker_id)
        finally:
            db.close()
        if analysis_id is None:
            return False
        self._process(analysis_id)
        return True

    def _process(self, analysis_id: int) -> None:
        with self._current_lock:
            self._current.add(analysis_id)
        try:
            self._run_with_heartbeat(analysis_id)
        finally:
            with self._current_lock:
                self._current.discard(analysis_id)

    def _run_with_heartbeat(self, analysis_id: int) -> None:
        done = threading.Event()
        hb = threading.Thread(target=self._heartbeat, args=(analysis_id, done), daemon=True)
        hb.start()
        db = self.session_factory()
        try:
            analysis = db.get(Analysis, analysis_id)
            if analysis is not None:
                log.info("running analysis %s (attempt %d)", analysis.analysis_uid, analysis.attempts)
                self.run_fn(db, analysis)
        except OwnershipLostError:
            log.warning("analysis %s now belongs to another worker", analysis_id)
        except Exception:  # noqa: BLE001
            log.exception("analysis %s ended with an error", analysis_id)
            self._fail_if_still_running(analysis_id)
        finally:
            done.set()
            db.close()

    def _fail_if_still_running(self, analysis_id: int) -> None:
        """run_analysis records its own failures. An error outside it (an
        import that fails, a lost database connection) would leave the job
        RUNNING until the stale sweep retries it, and then fail the same way.
        Fail it now instead, with a message the user can act on."""
        db = self.session_factory()
        try:
            analysis = db.get(Analysis, analysis_id)
            if analysis is None or analysis.status in ("COMPLETED", "FAILED"):
                return
            if analysis.worker_id != self.worker_id:
                return
            AnalysisRepository.fail(
                db, analysis, "PROCESSING_FAILED",
                "An unexpected processing error occurred. Please retry; if it persists, report the analysis ID.",
            )
        except OwnershipLostError:
            pass
        except Exception:  # noqa: BLE001  (the stale sweep is the fallback)
            log.exception("could not mark analysis %s as failed", analysis_id)
        finally:
            db.close()

    def _heartbeat(self, analysis_id: int, done: threading.Event) -> None:
        while not done.wait(self.heartbeat_seconds):
            db = self.session_factory()
            try:
                AnalysisRepository.heartbeat(db, analysis_id, self.worker_id)
            except Exception:  # noqa: BLE001
                log.exception("heartbeat failed for analysis %s", analysis_id)
            finally:
                db.close()


runner: JobRunner | None = None


def start_worker() -> JobRunner:
    global runner
    if runner is None:
        runner = JobRunner()
        runner.start()
    return runner


def stop_worker() -> None:
    global runner
    if runner is not None:
        runner.stop()
        runner = None


def submit(analysis_id: int) -> None:
    """The row is already QUEUED in the database; just wake the worker."""
    if runner is not None:
        runner.notify()
