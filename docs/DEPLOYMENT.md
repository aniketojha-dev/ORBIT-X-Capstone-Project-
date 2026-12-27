# Deploying ORBIT-X for free

This guide puts ORBIT-X online with a public live demo, using only free tiers
and no credit card:

```
 Browser ──► Vercel (React frontend)
               │  VITE_API_BASE_URL
               ▼
          Hugging Face Space (Docker: FastAPI API + background worker)
               │                          │
               ▼                          ▼
          Supabase                  Microsoft Planetary Computer
          (Postgres + image storage)  (Sentinel-2 / Landsat, anonymous)
```

| Piece | Service | Why |
|---|---|---|
| API + worker | Hugging Face Spaces, CPU basic | Docker support and enough RAM for raster processing (GDAL/rasterio need more than the 512 MB some free hosts give) |
| Database | Supabase Postgres | Survives restarts; one account also covers storage |
| Output images | Supabase Storage (private bucket) | Free hosts wipe local disk on every restart |
| Frontend | Vercel Hobby | Static hosting with automatic deploys from GitHub |

> Free-tier limits change over time. Check each provider's pricing page when
> you sign up. Everything here was chosen so that no step needs a card.

Total time: about 30–45 minutes. You create the accounts yourself. Never paste
keys into the code or a commit; they only go into each platform's secret settings.

---

## 0. Before you start

1. Merge the pull request into `main`. The deploy workflow runs from `main`.
2. Generate a secret key for signing logins, and keep it for step 2:

   ```powershell
   python -c "import secrets; print(secrets.token_urlsafe(48))"
   ```

## 1. Supabase: database and image storage

1. Sign up at <https://supabase.com> and create a **New project**.
   - Pick the region closest to your users (for India: *South Asia (Mumbai)*).
   - Set a strong database password and save it in your password manager.
2. **Database URL.** Click **Connect** at the top of the project, choose
   **Session pooler**, and copy the URI. It looks like
   `postgresql://postgres.<ref>:<password>@aws-0-<region>.pooler.supabase.com:5432/postgres`.
   Replace `[YOUR-PASSWORD]` with the password from step 1.
   *Use the pooler URL, not "Direct connection": the direct host is IPv6-only and
   Hugging Face cannot reach it.*
3. **Project URL and key.** Go to **Project Settings → API Keys**:
   - Project URL: `https://<ref>.supabase.co`
   - A **secret** key (`sb_secret_…`), or the legacy **service_role** key. Either works.
     This key bypasses row-level security, so it only ever goes into Hugging Face
     secrets, never into the frontend.
4. You don't need to create the storage bucket. The API creates a **private**
   bucket named `analysis-outputs` the first time it saves images.

## 2. Hugging Face: the API

1. Sign up at <https://huggingface.co>, then go to **New → Space**.
   - Name: e.g. `orbitx-api`
   - SDK: **Docker**, template **Blank**
   - Hardware: **CPU basic (free)**
   - Visibility: **Public**. The frontend must be able to reach it. Your keys stay secret either way.
2. In the Space, open **Settings → Variables and secrets** and add:

   | Name | Type | Value |
   |---|---|---|
   | `SECRET_KEY` | Secret | the value from step 0 |
   | `DATABASE_URL` | Secret | Supabase session-pooler URI |
   | `SUPABASE_URL` | Secret | `https://<ref>.supabase.co` |
   | `SUPABASE_SERVICE_KEY` | Secret | Supabase secret / service_role key |
   | `DEMO_ENABLED` | Variable | `true` |
   | `CORS_ORIGINS` | Variable | leave empty for now; you'll set it in step 4 |

3. Create a Hugging Face **access token** with the **Write** role under
   **Settings → Access Tokens**. GitHub uses it to push the backend to the Space.

Your API's address will be `https://<hf-username>-orbitx-api.hf.space`. It's
also shown under the Space's **⋯ → Embed this Space** menu.

## 3. GitHub: automatic backend deploys

