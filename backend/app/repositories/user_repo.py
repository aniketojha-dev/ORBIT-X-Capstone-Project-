from app.models.User import User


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
