import json
import uuid
from datetime import datetime, timedelta, timezone

from sqlalchemy import case, delete, func, or_, select, update
from sqlalchemy.orm import selectinload

from app.models.Analysis import Analysis, ChangeRegion
from app.models.AreaOfInterest import AreaOfInterest

RUNNING_STATUSES = (
    "DOWNLOADING",
    "PREPROCESSING",
    "CHANGE_DETECTION",
    "SPECTRAL_ANALYSIS",
    "RENDERING",
    "REPORT_GENERATION",
)
ACTIVE_STATUSES = ("QUEUED", *RUNNING_STATUSES)


class OwnershipLostError(RuntimeError):
    """The job was re-queued and claimed by another worker while this one
    was paused (e.g. a free host freezing the process). The stale worker must
    stop and not overwrite the new owner's results."""


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


def next_analysis_uid() -> str:
    return f"OX-{utcnow().year}-{uuid.uuid4().hex[:8].upper()}"


def _as_aware(value: datetime | None) -> datetime | None:
    # SQLite returns naive datetimes even for timezone=True columns.
    if value is not None and value.tzinfo is None:
        return value.replace(tzinfo=timezone.utc)
    return value


def _assert_owner(db, analysis: Analysis) -> None:
    """Stop if another worker now owns this job. Jobs run outside the worker
    (tests, scripts) have no worker_id and are never checked."""
    if analysis.worker_id is None:
        return
    current = db.execute(select(Analysis.worker_id).where(Analysis.id == analysis.id)).scalar_one_or_none()
    if current != analysis.worker_id:
        raise OwnershipLostError(analysis.analysis_uid)


