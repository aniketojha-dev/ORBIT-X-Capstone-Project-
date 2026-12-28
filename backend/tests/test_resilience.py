"""Hosting resilience: things that keep the server up on a free host
(restarts, sleeps, flaky networks, a database that is still waking up)."""
import threading

import httpx
import pytest

from app.core import database
from app.core.errors import SatelliteSourceError
from app.core.storage import StorageError, SupabaseStorage
from app.repositories.analysis_repo import AnalysisRepository
from app.satellite import planetary_computer
from app.satellite.planetary_computer import PlanetaryComputerProvider
from app.workers import JobRunner
from app.core.database import SessionLocal
from tests.test_worker import _clear_queue, _get, _queue


@pytest.fixture
def no_sleep(monkeypatch):
    monkeypatch.setattr(planetary_computer.time, "sleep", lambda s: None)
    monkeypatch.setattr("app.core.storage.time.sleep", lambda s: None)
    monkeypatch.setattr(database.time, "sleep", lambda s: None)


# ---- health ------------------------------------------------------------------
def test_liveness_never_touches_the_database(client, monkeypatch):
    def boom():
        raise RuntimeError("database is down")

    monkeypatch.setattr(database.engine, "connect", boom)
    assert client.get("/api/v1/health").status_code == 503  # readiness sees it
    r = client.get("/api/v1/health/live")  # liveness does not
    assert r.status_code == 200 and r.json()["status"] == "ok"


# ---- startup -------------------------------------------------------------------
def test_wait_for_db_retries_until_the_database_answers(monkeypatch, no_sleep):
    real_connect = database.engine.connect
    calls = {"n": 0}

    def flaky():
        calls["n"] += 1
        if calls["n"] < 3:
            raise OSError("connection refused")
        return real_connect()

    monkeypatch.setattr(database.engine, "connect", flaky)
    database.wait_for_db(attempts=5)
    assert calls["n"] == 3


def test_wait_for_db_gives_up_with_the_error(monkeypatch, no_sleep):
    def down():
        raise OSError("connection refused")

    monkeypatch.setattr(database.engine, "connect", down)
    with pytest.raises(OSError):
        database.wait_for_db(attempts=3)


# ---- worker shutdown ---------------------------------------------------------------
def test_shutdown_hands_running_job_back_without_using_a_retry(client):
    _clear_queue()
    (aid,) = _queue(client)
    started, release = threading.Event(), threading.Event()

    def slow_run(db, analysis):
        started.set()
        release.wait(5)

    runner = JobRunner(run_fn=slow_run, poll_seconds=0.05, heartbeat_seconds=60)
    runner.start()
    try:
        assert started.wait(5)
        assert _get(aid).attempts == 1
        runner.stop(timeout=0.1)  # what a redeploy / free-tier sleep triggers
        a = _get(aid)
        assert a.status == "QUEUED" and a.worker_id is None and a.attempts == 0
    finally:
        release.set()

    # The abandoned run can no longer save over the job...
    db = SessionLocal()
    assert not AnalysisRepository.release(db, aid, runner.worker_id)
    # ...and the next worker picks it up straight away.
    assert AnalysisRepository.claim_next(db, "next-worker") == aid
    db.close()


def test_error_outside_the_pipeline_fails_the_job_instead_of_leaving_it_running(client):
    # E.g. an import that fails inside the container: run_analysis never gets
    # to record the failure, so the worker must, or the job looks stuck.
    _clear_queue()
    (aid,) = _queue(client)

    def broken_run(db, analysis):
        raise ImportError("libsomething.so: cannot open shared object file")

    runner = JobRunner(run_fn=broken_run, poll_seconds=0.05, heartbeat_seconds=60)
    assert runner.run_once()
    a = _get(aid)
    assert a.status == "FAILED" and a.error_code == "PROCESSING_FAILED"


# ---- outside services --------------------------------------------------------------
def _provider_with(monkeypatch, responses):
    seq = iter(responses)

    def handler(request):
        item = next(seq)
        if isinstance(item, Exception):
            raise item
        return item

    real_client = httpx.Client
    monkeypatch.setattr(planetary_computer.httpx, "Client",
                        lambda **kw: real_client(transport=httpx.MockTransport(handler), **kw))
    return PlanetaryComputerProvider()


def test_catalogue_retries_rate_limits_and_outages(monkeypatch, no_sleep):
    p = _provider_with(monkeypatch, [
        httpx.Response(429, headers={"Retry-After": "1"}),
        httpx.ConnectError("blip"),
        httpx.Response(200, json={"features": []}),
    ])
    assert p.search([78.4, 17.4, 78.5, 17.5], "2024-01-01", "2024-02-01") == []


def test_catalogue_does_not_retry_client_errors(monkeypatch, no_sleep):
    p = _provider_with(monkeypatch, [httpx.Response(400), httpx.Response(200, json={"features": []})])
    with pytest.raises(SatelliteSourceError):
        p.search([78.4, 17.4, 78.5, 17.5], "2024-01-01", "2024-02-01")


def test_catalogue_gives_up_after_three_attempts(monkeypatch, no_sleep):
    p = _provider_with(monkeypatch, [httpx.Response(503)] * 3)
    with pytest.raises(SatelliteSourceError):
        p.search([78.4, 17.4, 78.5, 17.5], "2024-01-01", "2024-02-01")


def test_storage_retries_a_brief_supabase_outage(no_sleep):
    calls = {"n": 0}

    def handler(request):
        if request.url.path.endswith("/bucket/analysis-outputs"):
            return httpx.Response(200, json={})
        calls["n"] += 1
        return httpx.Response(502) if calls["n"] == 1 else httpx.Response(200, json={})

    s = SupabaseStorage("https://x.supabase.co", "sb_secret_x", "analysis-outputs",
                        transport=httpx.MockTransport(handler))
    s.put("a/b.png", b"png")
    assert calls["n"] == 2


def test_storage_network_failure_is_a_storage_error(no_sleep):
    def handler(request):
        raise httpx.ConnectError("down")

    s = SupabaseStorage("https://x.supabase.co", "sb_secret_x", "analysis-outputs",
                        transport=httpx.MockTransport(handler))
    with pytest.raises(StorageError):
        s.get("a/b.png")
