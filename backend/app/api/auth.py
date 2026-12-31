"""Authentication routes: register, login, current user, account security."""
import logging

from fastapi import APIRouter, Depends, Request, Response
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.core.config import settings
from app.core.database import get_db
from app.core.errors import ConflictError, ForbiddenError, NotFoundError, UnauthorizedError
from app.core.rate_limit import client_ip, limiter
from app.core.security import create_access_token, hash_password, verify_password
from app.core.storage import StorageError, get_storage
from app.models.User import User
from app.repositories.user_repo import UserRepository
from app.schemas.auth import (
    ChangePasswordRequest,
    LoginRequest,
    PasswordConfirm,
    RegisterRequest,
    TokenOut,
    UserOut,
)

router = APIRouter(prefix="/auth", tags=["auth"])
log = logging.getLogger("orbitx.auth")

_IMAGE_NAMES = ("before.png", "after.png", "mask.png", "overlay.png")


def _is_demo(user: User) -> bool:
    return settings.demo_enabled and user.email.lower() == settings.demo_email.lower()


def _user_out(user: User) -> UserOut:
    return UserOut(id=user.id, email=user.email, name=user.name, is_demo=_is_demo(user))


def _forbid_demo(user: User) -> None:
    if user.email.lower() == settings.demo_email.lower():
        raise ForbiddenError("The shared demo account can't be changed. Create your own account.", "DEMO_READ_ONLY")


def _check_password(request: Request, user: User, password: str) -> None:
    limiter.hit(f"password:{user.id}", settings.rate_limit_login)
    limiter.hit(f"password-ip:{client_ip(request)}", settings.rate_limit_login)
    if not verify_password(password, user.password_hash):
        raise ForbiddenError("Your current password is not correct.", "WRONG_PASSWORD")


def _token_out(user: User) -> TokenOut:
    return TokenOut(
        access_token=create_access_token(user.id, user.token_version or 0),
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


@router.post("/change-password", response_model=TokenOut)
def change_password(
    body: ChangePasswordRequest, request: Request, user: User = Depends(get_current_user), db: Session = Depends(get_db)
):
    """Change the password and sign out every other session. Returns a fresh
    token, so the device that made the change stays signed in."""
    _forbid_demo(user)
    _check_password(request, user, body.current_password)
    user.password_hash = hash_password(body.new_password)
    return _token_out(UserRepository.bump_token_version(db, user))


@router.post("/logout-all", status_code=204)
def logout_all(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Sign out on every device, including this one."""
    _forbid_demo(user)
    UserRepository.bump_token_version(db, user)
    return Response(status_code=204)


@router.delete("/me", status_code=204)
def delete_account(
    body: PasswordConfirm, request: Request, user: User = Depends(get_current_user), db: Session = Depends(get_db)
):
    """Delete the account and everything in it. Needs the password."""
    _forbid_demo(user)
    _check_password(request, user, body.password)
    uids = UserRepository.delete_account(db, user)
    if uids is None:
        raise ConflictError(
            "One of your analyses is still running. Wait for it to finish, then delete your account.",
            "ANALYSIS_RUNNING",
        )
    keys = [f"{uid}/{name}" for uid in uids for name in _IMAGE_NAMES]
    if keys:
        try:
            get_storage().delete(keys)
        except StorageError as exc:
            log.warning("images of %s analyses from a deleted account were not removed: %s", len(uids), exc)
    return Response(status_code=204)