class AnalysisRepository:
    # ---- creation & queries -------------------------------------------------
    @staticmethod
    def create(db, *, user_id, project_id, area_id, before_date, after_date, max_cloud_cover,
               source, before_scene_id=None, after_scene_id=None) -> Analysis:
        analysis = Analysis(
            analysis_uid=next_analysis_uid(),
            user_id=user_id,
            project_id=project_id,
            area_id=area_id,
            before_date=str(before_date),
            after_date=str(after_date),
            max_cloud_cover=max_cloud_cover,
            source=source,
            before_scene_id=before_scene_id,
            after_scene_id=after_scene_id,
            status="QUEUED",
            stage="Waiting for a worker",
            progress=0,
            attempts=0,
            models=json.dumps([]),
        )
        db.add(analysis)
        db.commit()
        db.refresh(analysis)
        return analysis

    @staticmethod
    def get_by_uid(db, user_id: int, analysis_uid: str, *, with_regions: bool = False) -> Analysis | None:
        q = select(Analysis).where(Analysis.analysis_uid == analysis_uid, Analysis.user_id == user_id)
        if with_regions:
            q = q.options(selectinload(Analysis.regions), selectinload(Analysis.area))
        return db.execute(q).scalar_one_or_none()

    @staticmethod
    def list_for_user(db, user_id: int, *, limit: int = 50, offset: int = 0,
                      status: str | None = None) -> list[Analysis]:
        q = select(Analysis).where(Analysis.user_id == user_id).options(selectinload(Analysis.area))
        if status == "running":
            q = q.where(Analysis.status.in_(ACTIVE_STATUSES))
        elif status:
            q = q.where(Analysis.status == status.upper())
        q = q.order_by(Analysis.created_at.desc(), Analysis.id.desc()).limit(limit).offset(offset)
        return list(db.execute(q).scalars())

    @staticmethod
    def count_active_for_user(db, user_id: int) -> int:
        q = select(func.count()).select_from(Analysis).where(
            Analysis.user_id == user_id, Analysis.status.in_(ACTIVE_STATUSES)
        )
        return int(db.execute(q).scalar_one())

    @staticmethod
    def delete_finished(db, analysis: Analysis) -> bool:
        """Delete an analysis that is not being processed: finished, failed or
        still waiting in the queue. The status check is part of the DELETE, so
        a worker can never be processing a row that disappears under it.
        Returns False if the analysis is running (or already gone)."""
        area_id = analysis.area_id
        res = db.execute(
            delete(Analysis)
            .where(Analysis.id == analysis.id, Analysis.status.not_in(RUNNING_STATUSES))
            .execution_options(synchronize_session=False)
        )
        if res.rowcount != 1:
            db.rollback()
            return False
        db.execute(delete(ChangeRegion).where(ChangeRegion.analysis_id == analysis.id))
        # Each analysis normally gets its own area; drop it unless a retry still uses it.
        still_used = db.execute(
            select(func.count()).select_from(Analysis).where(Analysis.area_id == area_id)
        ).scalar_one()
        if not still_used:
            db.execute(delete(AreaOfInterest).where(AreaOfInterest.id == area_id))
        db.commit()
        db.expunge(analysis)
        return True

    # ---- pipeline updates ------------------------------------------------------
    @staticmethod
    def update_status(db, analysis: Analysis, *, status=None, stage=None, progress=None) -> Analysis:
        _assert_owner(db, analysis)
        if status is not None:
            analysis.status = status
        if stage is not None:
            analysis.stage = stage
        if progress is not None:
            analysis.progress = progress
        analysis.heartbeat_at = utcnow()
        db.commit()
        return analysis

    @staticmethod
    def set_scenes(db, analysis: Analysis, before, after) -> Analysis:
        analysis.before_scene_id = before.scene_id
        analysis.after_scene_id = after.scene_id
        analysis.before_scene_date = before.datetime
        analysis.after_scene_date = after.datetime
        db.commit()
        return analysis

    @staticmethod
    def complete(db, analysis: Analysis, *, change_summary, spectral, explanation, report_markdown,
                 models, regions, images_ready: bool = False) -> Analysis:
        """Persist all results and flip to COMPLETED in ONE transaction, so a
        crash can never leave a 'completed' analysis with half its results."""
        _assert_owner(db, analysis)
        analysis.images_ready = images_ready
        analysis.change_summary = json.dumps(change_summary)
        analysis.spectral = json.dumps(spectral)
        analysis.explanation = json.dumps(explanation)
        analysis.report_markdown = report_markdown
        analysis.models = json.dumps(models)
        analysis.regions.clear()
        for r in regions:
            analysis.regions.append(
                ChangeRegion(
                    region_uid=r["region_id"],
                    area_m2=r["area_m2"],
                    change_score=r["change_score"],
                    classification=r.get("classification"),
                    geometry=json.dumps(r["geometry"]),
                    bbox=json.dumps(r["bbox"]),
                )
            )
        analysis.completed_at = utcnow().isoformat()
        analysis.status = "COMPLETED"
        analysis.stage = "Complete"
        analysis.progress = 100
        analysis.error_code = None
        analysis.error_message = None
        analysis.heartbeat_at = utcnow()
        db.commit()
        return analysis

    @staticmethod
    def fail(db, analysis: Analysis, code: str, message: str) -> Analysis:
        _assert_owner(db, analysis)
        analysis.status = "FAILED"
        analysis.stage = "Failed"
        analysis.error_code = code
        analysis.error_message = message[:2000]
        analysis.completed_at = utcnow().isoformat()
        db.commit()
        return analysis

    # ---- job queue ---------------------------------------------------------------
    @staticmethod
    def claim_next(db, worker_id: str) -> int | None:
        """Atomically claim the oldest QUEUED analysis. Safe with several
        workers or processes: the conditional UPDATE only succeeds for one."""
        candidates = db.execute(
            select(Analysis.id)
            .where(Analysis.status == "QUEUED")
            .order_by(Analysis.created_at, Analysis.id)
            .limit(5)
        ).scalars().all()
        now = utcnow()
        for analysis_id in candidates:
            res = db.execute(
                update(Analysis)
                .where(Analysis.id == analysis_id, Analysis.status == "QUEUED")
                .values(
                    status="DOWNLOADING",
                    stage="Starting",
                    progress=5,
                    worker_id=worker_id,
                    claimed_at=now,
                    heartbeat_at=now,
                    started_at=now.isoformat(),
                    attempts=Analysis.attempts + 1,
                )
            )
            db.commit()
            if res.rowcount == 1:
                return analysis_id
        return None

    @staticmethod
    def heartbeat(db, analysis_id: int, worker_id: str) -> None:
        db.execute(
            update(Analysis)
            .where(Analysis.id == analysis_id, Analysis.worker_id == worker_id,
                   Analysis.status.in_(RUNNING_STATUSES))
            .values(heartbeat_at=utcnow())
        )
        db.commit()

    @staticmethod
    def release(db, analysis_id: int, worker_id: str) -> bool:
        """Hand a running job back to the queue when this worker shuts down
        cleanly (redeploy, free-tier sleep). The attempt is not counted, so
        planned restarts never use up a job's retries. Returns True if released."""
        res = db.execute(
            update(Analysis)
            .where(Analysis.id == analysis_id, Analysis.worker_id == worker_id,
                   Analysis.status.in_(RUNNING_STATUSES))
            .values(status="QUEUED", stage="Re-queued after server restart", progress=0,
                    worker_id=None, heartbeat_at=None,
                    attempts=case((Analysis.attempts > 0, Analysis.attempts - 1), else_=0))
        )
        db.commit()
        return res.rowcount == 1

    @staticmethod
    def recover_stale(db, stale_seconds: float, max_attempts: int) -> tuple[int, int]:
        """Re-queue (or fail) running analyses whose worker stopped sending
        heartbeats, e.g. after a crash or redeploy. Returns (requeued, failed)."""
        cutoff = utcnow() - timedelta(seconds=stale_seconds)
        stale = db.execute(
            select(Analysis).where(
                Analysis.status.in_(RUNNING_STATUSES),
                or_(Analysis.heartbeat_at.is_(None), Analysis.heartbeat_at < cutoff),
            )
        ).scalars().all()
        requeued = failed = 0
        for a in stale:
            hb = _as_aware(a.heartbeat_at)
            if hb is not None and hb >= cutoff:
                continue
            if (a.attempts or 0) < max_attempts:
                a.status, a.stage, a.progress, a.worker_id = "QUEUED", "Re-queued after worker restart", 0, None
                requeued += 1
            else:
                a.status, a.stage = "FAILED", "Failed"
                a.error_code = "WORKER_LOST"
                a.error_message = "The analysis was interrupted repeatedly and was stopped. Please retry."
                a.completed_at = utcnow().isoformat()
                failed += 1
        db.commit()
        return requeued, failed
