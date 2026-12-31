from app.models.user import User


class UserRepository:
    @staticmethod
    def create(db, email: str, name: str, password_hash: str) -> User:
        user = User(email=email, name=name, password_hash=password_hash)
        db.add(user)
        db.commit()
        db.refresh(user)
        return user

    @staticmethod
    def get_by_email(db, email: str) -> User | None:
        return db.query(User).filter(User.email == email.lower()).first()

    @staticmethod
    def get_by_id(db, user_id: int) -> User | None:
        return db.get(User, user_id)

    @staticmethod
    def bump_token_version(db, user: User) -> User:
        user.token_version = (user.token_version or 0) + 1
        db.commit()
        db.refresh(user)
        return user

    @staticmethod
    def delete_account(db, user: User) -> list[str] | None:
        """Delete a user and everything they own, in one transaction.

        Analyses are removed with a status check in the DELETE itself, so a
        worker can never be processing a row that disappears. If any analysis
        is still running, nothing is deleted and None is returned. Otherwise
        returns the deleted analyses' uids, so their images can be removed."""
        from sqlalchemy import delete, select

        from app.models.analysis import Analysis, ChangeRegion
        from app.models.area_of_interest import AreaOfInterest
        from app.models.project import Project
        from app.repositories.analysis_repo import RUNNING_STATUSES

        rows = db.execute(select(Analysis.id, Analysis.analysis_uid).where(Analysis.user_id == user.id)).all()
        ids = [r.id for r in rows]
        if ids:
            res = db.execute(
                delete(Analysis)
                .where(Analysis.id.in_(ids), Analysis.status.not_in(RUNNING_STATUSES))
                .execution_options(synchronize_session=False)
            )
            if res.rowcount != len(ids):
                db.rollback()
                return None
            db.execute(delete(ChangeRegion).where(ChangeRegion.analysis_id.in_(ids)))
        project_ids = select(Project.id).where(Project.user_id == user.id)
        db.execute(
            delete(AreaOfInterest)
            .where(AreaOfInterest.project_id.in_(project_ids))
            .execution_options(synchronize_session=False)
        )
        db.execute(delete(Project).where(Project.user_id == user.id).execution_options(synchronize_session=False))
        db.execute(delete(User).where(User.id == user.id).execution_options(synchronize_session=False))
        db.commit()
        db.expunge_all()
        return [r.analysis_uid for r in rows]
