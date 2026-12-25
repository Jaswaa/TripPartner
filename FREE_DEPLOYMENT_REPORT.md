# TripPartner — Free Cloud Deployment Preparation Report (Render Free + Turso Free)

**Date:** 2026-12-25  
**Repository:** `https://github.com/Jaswaa/TripPartner`  
**Target Stack:** Render Free Web Service (unified frontend + backend hosting) + Turso Cloud Free (`@libsql/client`)  
**Status:** Live remote Turso Cloud Free (Singapore) integration verified — **ready to push and deploy; zero paid resources created**.

---

## 1. Implementation Changes

### Cloud Database Compatibility (Turso / libSQL + Local SQLite)
- Installed official **`@libsql/client`** SDK inside `server/` (`0 vulnerabilities`).
- **Created `server/db/libsql.js`**: full async Turso/libSQL adapter implementing the exact same store contract as `createSqliteStore`:
  - `PRAGMA foreign_keys = ON`
  - Automatic idempotent migrations (`server/db/migrations/001`–`004`) inside write transactions
  - Atomic write transactions (`client.transaction('write')`) for user+session registration (`createWithSession`), trip generation+idempotency, in-place regeneration, traveller add/update/archive-safe removal, expense+share CRUD, AI estimate import, and payment creation
  - Full `ON DELETE CASCADE` preservation and owner-scoped queries
- **Created `server/db/index.js`**: environment-aware `createStore()` factory:
  - Uses **Turso/libSQL** whenever `TURSO_DATABASE_URL` is configured (requires `TURSO_AUTH_TOKEN` for remote URLs).
  - **Fails safely in production** (`NODE_ENV=production`) if `TURSO_DATABASE_URL` is missing (unless `ALLOW_LOCAL_SQLITE=true` is explicitly set for persistent-disk hosts), preventing silent ephemeral data loss on Render Free.
  - Preserves **local SQLite** for development and fast unit tests.
- **Converted store consumers to `async`/`await`:**
  - `server/authMiddleware.js`, `server/routes/auth.js` (using atomic `store.users.createWithSession`), `server/routes/trips.js`, `server/routes/assistant.js`, `server/routes/itinerary.js`, `server/routes/group.js`, and added `createWithSession` to `server/db/sqlite.js`.

### Unified Same-Origin Production Hosting
- **Updated `src/apiBase.js`**: uses `http://localhost:3001` automatically in local dev (`import.meta.env.DEV`) and **same-origin relative URLs (`''`)** in production (unless overridden via `VITE_API_BASE_URL`).
- **Updated `server/app.js`**:
  - Serves compiled React `dist/` assets when `NODE_ENV=production` (or `serveStatic: true`).
  - Returns JSON `404` for unknown `/api/*` paths (never hijacked by SPA fallback).
  - Serves `dist/index.html` for all non-API `GET` routes so refreshing `/my-trips`, `/my-trips/:id`, `/login`, `/signup`, and `/profile` works seamlessly.
  - Preserves `trust proxy` (`1` in production), security headers (`nosniff`, `DENY`, `strict-origin-when-cross-origin`), HttpOnly/Secure cookies, strict CORS, signed double-submit CSRF, and `GET /api/health` (now returning `{ status: 'ok', database: 'libsql' | 'sqlite' }`).
- **Updated `server/index.js`**: async `await createStore()`, binds to `0.0.0.0` on `process.env.PORT`, and closes HTTP + DB client gracefully on `SIGTERM`/`SIGINT`.

### Free-Tier Protection & Abuse Prevention
- Auth endpoints (`/api/auth/register`, `/api/auth/login`): `25 req / 15m` per IP (`429` + `Retry-After`).
- `POST /api/itinerary`: `30 req / 60s` per user/IP (`429` + `Retry-After`).
- `POST /api/assistant/chat`: `12 req / 60s` per authenticated user (`429` + `Retry-After`), `store: false`, bounded history.
- Bounded 3-attempt fallback retries and automatic deterministic catalogue fallback on AI failures or quota exhaustion.

### Deployment Configuration & Docs
- **Created `render.yaml`** (`plan: free`, Node 22, `/api/health` check, env var placeholders with `sync: false`).
- **Pinned Node version:** `"engines": { "node": ">=22 <23" }` in both `package.json` and `server/package.json`.
- **Updated `.env.example`**, **`server/.env.example`**, and **`README.md`** with Turso + Render Free setup steps.

---

## 2. Exact Render Free Configuration

| Setting | Value |
|---|---|
| **Service Type** | Web Service |
| **Plan** | Free |
| **Runtime** | Node (`>=22 <23`) |
| **Region** | Singapore (closest free region to India) |
| **Build Command** | `npm ci --include=dev && npm run build && npm --prefix server ci --omit=dev` |
| **Start Command** | `npm --prefix server start` |
| **Health Check Path** | `/api/health` |

*(If using Blueprint import, `render.yaml` applies these automatically.)*

---

## 3. Required Environment Variable Names (No Secret Values)

Set these in **Render Dashboard → Environment**:

| Variable | Notes |
|---|---|
| `NODE_ENV` | Set to `production` |
| `COOKIE_SAME_SITE` | Set to `lax` (same-origin unified hosting) |
| `TURSO_DATABASE_URL` | Your Turso database URL (`libsql://...`) |
| `TURSO_AUTH_TOKEN` | Your Turso database auth token |
| `GEMINI_API_KEY` | Google AI Studio Gemini API key |
| `JWT_SECRET` | Auto-generated or 32+ random bytes |
| `FRONTEND_ORIGIN` | Exact deployed HTTPS URL (e.g. `https://<service>.onrender.com`, no trailing slash) |
| `VITE_API_BASE_URL` | Leave **empty** in production for same-origin requests |
| Optional overrides | `GEMINI_MODEL`, `GEMINI_RECOMMENDATION_FALLBACK_MODEL`, `GEMINI_ITINERARY_MODEL`, `GEMINI_ITINERARY_FALLBACK_MODEL`, `GEMINI_ASSISTANT_MODEL`, `GEMINI_ASSISTANT_FALLBACK_MODEL` |

