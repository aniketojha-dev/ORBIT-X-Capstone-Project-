# Development Guide

## Set up

Follow **Getting Started** in the [README](README.md): a Python 3.12 virtual environment
for `backend/` and Node 22 for `frontend/`. Copy `backend/.env.example` to
`backend/.env`; never commit `.env` files or real keys.

## Workflow

1. Branch from `main` with a short descriptive name (`fix-map-overlays`, `add-export`).
2. Keep each commit to one logical change, with a message that says what changed and why.
3. Before pushing, run the checks below; CI runs the same ones.
4. Open a pull request into `main`. Merging deploys automatically: Vercel publishes the
   website, and Render redeploys the API once CI passes.

## Checks

```bash
# backend/
ruff check .
python -m pytest -q

# frontend/
npm run lint
npm test
npm run build
npm run e2e        # set E2E_PYTHON to the Python with the backend dependencies
```

## Conventions

- **Backend layers:** API routes validate input and permissions, services hold the logic,
  repositories are the only code that touches the database, and `app/geospatial` has no
  web code. Modules use `snake_case` names.
- **Database changes** always come with an Alembic migration that also downgrades; the
  migration test applies, rolls back and re-applies every migration.
- **Errors** are raised as `AppError` subclasses with a stable `code` and a plain message.
- **Frontend:** pages in `src/pages`, shared UI in `src/components/ui`, API calls only
  through `src/api/client.js`. Use the design tokens in `src/styles/tokens.css` instead of
  hard-coded colours.
- **Dependencies** are pinned. Add one only when it removes real work, and run the audits
  after upgrading.

## Releases

Versions follow Semantic Versioning. Record user-visible changes in
[CHANGELOG.md](CHANGELOG.md), set the version in `frontend/package.json` and
`backend/app/main.py`, and tag the merge commit on `main` (`v1.0.0`).
