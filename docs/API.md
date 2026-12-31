# API Reference

Base URL: `http://127.0.0.1:8000/api/v1`

Everything except `/health`, `/health/live`, `/auth/register`, `/auth/login`, `/auth/demo` and
`/satellite/status` requires a bearer token:

```http
Authorization: Bearer <access_token>
```

Interactive, always-up-to-date documentation is available at `/docs` (Swagger UI) and
`/redoc` when the backend is running.

---

## Health

### `GET /health`

Readiness check: database, worker, storage and demo. Returns `503` with
`"status": "degraded"` when the database is unreachable.

```json
{
  "status": "ok",
  "service": "orbitx-api",
  "env": "production",
  "database": "ok",
  "worker": "running",
  "storage": "local",
  "demo": true
}
```

### `GET /health/live`

Liveness check that never touches the database (used by Render's health check):
`{ "status": "ok", "service": "orbitx-api" }`.

---

## Authentication

### `POST /auth/register`

```json
{ "email": "you@example.com", "name": "Your Name", "password": "secret123" }
```

Response `200`:

```json
{
  "access_token": "<jwt>",
  "token_type": "bearer",
  "user": { "id": 1, "email": "you@example.com", "name": "Your Name" }
}
```

### `POST /auth/login`

```json
{ "email": "you@example.com", "password": "secret123" }
```

Returns the same `TokenOut` shape.

### `POST /auth/demo`

Signs in to the shared demo workspace without a password (only when the server runs
with `DEMO_ENABLED=true`). Rate-limited per IP. Returns the same body as `/auth/login`.
The demo account can't change its password, sign out other devices, delete itself or
delete analyses (`403 DEMO_READ_ONLY`).

### `GET /auth/me`

The signed-in user: `{ "id", "email", "name", "is_demo" }`. A `401` with
`TOKEN_REVOKED` means the session was ended by a password change or
"sign out everywhere".

### `POST /auth/change-password`

```json
{ "current_password": "old-secret1", "new_password": "new-secret2" }
```

Returns a fresh `TokenOut`; every other session is signed out. A wrong current
password is `403 WRONG_PASSWORD` (not `401`, so the client keeps the session).

### `POST /auth/logout-all`

Ends every session, including the caller's. `204`.

### `DELETE /auth/me`

```json
{ "password": "secret123" }
```

Deletes the account, its projects, areas, analyses and result images. `204`.
`409 ANALYSIS_RUNNING` while one of its analyses is being processed;
`403 WRONG_PASSWORD` for a wrong password.

The shared demo account gets `403 DEMO_READ_ONLY` from all three routes above.

---

## Projects

### `GET /projects`

```json
[ { "id": 1, "name": "Satellite Intelligence" } ]
```

### `POST /projects`

```json
{ "name": "Hyderabad Urban Growth" }
```

---

## Areas of Interest (AOIs)

### `POST /projects/{project_id}/areas`

`geojson` may be a GeoJSON `Polygon` geometry or a `Feature`.

```json
{
  "name": "Hyderabad AOI",
  "geojson": {
    "type": "Polygon",
    "coordinates": [[[78.45, 17.40], [78.49, 17.40], [78.49, 17.43], [78.45, 17.43], [78.45, 17.40]]]
  }
}
```

Response:

```json
{
  "id": 18,
  "name": "Hyderabad AOI",
  "geojson": { "type": "Polygon", "coordinates": ["..."] },
  "area_sqkm": 14.1889
}
```

### `GET /projects/{project_id}/areas`

Returns a list of the same `AOIOut` objects.

---

## Satellite

### `GET /satellite/status`

```json
{ "ready": true, "provider": "planetary_computer", "message": "Ready to run analyses." }
```

### `POST /satellite/search`

```json
{
  "bbox": [78.45, 17.40, 78.49, 17.43],
  "start_date": "2024-01-01",
  "end_date": "2024-12-31",
  "source": "sentinel-2",
  "max_cloud_cover": 15,
  "limit": 10
}
```

Returns `SceneOut[]`:

```json
[
  {
    "scene_id": "S2B_MSIL2A_20241218T051129_R019_T43QHV_20241218T091119",
    "platform": "sentinel-2",
    "datetime": "2024-12-18T05:11:29.024000Z",
    "cloud_cover": 0.0957,
    "bbox": [78.4, 17.3, 78.6, 17.5],
    "bands": ["B02", "B03", "B04", "B08"],
    "assets": { "B04": "https://..." }
  }
]
```

---

## Analyses

Analyses run asynchronously. `POST` returns `202` immediately; poll the status endpoint
until `status` is terminal (`COMPLETED`, `FAILED`, `CANCELLED`).

### `POST /projects/{project_id}/analyses`

```json
{
  "area_id": 18,
  "before_date": "2024-01-01",
  "after_date": "2024-12-01",
  "source": "sentinel-2",
  "max_cloud_cover": 20,
  "before_scene_id": null,
  "after_scene_id": null,
  "run_segmentation": false,
  "run_object_detection": true
}
```

Response `202` (`AnalysisStatusOut`):

```json
{ "analysis_id": "OX-2026-C9B07B", "status": "QUEUED", "progress": 0, "stage": null }
```

### `GET /analyses/{analysis_uid}/status`

```json
{
  "analysis_id": "OX-2026-C9B07B",
  "status": "CHANGE_DETECTION",
  "progress": 55,
  "stage": null,
  "error_code": null,
  "error_message": null
}
```

### `GET /analyses/{analysis_uid}`

Returns the full `AnalysisResultOut`:

```json
{
  "analysis_id": "OX-2026-C9B07B",
  "project_id": 15,
  "area_id": 21,
  "status": "COMPLETED",
  "progress": 100,
  "before_scene_id": "S2B_MSIL2A_20240113T051159_R019_T44QKE_20240113T093106",
  "after_scene_id": "S2B_MSIL2A_20241118T051019_R019_T43QHV_20241118T073705",
  "before_date": "2024-01-01",
  "after_date": "2024-12-01",
  "change_summary": {
    "overall_score": 0.95,
    "change_pct": 49.4,
    "vegetation_change_pct": 11.61,
    "builtup_pct": 100.0,
    "water_change_pct": 0.0,
    "region_count": 359
  },
  "spectral": { "ndvi_delta_avg": 0.1221, "ndwi_delta_avg": 0.0, "ndbi_delta_avg": 0.0 },
  "explanation": {
    "classification": "potential_built_up_change",
    "confidence": "High",
    "observations": ["..."],
    "detections": ["..."],
    "inferences": ["..."],
    "uncertainties": ["..."],
    "disclaimer": "..."
  },
  "regions": [
    {
      "region_id": "CR-001",
      "area_m2": 3834231.76,
      "change_score": 0.171,
      "geometry": { "type": "Polygon", "coordinates": ["..."] },
      "bbox": [78.45, 17.4, 78.47, 17.42]
    }
  ],
  "models": [
    { "name": "classical-change-detection", "version": "0.1.0", "threshold": 0.12 }
  ],
  "images": {
    "before": "/api/v1/projects/15/analyses/OX-2026-C9B07B/images/before.png",
    "after": "/api/v1/projects/15/analyses/OX-2026-C9B07B/images/after.png",
    "mask": "/api/v1/projects/15/analyses/OX-2026-C9B07B/images/mask.png",
    "overlay": "/api/v1/projects/15/analyses/OX-2026-C9B07B/images/overlay.png"
  },
  "report_markdown": "# ORBIT-X Intelligence Report\n...",
  "created_at": "2026-10-31T06:17:58",
  "completed_at": "2026-10-31T06:18:20"
}
```

### `GET /analyses/{analysis_uid}/images/{image_name}`

Serves a rendered output image. `image_name` ∈ `before.png`, `after.png`, `mask.png`,
`overlay.png`. Requires the same bearer token; returns `image/png`.

### `GET /analyses`

Returns a lightweight `AnalysisSummaryOut[]` (no report or regions) for the caller's
analyses, newest first. Query parameters: `limit` (1–200, default 50), `offset`, and
`status` (`running`, `queued`, `completed`, `failed`). Used by the dashboard and history.

### `DELETE /analyses/{analysis_uid}`

Deletes one of the caller's analyses with its change regions and output images,
and its area of interest when no other analysis uses it. Returns `204 No Content`.

| Status | Code | When |
|---|---|---|
| `404` | `ANALYSIS_NOT_FOUND` | No such analysis in the caller's workspace (also after it was deleted) |
| `409` | `ANALYSIS_RUNNING` | A worker is processing it. Queued analyses can be deleted. |
| `403` | `DEMO_READ_ONLY` | The shared demo account, so visitors can't remove the example |

---

## Error Format

Application errors return a consistent envelope:

```json
{
  "success": false,
  "error": { "code": "NO_SATELLITE_SCENE", "message": "Could not find suitable before/after scenes" }
}
```

Common analysis error codes: `SATELLITE_AUTH_FAILED`, `SATELLITE_SOURCE_UNAVAILABLE`,
`NO_SATELLITE_SCENE`, `INVALID_DATE_RANGE`.
