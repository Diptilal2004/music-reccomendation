# MusicReco — Hybrid Music Recommendation System

A final-year project: a hybrid music recommender (content-based audio
similarity + item-based collaborative filtering + popularity) with
auth, playlists, Spotify previews, and an offline evaluation harness
comparing five recommendation methods.

## Features

- Register / login / logout with bcrypt passwords and a JWT in an
  httpOnly cookie; `USER` and `ADMIN` roles; rate-limited auth endpoints.
- Genre onboarding (pick at least 3 genres) for new users.
- Home feed with mood chips (happy/sad/energetic/chill), method
  switcher (hybrid/content/CF/popular), and a “Why this?” reason on
  every song. Like/dislike/skip feedback on every card.
- Search by name/artist with genre filter and pagination.
- Song page with Spotify embed player (opening the player records a
  PLAY), similar songs, audio-feature breakdown, add-to-playlist.
- Playlists (create, view, add/remove tracks, delete) and a Liked
  songs page.
- Profile page with top genres from liked songs plus average
  energy/valence; admin page (`ADMIN` only) with Recharts bar charts
  comparing random/popular/content/CF/hybrid on Precision@10,
  Recall@10, NDCG@10, catalogue coverage, and intra-list diversity.

## Tech stack

| Area | Choice |
| --- | --- |
| Monorepo | npm workspaces (`server/`, `client/`) |
| Server | Node.js, Express 5, TypeScript (strict), Prisma, PostgreSQL, Zod, bcrypt, jsonwebtoken, Vitest + Supertest |
| Client | React 19, TypeScript (strict), Vite, Tailwind CSS 4, TanStack Query, Recharts |

No Redis, queues, microservices, or ML libraries — the recommender is
plain TypeScript maths over Spotify audio features.

## Repository structure

```text
music_reco/
  docker-compose.yml        PostgreSQL 16 (db service only)
  .env.example              copy to .env
  server/
    prisma/schema.prisma    User, Track, Interaction, Playlist,
                            PlaylistTrack, EvaluationRun
    src/
      routes/               HTTP layer (validate -> service -> respond)
      services/             business logic + Prisma access
      recommender/           pure functions: features, profiles,
                            content/CF/popular/hybrid, MMR, mood, metrics
      middleware/           requireAuth / requireRole, rate limiting
      lib/                  env (Zod), prisma client, jwt, cookies, passwords
      scripts/              importDataset, seedSyntheticUsers, seedDemo,
                            evaluate
  client/
    src/
      api/                  typed API modules over a shared fetch client
      hooks/                TanStack Query hooks (me, interactions)
      components/           Layout, TrackCard, GenrePicker, state views
      pages/                Auth, Onboarding, Home, Search, Song,
                            Playlists, Liked, Profile, Admin (lazy)
      lib/                  hash router, formatting helpers
```

## Setup

Prerequisites: **Node.js ≥ 20**, **Docker** (for PostgreSQL), and a
Spotify-tracks CSV dataset (see below).

### 1. Install and configure

```bash
npm install
cp .env.example .env
```

`.env` variables: `POSTGRES_USER/PASSWORD/DB/PORT` (compose),
`DATABASE_URL` (server + Prisma), `PORT` (API, default 8080),
`JWT_SECRET` (signs auth tokens; required in production).

> If port 5432 is already in use on your machine, change **both**
> `POSTGRES_PORT` and the port inside `DATABASE_URL` (e.g. to 5433).

### 2. Start PostgreSQL and migrate

```bash
docker compose up -d db
docker compose ps            # db should become healthy
npx prisma migrate deploy --schema server/prisma/schema.prisma
```

Run the Prisma CLI from the repo root so it picks up the root `.env`.

### 3. Import the catalogue

The dataset lives at `data/dataset.csv` in the repo root. **The copy
bundled in this repo is a small synthetic sample (480 generated
tracks, fake IDs) so the app can be run end-to-end locally — it is
not real Spotify data.** Replace/overwrite it with the real
Kaggle Spotify Tracks Dataset (same path and columns) before
running evaluations you report or demonstrating Spotify playback
(fake sample IDs will not load in the Spotify embed). Expected
columns (Kaggle-style Spotify dataset; a few aliases are accepted):

