# HireRank

Rank candidates against a job's weighted skill requirements, and see exactly why each one scored what they did.
Recruiters create a job, add candidates by form or CSV, and drag weight sliders to re-rank the list live.

**Live demo:** https://hirerank-henna.vercel.app/ (click "Try the live demo", no sign-up needed)

![HireRank ranking screen](docs/screenshot.png)
<!-- Swap in a GIF of the sliders re-ranking live for extra polish. -->

## Architecture

```mermaid
flowchart LR
    U[Browser] --> FE["React + MUI SPA<br/>(Vercel)"]
    FE -- "REST + Token auth" --> API["Django + DRF<br/>(Cloud Run, gunicorn)"]
    API -- "SQL (sslmode=require)" --> DB[("Neon Postgres")]
    API -- "rediss:// ranking cache" --> R[("Upstash Redis")]
```

| Layer    | Stack |
|----------|-------|
| Backend  | Python 3.12, Django 5.2 LTS, DRF, django-cors-headers, dj-database-url, django-redis, whitenoise, gunicorn |
| Frontend | Vite, React, TypeScript, MUI + MUI X DataGrid (MIT), React Router, TanStack Query, plain `fetch` |
| Data     | SQLite locally (no `DATABASE_URL`), Postgres in production; Redis cache when `REDIS_URL` is set, else LocMemCache |

## How scoring works

All scoring lives in [`backend/core/scoring.py`](backend/core/scoring.py): pure functions over plain dataclasses, no database access, fully unit-tested.

**Skills** (0–1): weighted share of matched requirements.

```
skills = Σ weight(matched requirements) / Σ weight(all requirements)
```

**Experience** (0–1): piecewise curve over years `y`, with the job's `min` and `ideal`:

| Range | Score |
|-------|-------|
| `y < min` | `0.6 × y / min` |
| `min ≤ y < ideal` | `0.6 + 0.4 × (y − min) / (ideal − min)` |
| `y ≥ ideal` | `1.0` |

With min = 2 and ideal = 5: 0 → 0, 1 → 0.3, 2 → 0.6, 3.5 → 0.8, 5+ → 1.0.

**Location** (0–1): same city (case-insensitive, trimmed) → 1.0; otherwise job allows remote *and* candidate is open to remote → 0.7; otherwise 0.

**Total** (0–100): with weights `ws, we, wl` (each 0–10) and `W = ws + we + wl` (must be > 0, else HTTP 400):

```
points_i     = 100 × w_i × score_i / W        (rounded to 0.1)
max_points_i = 100 × w_i / W
total        = Σ points_i                      (rounded to 0.1)
```

**Must-haves:** if any must-have skill is missing, the candidate is `disqualified`, `total = 0`, and `reasons` lists
`Missing must-have: <skill>` for each one. The component breakdown is still returned.

**Ranking order:** qualified before disqualified → total desc → skills points desc → name asc.

**Skill normalization:** every skill written anywhere (job requirements, candidate form, CSV, demo seed) goes through one
helper, `resolve_skills()` in [`core/models.py`](backend/core/models.py): lowercase, trim, collapse whitespace, resolve
via `SkillAlias` (`js → javascript`, `k8s → kubernetes`, `reactjs → react` …), then by canonical name, otherwise create
a new skill. ~35 canonical skills and their aliases ship in a data migration, so every environment has them.

## Performance

- **Constant query count.** The ranking view loads the job with `prefetch_related("jobskill_set__skill")` and candidates
  with `prefetch_related("skills")`. `test_ranking_query_count_is_constant` asserts with `django_assert_num_queries`
  that ranking 50 candidates runs exactly as many queries as ranking 5. CSV import is tested the same way
  (bulk create/update plus bulk M2M rows, not one query per row).
- **Ranking cache.** Results are cached for 1 hour under

  ```
  rank:{job.id}:{job.updated_at.timestamp()}:{cand_version}:{sha1(sorted weights)[:12]}
  ```

  - `job.updated_at` changes on any job edit. Editing requirements re-saves the job, so it changes then too.
  - `cand_version` is a per-owner counter in the cache (`cand_ver:{owner_id}`), bumped on Candidate
    `post_save` / `post_delete`, on `m2m_changed` for `Candidate.skills`, and explicitly after CSV import and demo
    seeding (bulk operations fire no signals). It starts from a nanosecond timestamp rather than 0, so an evicted
    counter can never fall back to an old value and serve stale results.
  - Different weights get different keys, so every slider position is cached on its own.
  - Old entries are never deleted, only orphaned (they expire after the TTL). That's why this works on LocMemCache
    too, with no `delete_pattern`.
- **Redis is optional at runtime.** django-redis runs with `IGNORE_EXCEPTIONS=True`. If Redis is down, every request
  is a cache miss but the API keeps working (verified with `docker compose stop redis`).
- The response's `meta` shows `cache: hit|miss`, server time in ms, and the candidate count; the UI shows it as a chip.

## API

