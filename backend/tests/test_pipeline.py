"""End-to-end pipeline run with a fake catalogue and fake raster reads."""
import numpy as np
import pytest

from app.core.database import SessionLocal
from app.core.errors import AppError, InsufficientDataError
from app.geospatial.raster import SceneData
from app.models.analysis import Analysis
from app.repositories.analysis_repo import AnalysisRepository
from app.schemas.satellite import SceneOut
from app.services import analysis_service
from tests.conftest import make_area, register
from tests.synthetic import BARE_BUILT, paint, scene

API = "/api/v1"
BBOX_SCENE = [78.0, 17.0, 79.0, 18.0]


def _scene(sid, day, cloud=5.0, tile="44QKE", bbox=BBOX_SCENE):
    return SceneOut(scene_id=sid, platform="sentinel-2a", datetime=f"{day}T05:00:00Z", cloud_cover=cloud,
                    bbox=bbox, tile=tile, assets={})


class FakeProvider:
    def __init__(self, scenes):
        self.scenes = scenes
        self.fetched = []

    def search(self, bbox, start, end, source, cloud, limit=10):
        return [s for s in self.scenes if start <= s.datetime[:10] <= end]

    def get_scene(self, scene_id, source="sentinel-2"):
        self.fetched.append(scene_id)
        return next(s for s in self.scenes if s.scene_id == scene_id)


