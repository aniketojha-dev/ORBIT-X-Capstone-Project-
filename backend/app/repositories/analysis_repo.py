import json
import uuid
from datetime import datetime, timezone

from app.models.Analysis import Analysis, ChangeRegion
from app.models.Project import Project
from app.models.User import User


def next_analysis_uid() -> str:
    return f"OX-{datetime.now().year}-{str(uuid.uuid4().hex)[:6].upper()}"


class AnalysisRepository:
    @staticmethod
    def create(
        db,
        *,
        user_id: int,
        project_id: int,
        area_id: int,
        before_date: str,
        after_date: str,
        max_cloud_cover: float,
        source: str,
    ) -> Analysis:
        analysis = Analysis(
            analysis_uid=next_analysis_uid(),
            user_id=user_id,
            project_id=project_id,
            area_id=area_id,
            before_date=before_date,
            after_date=after_date,
            max_cloud_cover=max_cloud_cover,
            source=source,
            status="QUEUED",
            models=json.dumps([]),
        )
        db.add(analysis)
        db.commit()
        db.refresh(analysis)
        return analysis

    @staticmethod
    def get_for_user(db, user_id: int, analysis_id: int) -> Analysis | None:
        return (
            db.query(Analysis)
            .filter(Analysis.id == analysis_id, Analysis.user_id == user_id)
            .first()
        )

    @staticmethod
    def get_by_uid(db, user_id: int, analysis_uid: str) -> Analysis | None:
        return (
            db.query(Analysis)
            .filter(Analysis.analysis_uid == analysis_uid, Analysis.user_id == user_id)
            .first()
        )

    @staticmethod
    def list_for_user(db, user_id: int) -> list[Analysis]:
        return (
            db.query(Analysis)
            .filter(Analysis.user_id == user_id)
            .order_by(Analysis.created_at.desc())
            .all()
        )

    @staticmethod
    def update_status(
        db,
        analysis: Analysis,
        *,
        status: str | None = None,
        stage: str | None = None,
        progress: int | None = None,
        error_code: str | None = None,
        error_message: str | None = None,
    ) -> Analysis:
        if status is not None:
            analysis.status = status
        if stage is not None:
            analysis.stage = stage
        if progress is not None:
            analysis.progress = progress
        if error_code is not None:
            analysis.error_code = error_code
        if error_message is not None:
            analysis.error_message = error_message
        db.commit()
        db.refresh(analysis)
        return analysis

    @staticmethod
    def set_scenes(db, analysis: Analysis, before_scene_id: str, after_scene_id: str) -> Analysis:
        analysis.before_scene_id = before_scene_id
        analysis.after_scene_id = after_scene_id
        db.commit()
        db.refresh(analysis)
        return analysis

    @staticmethod
    def set_results(
        db,
        analysis: Analysis,
        *,
        change_summary: dict,
        spectral: dict,
        explanation: dict,
        report_markdown: str,
        models: list,
    ) -> Analysis:
        analysis.change_summary = json.dumps(change_summary)
        analysis.spectral = json.dumps(spectral)
        analysis.explanation = json.dumps(explanation)
        analysis.report_markdown = report_markdown
        analysis.models = json.dumps(models)
        analysis.started_at = analysis.started_at or datetime.now(timezone.utc).isoformat()
        analysis.completed_at = datetime.now(timezone.utc).isoformat()
        db.commit()
        db.refresh(analysis)
        return analysis

    @staticmethod
    def add_regions(db, analysis: Analysis, regions: list[dict]) -> None:
        for r in regions:
            db.add(
                ChangeRegion(
                    analysis_id=analysis.id,
                    region_uid=r["region_id"],
                    area_m2=r["area_m2"],
                    change_score=r["change_score"],
                    classification=r.get("classification"),
                    geometry=json.dumps(r["geometry"]),
                    bbox=json.dumps(r["bbox"]),
                )
            )
        db.commit()