`track_id, artists, album_name, track_name, popularity, duration_ms,
explicit, danceability, energy, loudness, speechiness, acousticness,
instrumentalness, liveness, valence, tempo, track_genre`

`artists` may be a Python-list string (`"['Artist A', 'Artist B']"`).
The importer merges rows that share a `track_id` (unioning their
genres), drops `(name, first artist)` duplicates keeping the most
popular, skips invalid rows, and is idempotent.

```bash
npm run import:dataset -w @music-reco/server
```

### 4. (Optional) Seed demo / synthetic data

```bash
npm run seed:demo          # one admin + one user with history (see below)
npm run seed:synthetic     # 300 synthetic users for evaluation
```

### 5. Run the app

```bash
npm run dev
```

The server loads all track feature vectors and the CF neighbour
table into memory at startup (and rebuilds CF every 5 minutes), then
listens on port 8080. The client runs on <http://localhost:5173> and
proxies `/api` to the server.

### Demo accounts (local development only)

| Role | Email | Password |
| --- | --- | --- |
| Admin | `admin@example.com` | `admin-password` |
| User (with listening history + playlist) | `user@example.com` | `demo-password` |

Change or delete these outside local development.

## Deployment (Docker)

Production runs **one app container** (Express serving both the API
and the built React client on port 8080) plus PostgreSQL. The image
applies Prisma migrations automatically on startup.

> **Using a managed database** (e.g. Aiven — a `DATABASE_URL` like
> `postgres://…@*.aivencloud.com:…/defaultdb?sslmode=require` in
> `.env`): skip the compose `db` service and deploy only the app
> image (`Dockerfile`) to your container host (Render/Railway/Fly/VPS),
> setting `NODE_ENV=production`, that `DATABASE_URL`, and a strong
> `JWT_SECRET`. The compose file below is the self-contained variant
> for a single host: it runs its **own** PostgreSQL (separate
> project/volume, fixed local credentials) and ignores any
> `POSTGRES_USER`/`POSTGRES_DB` meant for a cloud database in `.env`.

```bash
# .env must contain a strong JWT_SECRET (compose fails without it)
docker compose -f docker-compose.prod.yml up -d --build
docker compose -f docker-compose.prod.yml ps        # app + db healthy
curl http://localhost:8080/api/health               # {"status":"ok"}
# open http://localhost:8080
```

First-time data on a fresh production database — the dataset file is
excluded from the image, so mount it for the one-off import container:

```bash
docker compose -f docker-compose.prod.yml run --rm \
  -v "$PWD/data:/app/data:ro" app \
  node server/dist/scripts/importDataset.js /app/data/dataset.csv

docker compose -f docker-compose.prod.yml exec app node server/dist/scripts/seedDemo.js
```

Restart the app container afterwards so it loads the imported tracks
into its in-memory index (`docker compose -f docker-compose.prod.yml restart app`).

Notes:

- Change `JWT_SECRET` and `POSTGRES_PASSWORD` in `.env` before any
  real deployment; the defaults are for local development only.
- Set `APP_PORT` in `.env` if host port 8080 is taken.
- Updates: `git pull && docker compose -f docker-compose.prod.yml up -d --build`.
- Stop: `docker compose -f docker-compose.prod.yml down`
  (add `-v` only if you also want to wipe the database volume).
- The same Dockerfile works on any container platform (Render,
  Railway, Fly.io, a VPS): point it at the repo root, set
  `NODE_ENV=production`, `DATABASE_URL`, and `JWT_SECRET`, and expose
  port 8080. Load the recommender index by importing the dataset into
  that database first (see above).

### Client-only on Vercel (API hosted elsewhere)

Deploy the API first (Docker image above, or any container host with
`DATABASE_URL` + `JWT_SECRET`), then in Vercel import the repo with:

