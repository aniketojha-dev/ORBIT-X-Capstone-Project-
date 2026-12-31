"""Deployment features: object storage backends and the public demo account."""
import httpx
import pytest

from app.core.config import settings
from app.core.database import SessionLocal
from app.core.storage import LocalStorage, StorageError, SupabaseStorage
from app.models.analysis import Analysis
from app.services import demo_service

API = "/api/v1"


# ---- storage -------------------------------------------------------------------------
def test_local_storage_round_trip_and_rejects_traversal(tmp_path):
    store = LocalStorage(tmp_path)
    store.put("OX-1/overlay.png", b"png-bytes", "image/png")
    assert store.get("OX-1/overlay.png") == b"png-bytes"
    assert store.get("OX-1/missing.png") is None
    assert store.get("../secret") is None
    with pytest.raises(StorageError):
        store.put("../escape.png", b"x")


def test_supabase_storage_uses_private_bucket_and_service_key():
    objects: dict[str, bytes] = {}
    calls: list[tuple[str, str]] = []

    def handler(request: httpx.Request) -> httpx.Response:
        assert request.headers["authorization"] == "Bearer eyJ-service-key"
        assert request.headers["apikey"] == "eyJ-service-key"
        path = request.url.path
        calls.append((request.method, path))
        if path == "/storage/v1/bucket/outputs":
            return httpx.Response(404, json={"error": "not found"})
        if path == "/storage/v1/bucket":
            assert request.read() == b'{"id":"outputs","name":"outputs","public":false}'
            return httpx.Response(200, json={"name": "outputs"})
        if request.method == "POST" and path.startswith("/storage/v1/object/outputs/"):
            assert request.headers["x-upsert"] == "true"
            objects[path.removeprefix("/storage/v1/object/outputs/")] = request.read()
            return httpx.Response(200, json={"Key": path})
        if request.method == "GET" and path.startswith("/storage/v1/object/authenticated/outputs/"):
            key = path.removeprefix("/storage/v1/object/authenticated/outputs/")
            if key in objects:
                return httpx.Response(200, content=objects[key])
            return httpx.Response(400, json={"error": "not_found"})
        return httpx.Response(500)

    store = SupabaseStorage("https://proj.supabase.co/", "eyJ-service-key", "outputs",
                            transport=httpx.MockTransport(handler))
    store.put("OX-1/mask.png", b"abc", "image/png")
    store.put("OX-1/after.png", b"def", "image/png")
    assert store.get("OX-1/mask.png") == b"abc"
    assert store.get("OX-1/nope.png") is None
    # bucket is created once, privately
    assert calls.count(("POST", "/storage/v1/bucket")) == 1


def test_supabase_new_secret_keys_are_sent_only_as_apikey():
    seen = {}

    def handler(request: httpx.Request) -> httpx.Response:
        seen.update(request.headers)
        return httpx.Response(200, content=b"img")

    store = SupabaseStorage("https://proj.supabase.co", "sb_secret_abc", "outputs",
                            transport=httpx.MockTransport(handler))
    assert store.get("OX-1/mask.png") == b"img"
    assert seen["apikey"] == "sb_secret_abc" and "authorization" not in seen


def test_supabase_storage_raises_on_server_error():
    store = SupabaseStorage("https://proj.supabase.co", "k", "outputs",
                            transport=httpx.MockTransport(lambda r: httpx.Response(500, text="down")))
    with pytest.raises(StorageError):
        store.get("OX-1/mask.png")


# ---- demo ----------------------------------------------------------------------------
def test_demo_endpoint_is_off_by_default(client):
    r = client.post(f"{API}/auth/demo")
    assert r.status_code == 404 and r.json()["error"]["code"] == "DEMO_DISABLED"


def test_demo_login_seed_and_lockdown(client, monkeypatch):
    monkeypatch.setattr(settings, "demo_enabled", True)
    monkeypatch.setattr(settings, "demo_email", "demo-test@orbitx.dev")

    r = client.post(f"{API}/auth/demo")
    assert r.status_code == 200, r.text
    headers = {"Authorization": f"Bearer {r.json()['access_token']}"}
    me = client.get(f"{API}/auth/me", headers=headers).json()
    assert me["email"] == "demo-test@orbitx.dev" and me["is_demo"] is True

    db = SessionLocal()
    try:
        uid = demo_service.seed_demo(db)
        assert uid is not None
        assert demo_service.seed_demo(db) is None  # already has a queued analysis
        a = db.query(Analysis).filter_by(analysis_uid=uid).one()
        assert a.status == "QUEUED" and a.area.name == demo_service.DEMO_AREA_NAME
    finally:
        db.close()

    # the seeded analysis is visible to demo visitors
    listed = client.get(f"{API}/analyses", headers=headers).json()
    assert any(x["analysis_id"] == uid for x in listed)

    # nobody can log in to, or register, the demo account with a password
    r = client.post(f"{API}/auth/login", json={"email": "demo-test@orbitx.dev", "password": "anything-123"})
    assert r.status_code == 401
    r = client.post(f"{API}/auth/register",
                    json={"email": "demo-test@orbitx.dev", "name": "X", "password": "secret-pass-1"})
    assert r.status_code == 409


def test_demo_sign_in_is_rate_limited(client, monkeypatch):
    monkeypatch.setattr(settings, "demo_enabled", True)
    monkeypatch.setattr(settings, "demo_email", "demo-rl@orbitx.dev")
    monkeypatch.setattr(settings, "rate_limit_demo", "2/60")
    assert client.post(f"{API}/auth/demo").status_code == 200
    assert client.post(f"{API}/auth/demo").status_code == 200
    assert client.post(f"{API}/auth/demo").status_code == 429


def test_health_reports_storage_backend(client):
    body = client.get(f"{API}/health").json()
    assert body["storage"] == "local" and body["demo"] is False


def test_supabase_delete_removes_objects_in_one_call():
    import json as _json
    calls = []

    def handler(request):
        calls.append((request.method, request.url.path, _json.loads(request.content or b"null")))
        return httpx.Response(200, json=[])

    store = SupabaseStorage("https://proj.supabase.co", "sb_secret_abc", "outputs",
                            transport=httpx.MockTransport(handler))
    store.delete(["OX-1/before.png", "OX-1/overlay.png"])
    assert calls == [("DELETE", "/storage/v1/object/outputs",
                      {"prefixes": ["OX-1/before.png", "OX-1/overlay.png"]})]
    with pytest.raises(StorageError):
        store.delete(["../escape.png"])


def test_production_refuses_a_weak_or_default_secret():
    import pytest

    from app.core.config import Settings

    for weak in ("change-me-in-production", "short-secret"):
        with pytest.raises(ValueError, match="SECRET_KEY"):
            Settings(app_env="production", secret_key=weak, _env_file=None)
    ok = Settings(app_env="production", secret_key="x" * 40, _env_file=None)
    assert ok.is_production
