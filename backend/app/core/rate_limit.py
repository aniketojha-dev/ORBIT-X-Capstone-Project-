"""Small in-memory sliding-window rate limiter.

Good enough for a single-instance deployment (the free-hosting target).
For several instances, swap the store for Redis behind the same interface.
"""
import threading
import time
from collections import defaultdict, deque

from fastapi import Request

from app.core.errors import RateLimitedError


def parse_rule(rule: str) -> tuple[int, float]:
    """'10/60' -> (10 requests, 60 seconds)."""
    count, window = rule.split("/")
    return int(count), float(window)


class RateLimiter:
    def __init__(self) -> None:
        self._hits: dict[str, deque] = defaultdict(deque)
        self._lock = threading.Lock()

    def hit(self, key: str, rule: str) -> None:
        limit, window = parse_rule(rule)
        now = time.monotonic()
        with self._lock:
            q = self._hits[key]
            while q and now - q[0] > window:
                q.popleft()
            if len(q) >= limit:
                retry = int(window - (now - q[0])) + 1
                raise RateLimitedError(f"Too many requests. Try again in {retry} s.", data={"retry_after": retry})
            q.append(now)
            if len(self._hits) > 50_000:  # bound memory under abuse
                self._hits.clear()

    def reset(self) -> None:
        with self._lock:
            self._hits.clear()


limiter = RateLimiter()


def client_ip(request: Request) -> str:
    # Run uvicorn with --proxy-headers behind a reverse proxy so this is the real client.
    return request.client.host if request.client else "unknown"
