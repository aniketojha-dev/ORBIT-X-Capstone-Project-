"""End-to-end backend smoke test for the ORBIT-X golden path.

Exercises: register -> create project -> create AOI -> (live satellite
search) -> create analysis (async) -> poll status -> fetch result.
"""
import json
import sys
import time

import httpx

BASE = "http://127.0.0.1:8000/api/v1"
client = httpx.Client(timeout=60.0)

EMAIL = "smoke@orbitx.dev"
PASSWORD = "smoke-pass-123"


def check(resp, what):
    if resp.status_code >= 400:
        print(f"FAIL {what}: {resp.status_code} {resp.text}")
        sys.exit(1)
    return resp.json()


def main():
    # register (ignore conflict if already exists)
    r = client.post(f"{BASE}/auth/register", json={"email": EMAIL, "name": "Smoke", "password": PASSWORD})
    if r.status_code == 409:
        r = client.post(f"{BASE}/auth/login", json={"email": EMAIL, "password": PASSWORD})
    check(r, "register/login")
    token = r.json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}
    print("auth ok")

    # create project
    r = check(client.post(f"{BASE}/projects", json={"name": "Smoke Project"}, headers=headers), "create project")
    project_id = r["id"]
    print("project", project_id)

    # create AOI (Hyderabad)
    aoi_geojson = {
        "type": "Polygon",
        "coordinates": [[[78.45, 17.40], [78.49, 17.40], [78.49, 17.43], [78.45, 17.43], [78.45, 17.40]]],
    }
    r = check(client.post(f"{BASE}/projects/{project_id}/areas",
                          json={"name": "Hyderabad AOI", "geojson": aoi_geojson}, headers=headers), "create aoi")
    area_id = r["id"]
    print("aoi", area_id)

    # live satellite search (public)
    bbox = [78.45, 17.40, 78.49, 17.43]
    try:
        r = check(client.post(f"{BASE}/satellite/search", json={
            "bbox": bbox, "start_date": "2024-01-01", "end_date": "2024-12-31",
            "source": "sentinel-2", "max_cloud_cover": 15.0, "limit": 10,
        }), "satellite search")
        print("satellite search scenes:", len(r))
        for s in r[:3]:
            print("  scene", s["scene_id"], s["datetime"], "cloud", s["cloud_cover"], "bands", s["bands"])
    except SystemExit:
        print("SKIP satellite search (no network / upstream)")

    # create analysis (async)
    r = check(client.post(f"{BASE}/projects/{project_id}/analyses", json={
        "area_id": area_id, "before_date": "2024-01-01", "after_date": "2024-12-01",
        "source": "sentinel-2", "max_cloud_cover": 15.0,
    }, headers=headers), "create analysis")
    uid = r["analysis_id"]
    print("analysis", uid, r["status"])

    # poll status until terminal (limit ~120s)
    for _ in range(60):
        r = client.get(f"{BASE}/projects/{project_id}/analyses/{uid}/status", headers=headers)
        if r.status_code >= 400:
            print("FAIL status poll:", r.status_code, r.text)
            sys.exit(1)
        status = r.json()
        print("  status:", status["status"], status["progress"], status.get("stage"))
        if status["status"] in ("COMPLETED", "FAILED"):
            break
        time.sleep(8)

    if status["status"] == "FAILED":
        print("ANALYSIS FAILED:", status.get("error_code"), status.get("error_message"))
        sys.exit(1)

    # fetch full result
    r = check(client.get(f"{BASE}/projects/{project_id}/analyses/{uid}", headers=headers), "get result")
    res = r
    print("\n=== RESULT ===")
    print("scenes:", res["before_scene_id"], "->", res["after_scene_id"])
    print("change_summary:", json.dumps(res["change_summary"], indent=2))
    print("explanation classification:", res["explanation"]["classification"], res["explanation"]["confidence"])
    print("regions:", len(res["regions"]))
    print("report bytes:", len(res["report_markdown"] or ""))
    print("images:", res.get("images"))
    if res.get("images"):
        for name, path in res["images"].items():
            ir = client.get(f"{BASE}{path[len('/api/v1'):]}", headers=headers)
            ok = ir.status_code == 200 and ir.headers.get("content-type") == "image/png"
            print(f"  image {name}: {ir.status_code} {ir.headers.get('content-type')} bytes={len(ir.content)} ok={ok}")
            if not ok:
                print("FAIL image fetch:", name)
                sys.exit(1)
    print("\nSMOKE TEST PASSED")


if __name__ == "__main__":
    main()
