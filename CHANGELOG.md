# Changelog

All notable changes to ORBIT-X. Versions follow [Semantic Versioning](https://semver.org/).

## [1.0.0] — 2026-12-31

First production release: live at <https://orbitx-kappa.vercel.app>.

### Analysis
- Change-vector detection on cloud-masked Sentinel-2 L2A and Landsat 8/9 surface
  reflectance (blue, green, red, NIR, SWIR-1), with an outlier-resistant Otsu threshold
  and a 2,000 m² minimum mapping unit.
- NDVI, NDWI and NDBI deltas label each change region; real areas in m² and km².
- Scene selection prefers the clearest image within 60 days, from the same tile.
- Plain-language summary and downloadable Markdown report.

### Platform
- Durable job queue in the database: survives restarts, retries failures, and a worker
  that lost its job can't overwrite another's results.
- Accounts with bcrypt passwords, change password, sign out everywhere, delete account;
  rate limits on sign-in, sign-up, search and analyses.
- Shared public demo with a seeded example analysis.
- Deleting analyses together with their images.
- Postgres or SQLite with Alembic migrations; local or Supabase image storage.

### Interface
- Glass and neumorphic design system; desktop, tablet and phone layouts.
- Three-step New Analysis flow with sample places; results page with change map,
  before/after images and region table; history with search and filters.
- Live server status (online, waking up, sleeping, offline) with automatic recovery.
- About, Privacy, Account and 404 pages.

### Security
- Content Security Policy, HSTS and other security headers; sign-in redirects limited to
  in-app paths; production refuses weak secret keys.
- Dependencies upgraded to versions with published security fixes; audits run in CI.

### Engineering
- Ruff and ESLint; 79 backend, 42 frontend and 10 end-to-end tests.
- CI builds the production Docker image and runs a real analysis inside it.
- Render (API) and Vercel (website) deploy automatically after CI passes.
