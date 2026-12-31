# Architecture

This document explains how ORBIT-X is structured and how a request flows through the
system.

## High-Level View

ORBIT-X is a two-tier application:

- **Backend** — a FastAPI service that owns authentication, persistence, satellite data
  retrieval, geospatial processing, and report generation.
- **Frontend** — a React single-page application that provides the map workspace, the
  analysis workflow, and the results dashboard.

The frontend talks to the backend exclusively over the REST API under `/api/v1`. During
development, Vite proxies `/api` to `http://127.0.0.1:8000`, so the browser only ever
talks to one origin.

```
Browser ──HTTP──> Vite dev server ──proxy /api──> FastAPI ──> SQLite
                                                    │
                                                    └──> Planetary Computer STAC (HTTPS)
```

## Backend Layers

| Package | Responsibility |
| --- | --- |
| `app/api` | HTTP surface: routing, request parsing, auth dependencies. |
| `app/schemas` | Pydantic request/response contracts (validation + serialization). |
| `app/services` | Business orchestration: analysis lifecycle, explanation, report. |
| `app/geospatial` | Pure geospatial logic: change detection, raster IO, rendering, validation. |
| `app/repositories` | Database access; keeps SQL out of services and routes. |
| `app/models` | SQLAlchemy ORM tables. |
| `app/satellite` | Provider abstraction over the STAC catalog (Planetary Computer). |
| `app/workers` | Background execution of analysis jobs. |
| `app/core` | Configuration, database engine, security, error types. |

Dependencies point inward: routes → services → repositories/geospatial → models. The
geospatial package is pure (numpy / rasterio) and has no knowledge of HTTP or the database,
which makes it straightforward to unit-test offline.

## Data Model

```
User 1──* Project 1──* AreaOfInterest 1──* Analysis 1──* ChangeRegion
                                     └──* SatelliteScene (chosen before/after)
```

- **User** — account with a hashed password.
- **Project** — groups AOIs and analyses.
- **AreaOfInterest** — a validated GeoJSON polygon plus its area.
- **Analysis** — one job: dates, chosen scenes, status/progress, summary, spectral,
  explanation, report, and model metadata.
- **ChangeRegion** — a detected connected component with geometry, area, and score.

## Analysis Lifecycle

An analysis is started with `POST /projects/{id}/analyses`, which persists a `QUEUED` row
and responds `202` immediately. The `analyses` table is the job queue: worker threads claim
rows with an atomic conditional `UPDATE`, send heartbeats while running, and a periodic sweep
re-queues jobs whose heartbeat stopped (crash / redeploy) — up to `WORKER_MAX_ATTEMPTS`, then
`FAILED` with `WORKER_LOST`. Each analysis has a hard time limit (`ANALYSIS_TIMEOUT`). No
Redis or Celery is needed, and several processes can share one database.

```mermaid
stateDiagram-v2
    [*] --> QUEUED
    QUEUED --> DOWNLOADING
    DOWNLOADING --> PREPROCESSING
    PREPROCESSING --> CHANGE_DETECTION
    CHANGE_DETECTION --> SPECTRAL_ANALYSIS
    SPECTRAL_ANALYSIS --> RENDERING
    RENDERING --> REPORT_GENERATION
    REPORT_GENERATION --> COMPLETED
    DOWNLOADING --> FAILED
    PREPROCESSING --> FAILED
    CHANGE_DETECTION --> FAILED
    SPECTRAL_ANALYSIS --> FAILED
    RENDERING --> FAILED
    REPORT_GENERATION --> FAILED
```

Each stage updates `status` and `progress`, which the UI polls every few seconds.

### Processing steps

1. **Scene selection** — user-picked scenes are fetched by id; otherwise scenes within
   ±`SCENE_SEARCH_WINDOW_DAYS` are ranked by AOI coverage, date distance and cloud cover,
   preferring the before scene's tile for the after scene. Candidates are read in order until
   one is at least 60 % clear over the AOI.
2. **Preprocessing** — `B02 B03 B04 B08 B11 + SCL` (Sentinel-2) or
   `blue green red nir08 swir16 + qa_pixel` (Landsat 8/9) are warped with `WarpedVRT` onto a
   shared EPSG:4326 grid near native resolution (capped by `MAX_RASTER_PIXELS`), scaled to
   surface reflectance, and masked for cloud, shadow, cirrus, snow, saturation and no-data
   (dilated by one pixel). The analysis fails with `INSUFFICIENT_CLEAR_PIXELS` if under 25 % of
   the AOI is clear in both scenes.
