"""Authentication routes: register + login."""
from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.errors import ConflictError, UnauthorizedError
from app.core.security import create_access_token, hash_password, verify_password
from app.repositories.user_repo import UserRepository
from app.schemas.auth import LoginRequest, RegisterRequest, TokenOut

router = APIRouter(prefix="/auth", tags=["auth"])


@router.post("/register", response_model=TokenOut)
def register(body: RegisterRequest, db: Session = Depends(get_db)):
    existing = UserRepository.get_by_email(db, body.email)
    if existing:
        raise ConflictError("Email already registered", "EMAIL_TAKEN")
    user = UserRepository.create(db, email=body.email.lower(), name=body.name,
                                 password_hash=hash_password(body.password))
    token = create_access_token(user.id)
    return TokenOut(access_token=token, user={"id": user.id, "email": user.email, "name": user.name})


@router.post("/login", response_model=TokenOut)
def login(body: LoginRequest, db: Session = Depends(get_db)):
    user = UserRepository.get_by_email(db, body.email)
    if not user or not verify_password(body.password, user.password_hash):
        raise UnauthorizedError("Invalid email or password", "INVALID_CREDENTIALS")
    token = create_access_token(user.id)
    return TokenOut(access_token=token, user={"id": user.id, "email": user.email, "name": user.name})