All endpoints are under `/api/`. Auth is a DRF token (`Authorization: Token <key>`). Every queryset is filtered to the
requesting user, and a test checks that one user can't read or change another's jobs, candidates, rankings or private skills.

| Method | Path | Notes |
|--------|------|-------|
| GET | `/health/` | `{"status": "ok"}`, no auth |
| POST | `/auth/guest/` | Creates `guest_<random>`, seeds demo data, returns `{token}`. 10/hour per IP |
| GET | `/skills/?search=` | ≤ 20 skills matching name or alias (shared seed list + your own) |
| CRUD | `/jobs/` | Requirements inline: `"requirements": [{"skill": "React.js", "weight": 5, "must_have": true}]` |
| GET | `/jobs/{id}/ranking/?skills=6&experience=3&location=1` | Weights optional (default: job's saved weights), ints 0–10. Max 1000 candidates |
| CRUD | `/candidates/` | 25/page, `?search=` (name/email/skill), `?ordering=`. `skills` is a list of strings |
| POST | `/candidates/import/` | Multipart `file`, ≤ 1 MB / 1000 rows. Upsert by email. Returns `{created, updated, errors: [{row, errors}]}` |

Validation errors use DRF's standard `{"field": ["message"]}` shape, which the UI shows under each field.

CSV columns: `name,email,location,years_experience,skills,open_to_remote`, with skills separated by `;`
(see [`frontend/public/sample_candidates.csv`](frontend/public/sample_candidates.csv)).

## Local setup

### Option A: Docker Compose (Postgres 16 + Redis 7 + API)

```bash
docker compose up --build
# API at http://localhost:8000/api/health/
```

Then run the frontend (see below) with `VITE_API_URL=http://localhost:8000`.

### Option B: venv + npm (SQLite + LocMemCache)

```bash
# Backend
cd backend
python3.12 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
export DEBUG=true
python manage.py migrate
python manage.py runserver            # http://localhost:8000
pytest                                # 36 tests

# Optional: a demo account you can inspect in the shell
python manage.py seed_demo --username demo

# Frontend (new terminal)
cd frontend
cp .env.example .env                  # VITE_API_URL=http://localhost:8000
npm install
npm run dev                           # http://localhost:5173
```

Frontend scripts: `dev`, `build`, `lint` (oxlint), `typecheck` (`tsc --noEmit -p tsconfig.app.json`), `preview`.

## Deploy (free tiers)

You'll need the Neon `DATABASE_URL`, the Upstash `REDIS_URL`, a generated `SECRET_KEY`, and your Vercel URL.

### 1. Neon (Postgres)

1. Create a project at [neon.tech](https://neon.tech) and pick a region close to your Cloud Run region.
2. Copy the connection string and make sure it ends with `?sslmode=require`:
   `postgresql://USER:PASSWORD@ep-xxx.REGION.aws.neon.tech/neondb?sslmode=require`

### 2. Upstash (Redis)

1. Create a Redis database at [upstash.com](https://upstash.com) (TLS on, which is the default).
2. Copy the `rediss://default:PASSWORD@HOST:6379` URL.

### 3a. Google Cloud Run (backend)

```bash
gcloud auth login
gcloud config set project YOUR_PROJECT_ID
gcloud services enable run.googleapis.com cloudbuild.googleapis.com artifactregistry.googleapis.com

SECRET_KEY=$(python3 -c "import secrets; print(secrets.token_urlsafe(50))")

gcloud run deploy hirerank-api \
  --source backend \
  --region europe-west1 \
  --allow-unauthenticated \
  --set-env-vars "^;^SECRET_KEY=${SECRET_KEY};DEBUG=false;ALLOWED_HOSTS=.run.app;NUM_PROXIES=1;DATABASE_URL=postgresql://USER:PASSWORD@HOST/neondb?sslmode=require;REDIS_URL=rediss://default:PASSWORD@HOST:6379;CORS_ALLOWED_ORIGINS=https://YOUR-APP.vercel.app;CSRF_TRUSTED_ORIGINS=https://YOUR-APP.vercel.app"
```

`^;^` makes `;` the separator between variables, so values that contain commas still work, e.g. several CORS origins.
Cloud Run builds `backend/Dockerfile`, injects `PORT`, and the container runs migrations before starting gunicorn.
Check it with `curl https://hirerank-api-XXXX.run.app/api/health/`.

### 3b. Render (alternative, no credit card)

1. In Render, go to **New → Blueprint** and select this repo. It reads [`render.yaml`](render.yaml), which defines a
   free-plan Docker web service and generates `SECRET_KEY` for you.
2. Fill in the prompted `DATABASE_URL`, `REDIS_URL`, `CORS_ALLOWED_ORIGINS` and `CSRF_TRUSTED_ORIGINS`.
3. Free instances sleep when idle, so the first request after a while takes ~30–60 s.

### 4. Vercel (frontend)

1. On Vercel, go to **Add New → Project** and import this repo.
2. Set **Root Directory** to `frontend`. The framework preset is detected as Vite.
3. Add the environment variable `VITE_API_URL=https://hirerank-api-XXXX.run.app` (no trailing slash, no `/api`).
4. Deploy. [`frontend/vercel.json`](frontend/vercel.json) rewrites every path to `index.html` so deep links work.
   On Netlify, [`frontend/public/_redirects`](frontend/public/_redirects) does the same.

### 5. Connect the frontend and backend

Set `CORS_ALLOWED_ORIGINS` and `CSRF_TRUSTED_ORIGINS` to the exact Vercel URL (e.g. `https://hirerank.vercel.app`):

```bash
gcloud run services update hirerank-api --region europe-west1 \
  --update-env-vars "^;^CORS_ALLOWED_ORIGINS=https://hirerank.vercel.app;CSRF_TRUSTED_ORIGINS=https://hirerank.vercel.app"
```

On Render, edit the two variables under **Environment**.

### 6. Optional: daily guest cleanup

Every "Try the live demo" click creates a guest user with 3 jobs and 40 candidates. Delete guests older than 24 hours
with a Cloud Run job and Cloud Scheduler:

```bash
gcloud run jobs deploy hirerank-cleanup \
  --source backend --region europe-west1 \
  --command python --args manage.py,cleanup_guests,--hours,24 \
  --set-env-vars "^;^SECRET_KEY=${SECRET_KEY};DATABASE_URL=postgresql://USER:PASSWORD@HOST/neondb?sslmode=require"

PROJECT_NUMBER=$(gcloud projects describe YOUR_PROJECT_ID --format='value(projectNumber)')
gcloud scheduler jobs create http hirerank-cleanup-daily \
  --location europe-west1 --schedule "0 3 * * *" \
  --uri "https://run.googleapis.com/v2/projects/YOUR_PROJECT_ID/locations/europe-west1/jobs/hirerank-cleanup:run" \
  --http-method POST \
  --oauth-service-account-email "${PROJECT_NUMBER}-compute@developer.gserviceaccount.com"
```

On any other host, a daily cron of `python manage.py cleanup_guests --hours 24` (with the same env vars) does the same.

## Configuration

All settings come from environment variables (see [`backend/.env.example`](backend/.env.example)):

| Variable | Default | Notes |
|----------|---------|-------|
| `SECRET_KEY` | — | Required when `DEBUG` is false; startup fails without it |
| `DEBUG` | `false` | |
| `ALLOWED_HOSTS` | `localhost,127.0.0.1` | Comma-separated |
| `CORS_ALLOWED_ORIGINS` | `http://localhost:5173` | Comma-separated |
| `CSRF_TRUSTED_ORIGINS` | `http://localhost:5173` | Comma-separated |
| `DATABASE_URL` | SQLite file | `CONN_MAX_AGE=60` with health checks |
| `REDIS_URL` | LocMemCache | |
| `NUM_PROXIES` | unset | Set to `1` behind Cloud Run / Render so throttling sees the real client IP |
| `SECURE_SSL_REDIRECT` | `true` (when not DEBUG) | Set `false` only for plain-http runs such as docker compose |

`SECURE_PROXY_SSL_HEADER` trusts `X-Forwarded-Proto` from the platform's proxy. Whitenoise serves the admin's static
files (collected at image build time). `/api/health/` is exempt from the HTTPS redirect so platform health checks work.

### `manage.py check --deploy`

With `DEBUG=false` and a real `SECRET_KEY`, the check reports one warning:

- **security.W021 (`SECURE_HSTS_PRELOAD` not set)**: this is intentional. HSTS is enabled (1 hour, including
  subdomains), but preloading commits a whole domain to HTTPS in browsers' built-in lists, and you don't control
  `run.app` or `onrender.com`. Turn on preload only once you serve the API from your own domain.

## Decisions and defaults

- **Lint** uses oxlint, which came with the Vite scaffold, rather than adding ESLint.
- **`typecheck`** runs `tsc --noEmit -p tsconfig.app.json`. The root `tsconfig.json` only holds project references,
  so a bare `tsc --noEmit` would check nothing.
- **Skills are a shared table.** Autocomplete shows the curated seed list plus skills used by *your* jobs and candidates,
  so skill names another user typed never leak to you.
- **Emails** are stored lowercase and are unique per owner. In a CSV, a repeated email is reported as an error on the
  later rows. CSV row numbers count data rows from 1, not counting the header.
- **Job weights** are saved from the ranking page ("Save as default"). The job form edits details and requirements,
  and new jobs start at 6 / 3 / 1.
- **Jobs can be deleted through the API** (`DELETE /api/jobs/{id}/`); the UI has no delete button for jobs.
- **Guest throttle** uses the cache. If Redis is unreachable, it is not enforced until Redis returns.
- **Migrations run at container start.** That's fine for one or a few instances. If you scale out, run them as a
  one-off Cloud Run job instead.
- **Demo data** is deterministic (`random.Random(42)`, hard-coded names): 3 jobs with one must-have each, and
  40 candidates whose skills deliberately mix aliases (`JS`, `k8s`, `reactjs`, `RN`). Seeding a guest takes well under a second (asserted in tests).