---

## 4. Automated Test & Build Results

- **Lint (`npm run lint`):** `0 warnings, 0 errors` (67 files)
- **Frontend tests (`node --test src/*.test.js`):** **`26 / 26` passed**
- **Backend tests (`npm --prefix server test`):** **`70 / 70` passed** (68 existing + 2 `libsqlStore.test.js`)
  - Verified idempotent migrations (`001`–`004` run twice safely)
  - Verified production fail-safe when `TURSO_DATABASE_URL` or remote `TURSO_AUTH_TOKEN` is missing
  - Verified auth register (`createWithSession`), refresh-token rotation, trip generation + idempotency replay, Expense Tracker CRUD + archiving + regeneration preservation, cascade delete (`204`), `/api/health`, SPA fallback on `/my-trips/:id`, and JSON `404` on `/api/does-not-exist`
- **Production build (`npm run build`):** **Passed** (`2.19s`)
- **Security audit (`@libsql/client` install):** **`0 vulnerabilities`**

---

## 5. Live Remote Turso Cloud Free Integration Results (Singapore)

Executed against the configured remote `libsql:` database (**no credentials printed or exposed**).

### Database Schema & Migrations
- **Connection dialect:** `libsql` (`PRAGMA foreign_keys` = `1` enforced natively on Turso)
- **Migrations verified (`schema_migrations`):** `001_auth.sql`, `002_trips.sql`, `003_trip_operations.sql`, `004_group_manager.sql`
- **Idempotent migration rerun:** Passed on reconnect (`schema_migrations` remained at `4` rows, `0` errors)
- **Tables verified (9 / 9):** `schema_migrations`, `users`, `sessions`, `trips`, `trip_generation_requests`, `trip_travellers`, `trip_expenses`, `trip_expense_shares`, `trip_payments`

### End-to-End Remote Feature Checks (Disposable QA Data)
- **Unified production hosting:** `GET /api/health` → `200 { status: 'ok', database: 'libsql' }`, React Router SPA fallback `/my-trips/:id` → `200 text/html`, unknown `/api/does-not-exist` → `404` JSON
- **Authentication & cookies:** Registration (`201`, atomic user+session creation), `HttpOnly; Secure` cookies in `NODE_ENV=production`, duplicate email (`409`), logout (`200`), login (`200`), refresh-token rotation (`200`) + old refresh token replay rejected (`401`)
- **Trips & idempotency:** Trip creation + idempotent replay returned identical `tripId` with `1` stored trip (no duplicate)
- **User ownership isolation:** Second disposable user received `404` attempting to read, edit, delete, or access Expense Tracker endpoints on the first user's trip
- **Expense Tracker & regeneration:** Auto-initialized 5 travellers, renamed traveller, created `₹22,000` equal expense (`₹4,400/person`) with idempotent replay, recorded full (`₹4,400`) + partial (`₹2,000`) payments with idempotent replay (`₹6,400` collected / `₹15,600` pending), archive-safe removal preserving payment history, and in-place itinerary regeneration preserving `tripId`, expenses, and payments
- **Persistence across disconnect/reconnect:** Fresh `createStore()` connection confirmed trip, 5 travellers (1 archived), 1 expense, and 2 payments persisted remotely in Turso
- **Real production startup (`node server/index.js`, `NODE_ENV=production`, `PORT=3099`):** Started cleanly (`stderr` empty, logged `listening on port 3099 (db=libsql)`), returned `200 { status: 'ok', database: 'libsql' }` on `/api/health`, and exited cleanly on `SIGTERM`

### Remote Latency Summary (Local → Turso Singapore)
- Initial connect & migrate: ~3.6s–4.2s
- Reconnect (idempotent migration check): ~1.5s
- Auth registration / trip write / group read round-trips: ~1.2s–3.0s
- Production server startup (`node server/index.js`): ~4.0s
*(Latency will drop significantly once the Render Free Web Service runs in the same Singapore region.)*

### Cleanup & Repository Protection
- **Remote Turso cleanup:** Removed all disposable integration-test users; cascade delete left all user-data tables empty (`schema_migrations` retained with all 4 migrations).
- **Local SQLite database:** Preserved untouched and excluded from Git (not uploaded, deleted, or modified).
- **Environment files:** `server/.env` and real secret files are excluded by `.gitignore` and untracked.

---

## 6. Remaining Steps Before Going Live

1. **Create the Render Free Web Service** (Singapore region), configure the environment variables listed in Section 3 (setting `FRONTEND_ORIGIN` to the assigned `https://...onrender.com` URL after creation), and deploy from `main`.
2. **Post-deploy smoke check:** Verify `https://<service>.onrender.com/api/health`, login/signup, live Gemini itinerary generation, Expense Tracker, and PDF download over HTTPS.
3. **Free-tier expectations:**
   - Render Free Web Services sleep after ~15 minutes of inactivity (first request takes ~30–60s cold start).
   - Free-tier Gemini quotas may throttle bursts; deterministic fallbacks protect destination/circuit discovery.
   - Set a quota/usage alert in Google AI Studio.
   - Local development SQLite database is excluded from Git and untouched.
