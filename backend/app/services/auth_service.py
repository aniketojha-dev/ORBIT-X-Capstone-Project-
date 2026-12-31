from fastapi import Depends
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.errors import UnauthorizedError
from app.core.security import decode_access_token
from app.models.user import User
from app.repositories.user_repo import UserRepository

bearer_scheme = HTTPBearer(auto_error=False)


def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    db: Session = Depends(get_db),
) -> User:
    if credentials is None or not credentials.credentials:
        raise UnauthorizedError("Please sign in to continue.", "UNAUTHORIZED")
    decoded = decode_access_token(credentials.credentials)
    if decoded is None:
        raise UnauthorizedError("Your session has expired. Please sign in again.", "TOKEN_INVALID")
    user_id, version = decoded
    user = UserRepository.get_by_id(db, user_id)
    if user is None:
        raise UnauthorizedError("Your account no longer exists.", "TOKEN_INVALID")
    if version != (user.token_version or 0):
        raise UnauthorizedError("You were signed out. Please sign in again.", "TOKEN_REVOKED")
    return user
