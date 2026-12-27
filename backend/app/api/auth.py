"""Authentication routes: register, login, current user."""
from fastapi import APIRouter, Depends, Request
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.core.config import settings
from app.core.database import get_db
from app.core.errors import ConflictError, NotFoundError, UnauthorizedError
from app.core.rate_limit import client_ip, limiter
from app.core.security import create_access_token, hash_password, verify_password
from app.models.User import User
from app.repositories.user_repo import UserRepository
from app.schemas.auth import LoginRequest, RegisterRequest, TokenOut, UserOut

router = APIRouter(prefix="/auth", tags=["auth"])


def _user_out(user: User) -> UserOut:
    is_demo = settings.demo_enabled and user.email.lower() == settings.demo_email.lower()
    return UserOut(id=user.id, email=user.email, name=user.name, is_demo=is_demo)


def _token_out(user: User) -> TokenOut:
    return TokenOut(
        access_token=create_access_token(user.id),
        expires_in=settings.access_token_expire_minutes * 60,
        user=_user_out(user),
    )


@router.post("/register", response_model=TokenOut)
def register(body: RegisterRequest, request: Request, db: Session = Depends(get_db)):
    limiter.hit(f"register:{client_ip(request)}", settings.rate_limit_register)
    if body.email.lower() == settings.demo_email.lower() or UserRepository.get_by_email(db, body.email):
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


@router.post("/demo", response_model=TokenOut)
def demo_login(request: Request, db: Session = Depends(get_db)):
    """Sign in to the shared public demo account (only when DEMO_ENABLED)."""
    if not settings.demo_enabled:
        raise NotFoundError("The demo is not enabled on this server.", "DEMO_DISABLED")
    limiter.hit(f"demo:{client_ip(request)}", settings.rate_limit_demo)
    from app.services.demo_service import get_or_create_demo_user

    return _token_out(get_or_create_demo_user(db))


@router.get("/me", response_model=UserOut)
def me(user: User = Depends(get_current_user)):
    return _user_out(user)
