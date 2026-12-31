from datetime import datetime, timedelta, timezone

import bcrypt
import jwt

from app.core.config import settings

# A valid hash to compare against when the user does not exist, so failed
# logins take the same time whether or not the email is registered.
_DUMMY_HASH = bcrypt.hashpw(b"orbitx-timing-guard", bcrypt.gensalt()).decode()


def hash_password(password: str) -> str:
    return bcrypt.hashpw(password.encode("utf-8"), bcrypt.gensalt()).decode("utf-8")


def verify_password(plain: str, hashed: str | None) -> bool:
    try:
        return bcrypt.checkpw(plain.encode("utf-8"), (hashed or _DUMMY_HASH).encode("utf-8")) and hashed is not None
    except ValueError:
        return False


def create_access_token(user_id: int, version: int = 0) -> str:
    now = datetime.now(timezone.utc)
    payload = {
        "sub": str(user_id),
        "ver": version,
        "iat": now,
        "exp": now + timedelta(minutes=settings.access_token_expire_minutes),
        "type": "access",
    }
    return jwt.encode(payload, settings.secret_key, algorithm=settings.algorithm)


def decode_access_token(token: str) -> tuple[int, int] | None:
    """Return (user_id, token_version), or None if the token is invalid.
    Tokens issued before versions existed count as version 0."""
    try:
        payload = jwt.decode(
            token, settings.secret_key, algorithms=[settings.algorithm], options={"require": ["exp", "sub"]}
        )
        if payload.get("type", "access") != "access":
            return None
        return int(payload["sub"]), int(payload.get("ver", 0))
    except (jwt.PyJWTError, ValueError, TypeError, KeyError):
        return None
