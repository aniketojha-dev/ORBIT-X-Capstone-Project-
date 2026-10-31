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
and hands the job to a background worker. The API responds `202` immediately.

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

1. **Scene selection** — for each of the before/after targets, search a ±90-day window and
   pick the nearest scene within the cloud-cover limit.
2. **Preprocessing** — read bands `B04` (red), `B03` (green), `B02` (blue) and resample
   them onto a shared `EPSG:4326` grid (capped at 512 px per side).
3. **Change detection** — compute a per-pixel Euclidean spectral difference, normalise to
   `0..1`, threshold at `0.12`, and extract connected components (`scikit-image`).
4. **Region conversion** — each component becomes a geographic bounding-box polygon;
   pixel area is converted to square metres using a latitude-aware degrees→metres factor
   (the raster grid is in degrees, not metres). Region severity is the mean normalised
   difference inside the component.
5. **Spectral summary** — vegetation / built-up / water proxies and an NDVI-style delta.
6. **Rendering** — percentile-stretched true-colour composites for before/after, a binary
   mask, and a translucent red overlay are written to
   `backend/data/outputs/{analysis_uid}/`.
7. **Report** — a structured explanation object and Markdown report are generated and
   stored on the analysis row.

Rendering failures are logged but do not fail the analysis — numeric/text results remain
valid on their own.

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

## Configuration & Deployment Notes

- The database defaults to SQLite for zero-infrastructure local runs; the SQLAlchemy URL
  is configurable via `DATABASE_URL` (PostgreSQL is a drop-in upgrade path).
- `SECRET_KEY` must be replaced in any non-local environment.
- Generated imagery is stored on the local filesystem under `backend/data/outputs`; in a
  scaled deployment this would move to object storage.
- CORS is restricted to the configured frontend origins via `CORS_ORIGINS`.