In the GitHub repository go to **Settings → Secrets and variables → Actions**:

- **Secrets** tab → `HF_TOKEN` = the Hugging Face write token
- **Variables** tab → `HF_SPACE` = `<hf-username>/orbitx-api`
- **Variables** tab → `API_URL` = `https://<hf-username>-orbitx-api.hf.space` (used by the keep-alive job)

Then go to **Actions → Deploy backend to Hugging Face → Run workflow**.
From now on, every push to `main` that passes CI redeploys the API automatically.

The first build on Hugging Face takes about 5–10 minutes. You can follow it in
the Space's **Logs** tab. When it's ready, this should return `"status":"ok"`,
`"storage":"supabase"` and `"demo":true`:

```
https://<hf-username>-orbitx-api.hf.space/api/v1/health
```

On first start the API also queues the demo's example analysis (Hussain Sagar,
Hyderabad, 2024) and runs it in about 15–30 seconds.

## 4. Vercel: the frontend

1. Sign up at <https://vercel.com> with your GitHub account, then go to **Add New → Project**
   and import the ORBIT-X repository.
2. Set **Root Directory** to `frontend`. Vercel detects Vite, and `frontend/vercel.json`
   already sets up routing and caching.
3. Under **Environment Variables**, add
   `VITE_API_BASE_URL` = `https://<hf-username>-orbitx-api.hf.space` (no trailing slash).
4. Click **Deploy**. You'll get a URL like `https://orbitx.vercel.app`.
5. Go back to the Hugging Face Space settings and set the variable
   `CORS_ORIGINS` = your Vercel URL, e.g. `https://orbitx.vercel.app`. The Space restarts by itself.

## 5. Check the live demo

Open your Vercel URL:

- The sign-in page shows **Try the live demo**. Click it.
- The dashboard lists the finished example analysis. Open it and you should see
  the metrics, the before/after/change images, and the regions on the map.
- Create a real account and run your own analysis to test the full workflow.

## How the free tiers behave

| Behaviour | Effect | What handles it |
|---|---|---|
| Hugging Face Space sleeps after ~48 h with no visits | The first visit after that takes about a minute | The sign-in page shows a "waking up the server" notice and retries |
| Supabase pauses free projects after ~7 days of inactivity | The API's database calls fail until you restore the project in the dashboard | The **Keep demo awake** workflow calls `/health` every 12 h, which queries the database |
| GitHub pauses scheduled workflows after 60 days without repo activity | Keep-alive stops | Push any commit, or re-enable the workflow under **Actions** |
| Container disk is temporary | Nothing is lost | Data lives in Supabase Postgres and images in Supabase Storage |
| A restart mid-analysis | The job is picked up again automatically | Database-backed queue with heartbeats and stuck-job recovery |

## Troubleshooting

| Symptom | Likely cause and fix |
|---|---|
| Space log: `SECRET_KEY must be set…` | Add the `SECRET_KEY` secret (32+ characters) |
| Space log: connection errors to `db.<ref>.supabase.co` | You used the direct URL. Use the **Session pooler** URI |
| `/health` shows `"storage":"local"` | `SUPABASE_URL` or `SUPABASE_SERVICE_KEY` is missing |
| Frontend says "Cannot reach the ORBIT-X server" | Check `VITE_API_BASE_URL` on Vercel and redeploy (Vite reads it at build time), then check `CORS_ORIGINS` on Hugging Face |
| Images show "could not be loaded" | Check the Supabase key. The Space logs will say `upload … failed` with the reason |
| Deploy workflow says "skipping deploy" | `HF_TOKEN` secret or `HF_SPACE` variable isn't set |

## Running the production image locally (optional)

If Docker is installed:

```powershell
docker build -t orbitx-api backend
```

```powershell
docker run -p 7860:7860 -e SECRET_KEY=local-test-secret-key-0123456789abcdef -e DEMO_ENABLED=true orbitx-api
```

CI builds this image and boots it on every pull request, so a broken
Dockerfile is caught before it reaches Hugging Face.