- **Root Directory:** `client`
- **Framework:** Vite (build `npm run build`, output `dist`)
- **Environment variable:** `API_ORIGIN` = your API hostname without
  scheme, e.g. `music-reco-api.onrender.com`

`client/vercel.json` rewrites `/api/*` to `https://$API_ORIGIN/api/*`,
so the browser only talks to your Vercel origin: **no CORS changes
are needed**, the httpOnly cookie keeps working with
`SameSite=Lax`, and no client code changes are required. (The server
sets `trust proxy` so its auth rate limiter sees real client IPs
behind the Vercel proxy.) If you ever switch to calling the API
cross-origin directly instead, you'd additionally need CORS with
`credentials: true` on the server and `SameSite=None; Secure`
cookies in production.

## Testing

```bash
npm run typecheck
npm test                   # pure unit tests run anywhere; DB suites skip
```

DB-backed Supertest suites need a migrated **test** database (the
database name must end in `_test` — the suites truncate tables and
refuse to run against any other database, so a plain `npm test` with
your dev `.env` present safely skips them):

```bash
PGPASSWORD=music_reco_dev_password psql -h localhost -p 5433 -U music_reco \
  -d postgres -c "CREATE DATABASE music_reco_test"
DATABASE_URL=postgresql://music_reco:music_reco_dev_password@localhost:5433/music_reco_test \
  npx prisma migrate deploy --schema server/prisma/schema.prisma
DATABASE_URL=postgresql://music_reco:music_reco_dev_password@localhost:5433/music_reco_test npm test
# expect: 123 passed
```

## Evaluation

```bash
npm run seed:synthetic     # 300 users, 30-80 interactions each (isSynthetic)
npm run evaluate           # temporal 80/20 holdout, no leakage
```

Prints a comparison table (random vs popular vs content vs CF vs
hybrid on Precision@10, Recall@10, NDCG@10, coverage, diversity),
writes `server/evaluation-results.csv`, and stores an
`EvaluationRun` row served at `GET /api/admin/evaluation`.

## Architecture

```mermaid
flowchart LR
    subgraph Client["React client (Vite, Tailwind, TanStack Query)"]
        Pages["Pages: Home, Search, Song, Playlists,\nLiked, Profile, Admin (Recharts)"]
        ApiClient["Typed API layer (fetch + cookie credentials)"]
        Pages --- ApiClient
    end

    ApiClient -->|"HTTP / JSON\n(/api proxied in dev)"| Routes

    subgraph Server["Express server (TypeScript)"]
        Routes["Routes\nvalidate with Zod"]
        Services["Services\nbusiness logic"]
        Recommender["recommender/ (pure functions)\nfeatures · profile · content/CF/popular/hybrid · MMR · mood · metrics"]
        Routes --> Services
        Services --> Recommender
        Services --> Prisma
    end

    Prisma --> PG[("PostgreSQL\nPrisma schema + migrations")]

    Index["In-memory track index +\nCF neighbours (rebuilt every 5 min)"] -.-> Services
    Pages -.->|"Spotify embed iframe"| Spotify["open.spotify.com/embed/track/{id}"]

    Scripts["Scripts: importDataset · seedSyntheticUsers\nseedDemo · evaluate"] --> PG
    EvaluateOut["EvaluationRun row"] --> PG
    PG -->|"GET /api/admin/evaluation"| Routes
```

Layering rules (enforced by review): `routes -> services -> Prisma`;
the recommender never touches the database, HTTP, or Prisma — plain
typed inputs in, scores out. Track vectors are z-score normalized
once at startup; CF neighbours (top-50 per track over binary
LIKE/PLAY data) rebuild every 5 minutes in the background.

### Recommendation maths (summary)

- Track similarity: `0.7 × cosine(audio features) + 0.3 × Jaccard(genres)`.
- User profile: weighted average of liked/played tracks
  (LIKE=3, PLAY=1) minus `0.5 ×` the SKIP=1/DISLIKE=3 average;
  favourite genres for brand-new users.
