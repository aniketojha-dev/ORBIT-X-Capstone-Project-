"""Object storage for generated analysis images.

Two interchangeable backends:

- ``LocalStorage``: files under ``ANALYSIS_OUTPUT_DIR``. Default for local runs.
- ``SupabaseStorage``: a private bucket in Supabase Storage (free tier). Used
  in production because free hosts (Render, Koyeb, ...) wipe
  their local disk on every restart.

Images are always served through the API (which checks ownership), so the
bucket stays private and the service key never leaves the server.
"""
from __future__ import annotations

import logging
import re
import threading
import time
from functools import lru_cache
from pathlib import Path

import httpx

from app.core.config import settings

log = logging.getLogger("orbitx.storage")

# Keys look like "OX-2026-ABCD1234/overlay.png": no traversal, no surprises.
_KEY_RE = re.compile(r"^[A-Za-z0-9._-]+(/[A-Za-z0-9._-]+)*$")


class StorageError(RuntimeError):
    pass


def _check_key(key: str) -> str:
    if not _KEY_RE.match(key) or ".." in key.split("/"):
        raise StorageError(f"invalid storage key: {key!r}")
    return key


class Storage:
    name = "base"

    def put(self, key: str, data: bytes, content_type: str = "application/octet-stream") -> None:
        raise NotImplementedError

    def get(self, key: str) -> bytes | None:
        """Return the object's bytes, or None if it does not exist."""
        raise NotImplementedError

    def delete(self, keys: list[str]) -> None:
        """Remove objects. Keys that do not exist are ignored."""
        raise NotImplementedError

    def status(self) -> dict:
        return {"backend": self.name}


class LocalStorage(Storage):
    name = "local"

    def __init__(self, root: str | Path):
        self.root = Path(root).resolve()

    def _path(self, key: str) -> Path:
        path = (self.root / _check_key(key)).resolve()
        if self.root not in path.parents:
            raise StorageError(f"invalid storage key: {key!r}")
        return path

    def put(self, key: str, data: bytes, content_type: str = "application/octet-stream") -> None:
        path = self._path(key)
        path.parent.mkdir(parents=True, exist_ok=True)
        tmp = path.with_suffix(path.suffix + ".tmp")
        tmp.write_bytes(data)
        tmp.replace(path)  # atomic: readers never see a half-written file

    def get(self, key: str) -> bytes | None:
        try:
            path = self._path(key)
        except StorageError:
            return None
        return path.read_bytes() if path.is_file() else None

    def delete(self, keys: list[str]) -> None:
        for key in keys:
            path = self._path(key)
            path.unlink(missing_ok=True)
            # Drop the analysis folder once it is empty.
            try:
                path.parent.rmdir()
            except OSError:
                pass


class SupabaseStorage(Storage):
    """Minimal client for the Supabase Storage REST API (no extra dependency)."""

    name = "supabase"

    def __init__(self, url: str, service_key: str, bucket: str, timeout: float = 30.0,
                 transport: httpx.BaseTransport | None = None):
        self.base = url.rstrip("/") + "/storage/v1"
        self.bucket = bucket
        # Legacy service_role keys are JWTs and go in both headers. The newer
        # "sb_secret_..." keys are not JWTs: the gateway accepts them only in
        # `apikey` and rejects them as a Bearer token.
        headers = {"apikey": service_key}
        if service_key.startswith("eyJ"):
            headers["Authorization"] = f"Bearer {service_key}"
        self._client = httpx.Client(timeout=timeout, headers=headers, transport=transport)
        self._bucket_ready = False
        self._lock = threading.Lock()

    def _ensure_bucket(self) -> None:
        if self._bucket_ready:
            return
        with self._lock:
            if self._bucket_ready:
                return
            r = self._send("GET", f"{self.base}/bucket/{self.bucket}")
            if r.status_code == 200:
                self._bucket_ready = True
                return
            r = self._client.post(
                f"{self.base}/bucket",
                json={"id": self.bucket, "name": self.bucket, "public": False},
            )
            # 409 / "already exists" just means another process created it first.
            if r.status_code in (200, 201) or "exist" in r.text.lower():
                log.info("supabase bucket %s ready", self.bucket)
                self._bucket_ready = True
                return
            raise StorageError(f"could not create bucket {self.bucket}: {r.status_code} {r.text[:200]}")

    def _send(self, method: str, url: str, **kwargs) -> httpx.Response:
        """One request, retried twice on network errors and 5xx/429, so a
        brief Supabase hiccup does not fail a whole analysis."""
        for attempt in range(3):
            try:
                r = self._client.request(method, url, **kwargs)
            except httpx.HTTPError as exc:
                if attempt == 2:
                    raise StorageError(f"storage unreachable: {type(exc).__name__}") from exc
            else:
                if r.status_code not in (429, 500, 502, 503, 504) or attempt == 2:
                    return r
            time.sleep(0.5 * 2 ** attempt)
        raise AssertionError("unreachable")

    def put(self, key: str, data: bytes, content_type: str = "application/octet-stream") -> None:
        self._ensure_bucket()
        r = self._send(
            "POST",
            f"{self.base}/object/{self.bucket}/{_check_key(key)}",
            content=data,
            headers={"Content-Type": content_type, "x-upsert": "true", "Cache-Control": "max-age=86400"},
        )
        if r.status_code not in (200, 201):
            raise StorageError(f"upload of {key} failed: {r.status_code} {r.text[:200]}")

    def get(self, key: str) -> bytes | None:
        try:
            _check_key(key)
        except StorageError:
            return None
        r = self._send("GET", f"{self.base}/object/authenticated/{self.bucket}/{key}")
        if r.status_code == 200:
            return r.content
        if r.status_code in (400, 404):  # Supabase answers 400 "not found" for missing objects
            return None
        raise StorageError(f"download of {key} failed: {r.status_code} {r.text[:200]}")

    def delete(self, keys: list[str]) -> None:
        if not keys:
            return
        for key in keys:
            _check_key(key)
        # Supabase removes several objects in one call; missing ones are skipped.
        r = self._send("DELETE", f"{self.base}/object/{self.bucket}", json={"prefixes": keys})
        if r.status_code not in (200, 204, 404):
            raise StorageError(f"delete failed: {r.status_code} {r.text[:200]}")

    def status(self) -> dict:
        return {"backend": self.name, "bucket": self.bucket}


@lru_cache
def get_storage() -> Storage:
    if settings.resolved_storage_backend == "supabase":
        if not (settings.supabase_url and settings.supabase_service_key):
            raise StorageError("STORAGE_BACKEND=supabase needs SUPABASE_URL and SUPABASE_SERVICE_KEY")
        return SupabaseStorage(settings.supabase_url, settings.supabase_service_key, settings.supabase_bucket)
    return LocalStorage(settings.analysis_output_dir)
