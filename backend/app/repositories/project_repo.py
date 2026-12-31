from app.models.project import Project


class ProjectRepository:
    @staticmethod
    def create(db, user_id: int, name: str) -> Project:
        project = Project(user_id=user_id, name=name)
        db.add(project)
        db.commit()
        db.refresh(project)
        return project

    @staticmethod
    def list_for_user(db, user_id: int) -> list[Project]:
        return (
            db.query(Project).filter(Project.user_id == user_id).order_by(Project.created_at.desc()).all()
        )

    @staticmethod
    def get_for_user(db, user_id: int, project_id: int) -> Project | None:
        return (
            db.query(Project)
            .filter(Project.id == project_id, Project.user_id == user_id)
            .first()
        )