3. **Change detection** (`app/geospatial/change_detection.py`) — change-vector magnitude over
   the five bands; threshold = max(`CHANGE_MIN_MAGNITUDE`, Otsu), with Otsu computed after
   capping the top 1% of magnitudes so a few glare or edge pixels cannot push the threshold
   above real change; 3×3 opening and a minimum mapping unit (`MIN_REGION_AREA_M2`). Every
   separate patch is counted; the largest `MAX_REGIONS` (200) get outlines.
4. **Classification** — NDVI / NDWI / NDBI deltas label pixels and regions (vegetation
   loss/gain, water gain/loss, built-up change, unclassified).
5. **Regions** — connected components are vectorised to real outlines (`rasterio.features`),
   simplified, with latitude-aware areas.
6. **Rendering** — before/after composites share one contrast stretch; masked pixels are grey.
7. **Report** — explanation (confidence = data quality) and Markdown report are persisted with
   all results in a single transaction.

Rendering failures are logged but do not fail the analysis.

## Frontend Structure

| Area | Responsibility |
| --- | --- |
| `src/pages` | Route-level screens: Dashboard, New Analysis, Analysis, History, auth. |
| `src/components/layout` | App shell: sidebar, header, notifications. |
| `src/components/ui` | Design-system primitives (Button, Card, Badge, Field, Toast, …). |
| `src/components/MapView.jsx` | MapLibre map with AOI drawing and region overlays. |
| `src/components/ErrorBoundary.jsx` | Route-level and map-level crash recovery. |
| `src/api/client.js` | Fetch wrapper with JWT injection and typed errors. |
| `src/lib` | Geo helpers, status/stage mapping, navigation config. |
| `src/context` | Authentication state and token persistence. |

### Resilience

- An **error boundary** wraps the app root and every routed page, so a component error
  shows a recovery card instead of a blank screen.
- The analysis and history pages poll with guards against overlapping requests, update
  state only while mounted, stop on terminal statuses, and never discard an already
  rendered result because of a transient poll failure.
- Data from the API is normalised before rendering so partial payloads cannot crash a
  view.
- A shared **server status** (Online / Waking up / Sleeping / Offline) follows every API
  call. Pages that fail to load show the reason with **Try again**, never a misleading
  empty state, and reload by themselves when the server answers again. The satellite
  status is treated as unknown, not "down", while our own server is unreachable.
- Signing in from a shared link (password or demo) returns to that page.
- Times from the API always carry a UTC offset; the client also reads zone-less times as
  UTC.

## Configuration & Deployment Notes

- The database defaults to SQLite (WAL mode) for zero-infrastructure local runs; set
  `DATABASE_URL` to a PostgreSQL URL for hosting. Alembic migrations run on startup, and
  databases created before migrations existed are stamped and upgraded in place.
- With `APP_ENV=production` the server refuses to start unless `SECRET_KEY` is 32+ characters.
- Generated imagery goes through a small storage layer (`app/core/storage.py`): local disk in
  development, a private Supabase Storage bucket in production. The API streams images to
  clients after checking ownership, so the bucket never needs to be public. A boolean
  `images_ready` column records success, so result reads don't probe storage.
- Job ownership is re-checked before every status write and before saving results. A worker
  that was paused past the stale timeout (free hosts freeze idle containers) and whose job
  was re-queued and claimed elsewhere stops without overwriting the new owner's results.
- The public demo (`DEMO_ENABLED`) signs visitors into one shared, password-less account
  through `POST /auth/demo`, which is rate-limited per IP. On startup it seeds an example analysis
  (the Navi Mumbai airport site, 2017 → 2024, about 21% changed).
- Hosting resilience: Render's health check hits `/health/live` (no database), while
  `/health` also checks the database for monitoring and keep-alive. Startup retries the first
  database connection with backoff. The Postgres pool is small (5 + 3) with connect timeouts,
  TCP keepalives and recycling, which suits the free Supabase pooler and the host's sleep/wake.
  On shutdown (redeploy or sleep) the worker returns its running job to the queue without
  counting the attempt. Calls to the STAC catalogue and Supabase Storage retry network
  errors, 429 and 5xx with backoff.
- Production runs as one Docker container (see `backend/Dockerfile`) behind the platform's
  proxy; uvicorn trusts `X-Forwarded-For` so rate limits apply per real client.
  It targets Render's free web service (`render.yaml`), which has 512 MB of RAM. Measured
  peaks: about 190 MB for the demo area and 300 MB for a 100 km² area (the API's maximum).
  `WORKER_CONCURRENCY=1` keeps analyses from stacking, and the image sets
  `MALLOC_ARENA_MAX=2` and `GDAL_CACHEMAX=64` to keep memory from creeping up.
  See [DEPLOYMENT.md](DEPLOYMENT.md).
- CORS is restricted to the configured frontend origins via `CORS_ORIGINS`.
