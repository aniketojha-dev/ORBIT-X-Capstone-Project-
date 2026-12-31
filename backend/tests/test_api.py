from datetime import date, timedelta

from tests.conftest import make_area, register

API = "/api/v1"


def test_health(client):
    r = client.get(f"{API}/health")
    assert r.status_code == 200 and r.json()["database"] == "ok"
    assert "X-Request-ID" in r.headers
    assert r.headers["X-Frame-Options"] == "DENY"
    assert "default-src 'none'" in r.headers["Content-Security-Policy"]


def test_register_login_me(client):
    headers, email = register(client)
    assert client.get(f"{API}/auth/me", headers=headers).json()["email"] == email
    r = client.post(f"{API}/auth/login", json={"email": email.upper(), "password": "secret-pass-1"})
    assert r.status_code == 200 and r.json()["expires_in"] > 0


def test_duplicate_email_case_insensitive(client):
    _, email = register(client)
    r = client.post(f"{API}/auth/register", json={"email": email.upper(), "name": "x", "password": "secret-pass-1"})
    assert r.status_code == 409 and r.json()["error"]["code"] == "EMAIL_TAKEN"


def test_validation_errors_use_standard_shape(client):
    r = client.post(f"{API}/auth/register", json={"email": "a@b.co", "name": "t", "password": "123"})
    assert r.status_code == 422
    err = r.json()["error"]
    assert err["code"] == "VALIDATION_ERROR"
    assert err["message"] == "Password is too short."
    assert err["fields"][0]["field"] == "password"


def test_validation_messages_are_plain_english(client):
    r = client.post(f"{API}/auth/register", json={"email": "x@example.test", "name": "t", "password": "secret-pass-1"})
    assert r.status_code == 422
    assert r.json()["error"]["message"] == "Enter a valid email address."
    r = client.post(f"{API}/auth/register", json={"email": "w@b.co", "name": "t", "password": "abcdefgh"})
    msg = r.json()["error"]["message"]
    assert r.status_code == 422 and ":" not in msg.split()[0], msg


def test_weak_password_rejected(client):
    r = client.post(f"{API}/auth/register", json={"email": "w@b.co", "name": "t", "password": "abcdefgh"})
    assert r.status_code == 422


def test_unauthorized_shape(client):
    r = client.get(f"{API}/projects")
    assert r.status_code == 401 and r.json()["error"]["code"] == "UNAUTHORIZED"
    r = client.get(f"{API}/projects", headers={"Authorization": "Bearer nonsense"})
    assert r.status_code == 401 and r.json()["error"]["code"] == "TOKEN_INVALID"


def test_login_rate_limited(client):
    _, email = register(client)
    codes = [
        client.post(f"{API}/auth/login", json={"email": email, "password": "wrong-pass-1"}).status_code
        for _ in range(12)
    ]
    assert codes[:10] == [401] * 10
    assert codes[-1] == 429


def test_satellite_search_requires_auth(client):
    body = {"bbox": [78.45, 17.40, 78.47, 17.42], "start_date": "2024-01-01", "end_date": "2024-02-01"}
    assert client.post(f"{API}/satellite/search", json=body).status_code == 401


def test_analysis_date_validation(client):
    headers, _ = register(client)
    pid, area_id = make_area(client, headers)
    url = f"{API}/projects/{pid}/analyses"
    r = client.post(url, json={"area_id": area_id, "before_date": "2024-06-01", "after_date": "2024-01-01"}, headers=headers)
    assert r.status_code == 422 and "later than" in r.json()["error"]["message"]
    future = (date.today() + timedelta(days=5)).isoformat()
    r = client.post(url, json={"area_id": area_id, "before_date": "2024-06-01", "after_date": future}, headers=headers)
    assert r.status_code == 422
    r = client.post(url, json={"area_id": area_id, "before_date": "2024-01-01", "after_date": "2024-06-01",
                               "source": "modis"}, headers=headers)
    assert r.status_code == 422


def test_create_list_status_and_isolation(client):
    headers, _ = register(client)
    pid, area_id = make_area(client, headers)
    r = client.post(f"{API}/projects/{pid}/analyses", headers=headers, json={
        "area_id": area_id, "before_date": "2024-01-01", "after_date": "2024-06-01",
        "before_scene_id": "S2A_X", "run_segmentation": True,  # unknown fields are ignored
    })
    assert r.status_code == 202, r.text
    uid = r.json()["analysis_id"]
    assert r.json()["status"] == "QUEUED"

    rows = client.get(f"{API}/analyses", headers=headers).json()
    assert [a["analysis_id"] for a in rows] == [uid]
    assert "report_markdown" not in rows[0] and "regions" not in rows[0]  # lightweight list
    assert client.get(f"{API}/analyses/{uid}/status", headers=headers).json()["status"] == "QUEUED"
    full = client.get(f"{API}/analyses/{uid}", headers=headers).json()
    assert full["before_scene_id"] == "S2A_X"  # the picked scene is stored
    assert full["area_geojson"]["type"] == "Polygon"

    other, _ = register(client)
    assert client.get(f"{API}/analyses/{uid}", headers=other).status_code == 404
    assert client.get(f"{API}/analyses/{uid}/images/overlay.png", headers=other).status_code == 404
    assert client.get(f"{API}/analyses", headers=other).json() == []


def test_active_analysis_limit(client):
    headers, _ = register(client)
    pid, area_id = make_area(client, headers)
    body = {"area_id": area_id, "before_date": "2024-01-01", "after_date": "2024-06-01"}
    codes = [client.post(f"{API}/projects/{pid}/analyses", json=body, headers=headers).status_code for _ in range(4)]
    assert codes == [202, 202, 202, 429]


def test_image_name_whitelist(client):
    headers, _ = register(client)
    pid, area_id = make_area(client, headers)
    uid = client.post(f"{API}/projects/{pid}/analyses", headers=headers, json={
        "area_id": area_id, "before_date": "2024-01-01", "after_date": "2024-06-01"}).json()["analysis_id"]
    r = client.get(f"{API}/analyses/{uid}/images/..%2F..%2Forbitx.db", headers=headers)
    assert r.status_code == 404


def test_created_at_always_has_a_utc_offset():
    # SQLite drops time zones; without an offset browsers read the time as
    # local, so "Created" and "Finished" disagreed by the user's UTC offset.
    from app.api.analyses import _utc_iso
    from datetime import datetime, timezone

    assert _utc_iso(datetime(2026, 12, 31, 14, 1)).endswith("+00:00")
    assert _utc_iso(datetime(2026, 12, 31, 14, 1, tzinfo=timezone.utc)) == "2026-12-31T14:01:00+00:00"
    assert _utc_iso(None) is None
