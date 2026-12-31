"""Account security: change password, sign out everywhere, delete account."""
import jwt

from app.core.config import settings
from app.core.database import SessionLocal
from app.models.Analysis import Analysis
from app.models.User import User
from tests.conftest import make_area, register

API = "/api/v1"
PW = "secret-pass-1"


def _auth(token):
    return {"Authorization": f"Bearer {token}"}


def _queue_analysis(client, headers):
    pid, area_id = make_area(client, headers)
    body = {"area_id": area_id, "before_date": "2024-01-15", "after_date": "2024-06-15"}
    r = client.post(f"{API}/projects/{pid}/analyses", json=body, headers=headers)
    assert r.status_code in (200, 201, 202), r.text
    return r.json()["analysis_id"]


def test_change_password_signs_out_other_sessions(client):
    old, email = register(client)
    other = _auth(client.post(f"{API}/auth/login", json={"email": email, "password": PW}).json()["access_token"])

    r = client.post(f"{API}/auth/change-password", json={"current_password": PW, "new_password": "new-pass-22"}, headers=old)
    assert r.status_code == 200, r.text
    fresh = _auth(r.json()["access_token"])

    assert client.get(f"{API}/auth/me", headers=fresh).status_code == 200
    for stale in (old, other):
        r = client.get(f"{API}/auth/me", headers=stale)
        assert r.status_code == 401 and r.json()["error"]["code"] == "TOKEN_REVOKED"
    assert client.post(f"{API}/auth/login", json={"email": email, "password": PW}).status_code == 401
    assert client.post(f"{API}/auth/login", json={"email": email, "password": "new-pass-22"}).status_code == 200


def test_change_password_needs_current_password_and_rules(client):
    headers, _ = register(client)
    r = client.post(f"{API}/auth/change-password", json={"current_password": "wrong-1", "new_password": "new-pass-22"}, headers=headers)
    assert r.status_code == 403 and r.json()["error"]["code"] == "WRONG_PASSWORD"
    r = client.post(f"{API}/auth/change-password", json={"current_password": PW, "new_password": "abcdefgh"}, headers=headers)
    assert r.status_code == 422
    # A wrong password must not sign the user out of this device.
    assert client.get(f"{API}/auth/me", headers=headers).status_code == 200


def test_logout_all_revokes_every_token(client):
    headers, email = register(client)
    other = _auth(client.post(f"{API}/auth/login", json={"email": email, "password": PW}).json()["access_token"])
    assert client.post(f"{API}/auth/logout-all", headers=headers).status_code == 204
    for h in (headers, other):
        assert client.get(f"{API}/auth/me", headers=h).status_code == 401
    assert client.post(f"{API}/auth/login", json={"email": email, "password": PW}).status_code == 200


def test_tokens_from_before_versions_still_work(client):
    headers, _ = register(client)
    token = headers["Authorization"].split()[1]
    payload = jwt.decode(token, settings.secret_key, algorithms=[settings.algorithm])
    payload.pop("ver")
    legacy = jwt.encode(payload, settings.secret_key, algorithm=settings.algorithm)
    assert client.get(f"{API}/auth/me", headers=_auth(legacy)).status_code == 200


def test_delete_account_removes_everything(client):
    headers, email = register(client)
    uid = _queue_analysis(client, headers)
    keep, _ = register(client)
    kept_uid = _queue_analysis(client, keep)

    r = client.request("DELETE", f"{API}/auth/me", json={"password": "wrong-1"}, headers=headers)
    assert r.status_code == 403 and r.json()["error"]["code"] == "WRONG_PASSWORD"
    r = client.request("DELETE", f"{API}/auth/me", json={"password": PW}, headers=headers)
    assert r.status_code == 204, r.text

    assert client.get(f"{API}/auth/me", headers=headers).status_code == 401
    assert client.post(f"{API}/auth/login", json={"email": email, "password": PW}).status_code == 401
    db = SessionLocal()
    try:
        assert db.query(User).filter(User.email == email).first() is None
        assert db.query(Analysis).filter(Analysis.analysis_uid == uid).first() is None
        assert db.query(Analysis).filter(Analysis.analysis_uid == kept_uid).first() is not None
    finally:
        db.close()
    # The email can be registered again.
    register(client, email=email)
    assert client.delete(f"{API}/analyses/{kept_uid}", headers=keep).status_code == 204  # leave no queued jobs


def test_delete_account_refused_while_analysis_runs(client):
    headers, email = register(client)
    uid = _queue_analysis(client, headers)
    db = SessionLocal()
    try:
        db.query(Analysis).filter(Analysis.analysis_uid == uid).update({"status": "DOWNLOADING"})
        db.commit()
    finally:
        db.close()
    r = client.request("DELETE", f"{API}/auth/me", json={"password": PW}, headers=headers)
    assert r.status_code == 409 and r.json()["error"]["code"] == "ANALYSIS_RUNNING"
    assert client.get(f"{API}/analyses/{uid}", headers=headers).status_code == 200
    assert client.get(f"{API}/auth/me", headers=headers).status_code == 200
    # Once it has finished, the account can go.
    db = SessionLocal()
    try:
        db.query(Analysis).filter(Analysis.analysis_uid == uid).update({"status": "FAILED"})
        db.commit()
    finally:
        db.close()
    r = client.request("DELETE", f"{API}/auth/me", json={"password": PW}, headers=headers)
    assert r.status_code == 204


def test_demo_account_cannot_change_security(client, monkeypatch):
    monkeypatch.setattr(settings, "demo_enabled", True)
    demo = _auth(client.post(f"{API}/auth/demo").json()["access_token"])
    calls = [
        ("POST", "/auth/change-password", {"current_password": "x", "new_password": "new-pass-22"}),
        ("POST", "/auth/logout-all", None),
        ("DELETE", "/auth/me", {"password": "x"}),
    ]
    for method, path, body in calls:
        r = client.request(method, f"{API}{path}", json=body, headers=demo)
        assert r.status_code == 403 and r.json()["error"]["code"] == "DEMO_READ_ONLY", (path, r.text)
    assert client.get(f"{API}/auth/me", headers=demo).status_code == 200
