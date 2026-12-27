"""Authentication routes: register, login, current user."""
from fastapi import APIRouter, Depends, Request
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.core.config import settings
from app.core.database import get_db
from app.core.errors import ConflictError, UnauthorizedError
from app.core.rate_limit import client_ip, limiter
from app.core.security import create_access_token, hash_password, verify_password
from app.models.User import User
from app.repositories.user_repo import UserRepository
from app.schemas.auth import LoginRequest, RegisterRequest, TokenOut, UserOut

router = APIRouter(prefix="/auth", tags=["auth"])


def _token_out(user: User) -> TokenOut:
    return TokenOut(
        access_token=create_access_token(user.id),
        expires_in=settings.access_token_expire_minutes * 60,
        user=UserOut(id=user.id, email=user.email, name=user.name),
    )


@router.post("/register", response_model=TokenOut)
def register(body: RegisterRequest, request: Request, db: Session = Depends(get_db)):
    limiter.hit(f"register:{client_ip(request)}", settings.rate_limit_register)
    if UserRepository.get_by_email(db, body.email):
        raise ConflictError("An account with this email already exists.", "EMAIL_TAKEN")
    try:
        user = UserRepository.create(
            db, email=body.email.lower(), name=body.name.strip(), password_hash=hash_password(body.password)
        )
    except IntegrityError as exc:  # concurrent registration with the same email
        db.rollback()
        raise ConflictError("An account with this email already exists.", "EMAIL_TAKEN") from exc
    return _token_out(user)


@router.post("/login", response_model=TokenOut)
def login(body: LoginRequest, request: Request, db: Session = Depends(get_db)):
    limiter.hit(f"login:{client_ip(request)}", settings.rate_limit_login)
    limiter.hit(f"login-email:{body.email.lower()}", settings.rate_limit_login)
    user = UserRepository.get_by_email(db, body.email)
    if not verify_password(body.password, user.password_hash if user else None):
        raise UnauthorizedError("Invalid email or password", "INVALID_CREDENTIALS")
    return _token_out(user)


@router.get("/me", response_model=UserOut)
def me(user: User = Depends(get_current_user)):
    return UserOut(id=user.id, email=user.email, name=user.name)
