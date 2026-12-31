import time
from datetime import timedelta

from app.core.database import SessionLocal
from app.models.Analysis import Analysis
from app.models.Project import Project
from app.repositories.analysis_repo import AnalysisRepository, utcnow
from app.workers import JobRunner
from tests.conftest import make_area, register


def _queue(client, n=1):
    headers, _ = register(client)
    pid, area_id = make_area(client, headers)
    db = SessionLocal()

    uid = db.get(Project, pid).user_id
    ids = [
        AnalysisRepository.create(db, user_id=uid, project_id=pid, area_id=area_id, before_date="2024-01-01",
                                  after_date="2024-06-01", max_cloud_cover=20, source="sentinel-2").id
        for _ in range(n)
    ]
    db.close()
    return ids


def _clear_queue():
    db = SessionLocal()
    db.query(Analysis).filter(Analysis.status == "QUEUED").update({"status": "FAILED"})
    db.commit()
    db.close()


def _get(aid):
    db = SessionLocal()
    a = db.get(Analysis, aid)
    db.close()
    return a


def test_claim_is_exclusive(client):
    _clear_queue()
    (aid,) = _queue(client)
    db = SessionLocal()
    assert AnalysisRepository.claim_next(db, "w1") == aid
    assert AnalysisRepository.claim_next(db, "w2") is None
    db.close()
    a = _get(aid)
    assert a.status == "DOWNLOADING" and a.worker_id == "w1" and a.attempts == 1


def test_runner_processes_queued_job(client):
    _clear_queue()
    (aid,) = _queue(client)
    seen = []

    def fake_run(db, analysis):
        seen.append(analysis.id)
        AnalysisRepository.complete(db, analysis, change_summary={}, spectral={}, explanation={},
                                    report_markdown="", models=[], regions=[])

    runner = JobRunner(run_fn=fake_run, poll_seconds=0.05)
    assert runner.run_once() is True
    assert seen == [aid] and _get(aid).status == "COMPLETED"
    assert runner.run_once() is False


def test_stale_job_is_requeued_then_failed(client):
    _clear_queue()
    (aid,) = _queue(client)
    db = SessionLocal()
    AnalysisRepository.claim_next(db, "dead-worker")
    # Simulate a crash: heartbeat stops.
    db.query(Analysis).filter(Analysis.id == aid).update({"heartbeat_at": utcnow() - timedelta(minutes=10)})
    db.commit()
    assert AnalysisRepository.recover_stale(db, stale_seconds=60, max_attempts=2) == (1, 0)
    assert _get(aid).status == "QUEUED"

    AnalysisRepository.claim_next(db, "dead-worker-2")  # attempt 2
    db.query(Analysis).filter(Analysis.id == aid).update({"heartbeat_at": utcnow() - timedelta(minutes=10)})
    db.commit()
    assert AnalysisRepository.recover_stale(db, stale_seconds=60, max_attempts=2) == (0, 1)
    db.close()
    a = _get(aid)
    assert a.status == "FAILED" and a.error_code == "WORKER_LOST"


def test_fresh_heartbeat_is_not_recovered(client):
    _clear_queue()
    (aid,) = _queue(client)
    db = SessionLocal()
    AnalysisRepository.claim_next(db, "alive")
    assert AnalysisRepository.recover_stale(db, stale_seconds=60, max_attempts=2) == (0, 0)
    db.close()
    assert _get(aid).status == "DOWNLOADING"


def test_heartbeat_thread_keeps_job_alive(client):
    _clear_queue()
    (aid,) = _queue(client)
    stamps = []

    def slow_run(db, analysis):
        for _ in range(3):
            time.sleep(0.15)
            stamps.append(_get(analysis.id).heartbeat_at)

    runner = JobRunner(run_fn=slow_run, heartbeat_seconds=0.05)
    runner.run_once()
    assert len(set(stamps)) > 1  # heartbeat advanced while the job ran
