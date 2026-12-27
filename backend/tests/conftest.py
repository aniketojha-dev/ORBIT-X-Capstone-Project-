"""Test configuration: isolated SQLite DB, no background worker, no network."""
import os
import tempfile
import uuid
from pathlib import Path

_TMP = Path(tempfile.mkdtemp(prefix="orbitx-tests-"))
os.environ["DATABASE_URL"] = f"sqlite:///{(_TMP / 'test.db').as_posix()}"
os.environ["ANALYSIS_OUTPUT_DIR"] = str(_TMP / "outputs")
os.environ["RUN_WORKER"] = "false"
os.environ["APP_ENV"] = "test"
os.environ["SECRET_KEY"] = "test-secret-key-that-is-long-enough-123456"

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from app.core.rate_limit import limiter  # noqa: E402
from app.main import app  # noqa: E402
from app.satellite import planetary_computer  # noqa: E402


@pytest.fixture(scope="session")
def client():
    with TestClient(app) as c:
        yield c


@pytest.fixture(autouse=True)
def _isolation(monkeypatch):
    limiter.reset()
    # Pretend the satellite catalogue is reachable; tests never hit the network.
    monkeypatch.setattr(
        planetary_computer, "provider_status", lambda force=False: {"reachable": True, "ready": True}
    )
    yield


def register(client, email=None, password="secret-pass-1"):
    email = email or f"user-{uuid.uuid4().hex[:8]}@example.com"
    r = client.post("/api/v1/auth/register", json={"email": email, "name": "Tester", "password": password})
    assert r.status_code == 200, r.text
    return {"Authorization": f"Bearer {r.json()['access_token']}"}, email


AOI = {
    "type": "Polygon",
    "coordinates": [[[78.45, 17.40], [78.47, 17.40], [78.47, 17.42], [78.45, 17.42], [78.45, 17.40]]],
}


def make_area(client, headers):
    pid = client.post("/api/v1/projects", json={"name": "P"}, headers=headers).json()["id"]
    r = client.post(f"/api/v1/projects/{pid}/areas", json={"name": "AOI", "geojson": AOI}, headers=headers)
    assert r.status_code == 200, r.text
    return pid, r.json()["id"]