def _fake_reader(cloudy_ids=()):
    def read(scene_out, sensor, grid):
        shape = grid.shape
        bands = scene(shape, seed=hash(scene_out.scene_id) % 1000)
        if scene_out.datetime[:4] == "2024" and scene_out.datetime[5:7] >= "05":
            h, w = shape
            paint(bands, slice(h // 4, h // 2), slice(w // 4, w // 2), BARE_BUILT)
        valid = np.ones(shape, bool)
        if scene_out.scene_id in cloudy_ids:
            valid[:, : int(shape[1] * 0.8)] = False
        return SceneData(scene=scene_out, bands=bands, valid=valid)
    return read


@pytest.fixture
def setup(client, monkeypatch, tmp_path):
    headers, _ = register(client)
    pid, area_id = make_area(client, headers)

    def make(scenes, cloudy_ids=(), **fields):
        provider = FakeProvider(scenes)
        monkeypatch.setattr(analysis_service, "get_provider", lambda: provider)
        monkeypatch.setattr(analysis_service, "scene_reader", _fake_reader(cloudy_ids))
        body = {"area_id": area_id, "before_date": "2024-01-15", "after_date": "2024-06-15", **fields}
        uid = client.post(f"{API}/projects/{pid}/analyses", json=body, headers=headers).json()["analysis_id"]
        db = SessionLocal()
        a = db.query(Analysis).filter_by(analysis_uid=uid).one()
        AnalysisRepository.claim_next(db, "test")
        db.refresh(a)
        return provider, db, a, uid

    return headers, make


SCENES = [
    _scene("BEFORE_GOOD", "2024-01-20"),
    _scene("BEFORE_CLOUDY", "2024-01-16", cloud=1.0),
    _scene("AFTER_GOOD", "2024-06-10"),
    _scene("AFTER_OTHER_TILE", "2024-06-14", tile="44QKF"),
]


def test_full_pipeline_completes_with_results(client, setup):
    headers, make = setup
    provider, db, a, uid = make(SCENES, cloudy_ids={"BEFORE_CLOUDY"})
    analysis_service.run_analysis(db, a)
    db.close()

    res = client.get(f"{API}/analyses/{uid}", headers=headers).json()
    assert res["status"] == "COMPLETED", res.get("error_message")
    # cloudier-by-pixels scene was skipped in favour of the clear one
    assert res["before_scene_id"] == "BEFORE_GOOD"
    # same tile preferred for the after scene
    assert res["after_scene_id"] == "AFTER_GOOD"
    cs = res["change_summary"]
    assert cs["change_pct"] == pytest.approx(6.25, abs=1.0)  # a quarter x quarter block
    assert cs["dominant_class"] == "potential_built_up_change"
    assert cs["region_count"] == len(res["regions"]) >= 1
    assert res["regions"][0]["geometry"]["type"] in ("Polygon", "MultiPolygon")
    assert res["explanation"]["confidence"] in ("High", "Medium", "Low")
    assert "Change Detection Report" in res["report_markdown"]
    assert res["images"] is not None
    img = client.get(res["images"]["overlay"], headers=headers)
    assert img.status_code == 200 and img.headers["content-type"] == "image/png"


def test_user_picked_scenes_are_honoured(client, setup):
    headers, make = setup
    provider, db, a, uid = make(SCENES, before_scene_id="BEFORE_CLOUDY", after_scene_id="AFTER_OTHER_TILE")
    analysis_service.run_analysis(db, a)
    db.close()
    res = client.get(f"{API}/analyses/{uid}", headers=headers).json()
    assert res["status"] == "COMPLETED"
    assert provider.fetched == ["BEFORE_CLOUDY", "AFTER_OTHER_TILE"]
    assert (res["before_scene_id"], res["after_scene_id"]) == ("BEFORE_CLOUDY", "AFTER_OTHER_TILE")


def test_too_cloudy_fails_with_clear_error(client, setup):
    headers, make = setup
    provider, db, a, uid = make(SCENES, cloudy_ids={"BEFORE_GOOD", "BEFORE_CLOUDY"},
                                before_scene_id="BEFORE_CLOUDY")
    with pytest.raises(InsufficientDataError):
        analysis_service.run_analysis(db, a)
    db.close()
    res = client.get(f"{API}/analyses/{uid}/status", headers=headers).json()
    assert res["status"] == "FAILED" and res["error_code"] == "INSUFFICIENT_CLEAR_PIXELS"


def test_no_scenes_fails_cleanly(client, setup):
    headers, make = setup
    provider, db, a, uid = make([])
    with pytest.raises(AppError):
        analysis_service.run_analysis(db, a)
    db.close()
    res = client.get(f"{API}/analyses/{uid}/status", headers=headers).json()
    assert res["status"] == "FAILED" and res["error_code"] == "NO_SATELLITE_SCENE"


def test_timeout_is_enforced(client, setup, monkeypatch):
    headers, make = setup
    provider, db, a, uid = make(SCENES)
    monkeypatch.setattr(analysis_service.settings, "max_analysis_time_seconds", -1)
    with pytest.raises(AppError):
        analysis_service.run_analysis(db, a)
    db.close()
    assert client.get(f"{API}/analyses/{uid}/status", headers=headers).json()["error_code"] == "ANALYSIS_TIMEOUT"


def test_unexpected_errors_are_not_leaked(client, setup, monkeypatch):
    headers, make = setup
    provider, db, a, uid = make(SCENES)

    def boom(*args, **kwargs):
        raise RuntimeError("secret internal path /etc/passwd")

    monkeypatch.setattr(analysis_service, "scene_reader", boom)
    with pytest.raises(RuntimeError):
        analysis_service.run_analysis(db, a)
    db.close()
    st = client.get(f"{API}/analyses/{uid}/status", headers=headers).json()
    assert st["error_code"] == "PROCESSING_FAILED" and "passwd" not in st["error_message"]


def test_stale_worker_cannot_overwrite_new_owner(client, setup):
    """A worker paused past the stale timeout (free hosts freeze idle apps)
    must not write over the job once another worker has claimed it."""
    from sqlalchemy import update

    from app.repositories.analysis_repo import OwnershipLostError

    headers, make = setup
    provider, db, a, uid = make(SCENES)
    other = SessionLocal()
    other.execute(update(Analysis).where(Analysis.id == a.id).values(worker_id="new-owner", status="PREPROCESSING"))
    other.commit()
    other.close()

    with pytest.raises(OwnershipLostError):
        analysis_service.run_analysis(db, a)
    db.close()
    st = client.get(f"{API}/analyses/{uid}/status", headers=headers).json()
    assert st["status"] == "PREPROCESSING" and st["error_code"] is None


# ---- delete ---------------------------------------------------------------------------
def test_delete_removes_analysis_and_images(client, setup):
    from app.core.storage import get_storage
    from app.models.analysis import ChangeRegion
    from app.models.area_of_interest import AreaOfInterest

    headers, make = setup
    _, db, a, uid = make(SCENES)
    analysis_service.run_analysis(db, a)
    area_id, analysis_id = a.area_id, a.id
    db.close()
    assert get_storage().get(f"{uid}/overlay.png") is not None

    r = client.delete(f"{API}/analyses/{uid}", headers=headers)
    assert r.status_code == 204, r.text

    assert client.get(f"{API}/analyses/{uid}", headers=headers).status_code == 404
    assert uid not in [x["analysis_id"] for x in client.get(f"{API}/analyses", headers=headers).json()]
    for name in ("before.png", "after.png", "mask.png", "overlay.png"):
        assert get_storage().get(f"{uid}/{name}") is None
    db = SessionLocal()
    assert db.query(ChangeRegion).filter_by(analysis_id=analysis_id).count() == 0
    assert db.get(AreaOfInterest, area_id) is None  # its own area went with it
    db.close()
    # Deleting again is a clean 404, not an error.
    assert client.delete(f"{API}/analyses/{uid}", headers=headers).status_code == 404


def test_delete_refuses_running_analysis(client, setup):
    headers, make = setup
    _, db, a, uid = make(SCENES)  # claimed by a worker: status DOWNLOADING
    db.close()
    r = client.delete(f"{API}/analyses/{uid}", headers=headers)
    assert r.status_code == 409 and r.json()["error"]["code"] == "ANALYSIS_RUNNING"
    assert client.get(f"{API}/analyses/{uid}", headers=headers).status_code == 200


def test_delete_failed_analysis_keeps_area_used_by_retry(client, setup):
    headers, make = setup
    _, db, a, uid = make([])  # no scenes: fails
    with pytest.raises(AppError):
        analysis_service.run_analysis(db, a)
    area_id = a.area_id
    db.close()
    # A retry of the same area is still queued.
    pid = client.get(f"{API}/analyses/{uid}", headers=headers).json()["project_id"]
    body = {"area_id": area_id, "before_date": "2024-01-15", "after_date": "2024-06-15"}
    retry = client.post(f"{API}/projects/{pid}/analyses", json=body, headers=headers).json()["analysis_id"]

    assert client.delete(f"{API}/analyses/{uid}", headers=headers).status_code == 204
    assert client.get(f"{API}/analyses/{retry}", headers=headers).status_code == 200
    # Queued analyses aren't running yet, so they can be deleted too.
    assert client.delete(f"{API}/analyses/{retry}", headers=headers).status_code == 204


def test_delete_is_owner_only(client, setup):
    headers, make = setup
    _, db, a, uid = make(SCENES)
    analysis_service.run_analysis(db, a)
    db.close()
    other, _ = register(client)
    assert client.delete(f"{API}/analyses/{uid}", headers=other).status_code == 404
    assert client.get(f"{API}/analyses/{uid}", headers=headers).status_code == 200


def test_demo_workspace_cannot_delete(client, monkeypatch):
    from app.core.config import settings

    monkeypatch.setattr(settings, "demo_enabled", True)
    r = client.post(f"{API}/auth/demo")
    assert r.status_code == 200, r.text
    demo = {"Authorization": f"Bearer {r.json()['access_token']}"}
    r = client.delete(f"{API}/analyses/OX-2026-ANYTHING", headers=demo)
    assert r.status_code == 403 and r.json()["error"]["code"] == "DEMO_READ_ONLY"