- Hybrid blend: each score list min-max scaled to [0,1], then
  `cfWeight = 0.6·n/(n+10)`, `popWeight = 0.1`,
  `contentWeight = 0.9 − cfWeight`, where n = LIKE+PLAY count.
- Everywhere: MMR re-ranking (λ=0.7) with max 2 tracks per artist,
  seen tracks excluded, mood filters on valence/energy, and a
  reason string per result.

## API

Base path `/api`. Auth uses an httpOnly cookie (`auth_token`, JWT,
7-day expiry); register/login are rate-limited (10 per 15 min per IP
per endpoint, in-memory). Errors are JSON: validation failures are
`400 {error, details}`, unauthenticated `401`, forbidden `403`,
unknown resources/routes `404`, duplicates `409`, rate limiting
`429` (with `Retry-After`), and unexpected failures `500` (logged
server-side).

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| GET | `/health` | – | `{status:"ok"}` |
| POST | `/auth/register` | – | Create USER account, set cookie (201) |
| POST | `/auth/login` | – | Log in, set cookie |
| POST | `/auth/logout` | – | Clear cookie (idempotent) |
| GET | `/auth/me` | user | Current user |
| PUT | `/me/genres` | user | Replace favourite genres `{genres:[...]}` |
| GET | `/me/likes` | user | Currently liked tracks (latest interaction LIKE) |
| GET | `/me/stats` | user | Top genres + avg energy/valence of liked songs |
| GET | `/genres` | – | Catalogue genres with track counts |
| GET | `/tracks?search=&genre=&page=&limit=` | – | Search tracks (name/artist substring, genre filter, paginated) |
| GET | `/tracks/:id` | – | Track detail |
| GET | `/tracks/:id/similar?limit=` | – | Similar tracks with scores |
| POST | `/interactions` | user | Record `{trackId, type: PLAY\|LIKE\|DISLIKE\|SKIP}` (201) |
| GET | `/recommendations?method=&mood=&limit=` | user | Personalized feed; method `hybrid\|content\|cf\|popular`, mood `happy\|sad\|energetic\|chill`; items include `reason` |
| GET / POST | `/playlists` | user | List / create playlists |
| GET | `/playlists/:id` | owner | Playlist detail with ordered tracks |
| POST | `/playlists/:id/tracks` | owner | Add track `{trackId}` (201; 409 if present) |
| DELETE | `/playlists/:id/tracks/:trackId` | owner | Remove track |
| DELETE | `/playlists/:id` | owner | Delete playlist |
| GET | `/admin/evaluation` | **ADMIN** | Latest EvaluationRun metrics (or `null`) |

## Scripts (repo root)

| Command | What it does |
| --- | --- |
| `npm run dev` | Server + client together |
| `npm run test` | Vitest (server workspace) |
| `npm run typecheck` | Strict TS check, both workspaces |
| `npm run import:dataset -w @music-reco/server` | Import `data/dataset.csv` |
| `npm run seed:demo` | Demo admin + user with history |
| `npm run seed:synthetic` | 300 synthetic users (seed 42) |
| `npm run evaluate` | Offline evaluation → table + CSV + EvaluationRun |

## Troubleshooting

- **Server exits at startup / “Failed to load track feature vectors”** —
  PostgreSQL isn't reachable or unmigrated: check `DATABASE_URL`,
  `docker compose ps`, and run the migrate command above.
- **Register/login returns 500** — `JWT_SECRET` is unset; set it in
  `.env` (required in production).
- **Port 5432 already in use** — set `POSTGRES_PORT=5433` and change
  the port in `DATABASE_URL` to match.
- **Empty recommendations for CF** — collaborative filtering needs
  LIKE/PLAY history (yours and other users'); seed synthetic users
  or interact with tracks first.
- **429 on login/register** — too many attempts from your IP in the
  15-minute window; wait for the `Retry-After` interval or restart
  the server (in-memory counters reset).
