# TripPartner — Pre-Deployment Security Audit & Repository Cleanup Report

**Date:** 2026-12-25  
**Project Root:** `trippartner/`  
**Scope:** Security audit, Git repository protection, disposable file cleanup, production readiness review, and full regression verification.  
**Status:** No secrets exposed, not pushed to GitHub, not deployed.

---

## 1. Security Audit Results

| Area | Status | Verified Details |
|---|---|---|
| Secret Exposure (`src/`, `shared/`, `dist/`) | **PASS** | `0` occurrences of `GEMINI_API_KEY`, `JWT_SECRET`, `AIza…`, or private keys in frontend source or shared code. `server/.env` is strictly server-side and excluded from Git. |
| Password Hashing | **PASS** | Salted `crypto.scrypt` (`N=32768`, `r=8`, `p=1`, 64-byte key, 16-byte random salt) verified with `timingSafeEqual` (`server/auth/crypto.js`). |
| JWT & Sessions | **PASS** | `HS256` access tokens (`15m` TTL, `iss`/`aud`/`sid`/`sub` verified in `server/auth/tokens.js`) + rotated `SHA-256`-hashed refresh tokens (`30d` TTL) stored in SQLite. |
| Cookie Security | **PASS** | `HttpOnly` cookies; `Secure` enforced when `NODE_ENV=production`; `COOKIE_SAME_SITE=none` explicitly rejected if not in production (`server/app.js:35-38`). |
| CSRF & CORS | **PASS** | Double-submit HMAC-signed CSRF token (`trippartner-csrf-v1`, `timingSafeEqual`) + strict single-origin CORS (`FRONTEND_ORIGIN`, `credentials: true`). |
| Authorization & Ownership | **PASS** | `/api/trips`, `/api/trips/:tripId/group`, `/api/assistant`, and `POST /api/itinerary` (`mode: 'itinerary'`) require valid session + CSRF. All trip/group/assistant queries enforce UUID regex validation and owner scoping (`findByIdForUser`). |
| SQL Injection | **PASS** | Parameterized queries across `server/db/sqlite.js` and routes; `0` interpolated SQL statements detected. |
| XSS & Dangerous APIs | **PASS** | `0` uses of `dangerouslySetInnerHTML`, `innerHTML`, `outerHTML`, `document.write`, `eval(`, or `new Function` in `src/`. |
| Input Validation & Payload Cap | **PASS** | `express.json({ limit: '32kb' })`; strict field/schema validation on auth, trips, Expense Tracker, itinerary, and assistant. |
| Rate Limiting & Gemini Abuse | **PASS (Hardened)** | Per-IP rate limit on `/api/auth/login` & `/api/auth/register` (`25 / 15m`), per-user limit on `/api/assistant/chat` (`12 / 60s`), and **newly added** per-IP/user limit on `POST /api/itinerary` (`30 / 60s`, returning `429` + `Retry-After`). |
| Response Security Headers | **PASS (Hardened)** | `x-powered-by` disabled; added `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, and `Referrer-Policy: strict-origin-when-cross-origin`. |
| Logging Hygiene | **PASS** | `0` `console.log`/`console.debug` in `src/`; `0` password/token/secret/cookie log statements in `server/`. |
| Dependency Vulnerabilities | **PASS** | `npm audit --omit=dev` → **`0 vulnerabilities`** (frontend) and **`0 vulnerabilities`** (backend). No breaking upgrades applied. |

---

## 2. Issues Found & Fixed

1. **Public Gemini endpoints lacked rate limiting (`server/app.js`):** Added a lightweight sliding-window rate limiter (`30 req / 60s` per user ID or IP, returning `429` + `Retry-After`) on `POST /api/itinerary` to protect Gemini quota from automated bursts while keeping normal UX and tests unblocked.
2. **Missing reverse-proxy trust (`server/app.js`):** Added `app.set('trust proxy', 1)` when `NODE_ENV=production` so per-IP rate limiting reads the real client IP behind Render/Railway/Fly.io/Nginx proxies.
3. **Missing baseline HTTP security headers (`server/app.js`):** Added `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, and `Referrer-Policy: strict-origin-when-cross-origin`.
4. **Incomplete `.gitignore`:** Expanded `.gitignore` to exclude `.env.*` (preserving `.env.example` and `server/.env.example`), `*.sqlite*`, `*.db*`, `server/data/`, `*.bak`, `*.tmp`, `*.pdf`, `coverage/`, `playwright-report/`, `test-results/`, `browser_evidence/`, `scratch/`, and `Thumbs.db`.
5. **Disposable backup source files inside `server/`:** Removed unreferenced `server/routes/itinerary.js.bak` and `server/trips.test.js.bak`.

---

## 3. Files Modified or Removed

- **Modified:**
  - `.gitignore` (comprehensive secret, database, build, log, and QA exclusions)
  - `server/app.js` (`trust proxy`, security headers, `POST /api/itinerary` rate limiter)
- **Removed (confirmed disposable):**
  - `server/routes/itinerary.js.bak`
  - `server/trips.test.js.bak`
- **Created:**
  - `PRE_DEPLOYMENT_AUDIT.md`
- **Preserved untouched:**
  - `server/data/trippartner.sqlite` (+ `-wal` / `-shm`) and `server/data/backups/`
  - `.env.example`, `server/.env.example`, and `server/.env` (never read or modified)
  - All source code features, migrations (`001`–`004`), tests, assets, and documentation.

---

## 4. GitHub Upload Readiness

- **Current Git state:** **No `.git` repository is initialized** in `trippartner/` yet (`NO_GIT_REPO`). Therefore, **zero secrets or database files have ever been committed**.
- **Safe `.env.example` files verified:**
  - Root `.env.example` contains only `VITE_API_BASE_URL=http://localhost:3001`.
  - `server/.env.example` contains only placeholder values (no real keys/secrets).
- **Recommended first Git initialization checklist (when ready):**
  1. `git init`
  2. `git status` — confirm `server/.env`, `server/data/`, `node_modules/`, and `dist/` do **not** appear.
  3. Commit and push to your private/public repository.

---

## 5. Production Deployment Readiness

### Architecture & Configuration Check
- **Configurable URLs:** Frontend uses `VITE_API_BASE_URL` (`src/apiBase.js`); backend uses `PORT` (`server/index.js`), `FRONTEND_ORIGIN` (`server/app.js`), and `DATABASE_PATH` (`server/db/sqlite.js`).
- **Reverse Proxy & HTTPS Cookies:** Set `NODE_ENV=production` behind HTTPS. `app.set('trust proxy', 1)` ensures accurate client IPs.
  - **Same-site / subdomain deployment** (e.g., `app.example.com` + `api.example.com`): `COOKIE_SAME_SITE=lax` works cleanly.
  - **Cross-site deployment** (e.g., Vercel frontend + Render/Railway backend on different apex domains): set `COOKIE_SAME_SITE=none` (requires HTTPS; already enforced by `server/app.js`).
- **Persistent SQLite Hosting Requirement (Important):**
  - `better-sqlite3` stores state in a single file with WAL mode (`DATABASE_PATH`). **Do NOT deploy the backend on ephemeral/serverless filesystems** (e.g., Vercel Functions or AWS Lambda) without switching databases, or saved trips/users will be wiped on restart.
  - Use a host with a **persistent mounted volume/disk**: **Render (Persistent Disk)**, **Railway (Volume)**, **Fly.io (Volume)**, or a **VPS** (e.g., DigitalOcean/Hetzner + Nginx/Caddy). Point `DATABASE_PATH=/data/trippartner.sqlite` to the persistent mount and schedule periodic SQLite backups.
- **SPA Frontend Route Refreshing:**
  - `src/AppRoutes.jsx` uses React Router (`BrowserRouter`) routes (`/`, `/login`, `/signup`, `/profile`, `/my-trips`, `/my-trips/:id`).
  - Configure your static host to rewrite all non-file paths to `/index.html` (e.g., Netlify `_redirects`, Vercel `rewrites`, Cloudflare Pages SPA fallback, or Nginx `try_files $uri /index.html`).
- **Health Check Endpoint:** `GET /api/health` returns `{"status":"ok"}`.
- **Gemini Quota Controls:** Bounded 3-attempt fallback retries, minimal thinking config on recommendations/itineraries, `store: false` on assistant chat, per-user/IP rate limits on `/api/itinerary` and `/api/assistant/chat`, and automatic deterministic catalogue fallback on AI failures.

### Deployment Blockers (Pre-Launch Checklist)
No **code** blockers remain. Before going live, you will need to:
1. Provision a **persistent disk** for SQLite on your chosen backend host and set `DATABASE_PATH` to that path.
2. Add an **SPA rewrite rule** (`/* → /index.html`) on your frontend host.
3. Configure **production env vars** (see Section 6) with HTTPS enabled on both frontend and backend origins.
4. Set a **Gemini billing/quota alert** in Google AI Studio / Google Cloud Console.

---

## 6. Required Environment Variable Names (No Values)

**Frontend (`.env` / hosting build settings):**
- `VITE_API_BASE_URL`

**Backend (`server/.env` / hosting runtime settings):**
- `GEMINI_API_KEY`
- `JWT_SECRET` *(minimum 32 random bytes)*
- `PORT`
- `FRONTEND_ORIGIN` *(exact HTTPS origin of deployed frontend, no trailing slash)*
- `DATABASE_PATH` *(path on persistent storage volume)*
- `NODE_ENV` *(`production`)*
- `COOKIE_SAME_SITE` *(`lax` or `none` if cross-site over HTTPS)*
- Optional model overrides: `GEMINI_MODEL`, `GEMINI_RECOMMENDATION_FALLBACK_MODEL`, `GEMINI_ITINERARY_MODEL`, `GEMINI_ITINERARY_FALLBACK_MODEL`, `GEMINI_ASSISTANT_MODEL`, `GEMINI_ASSISTANT_FALLBACK_MODEL`

---

## 7. Remaining Limitations & Recommendations

1. **In-memory rate limiting:** Auth, assistant, and itinerary rate-limit maps reset on server restart and are single-instance only (adequate for a single persistent SQLite node; use Redis if scaling horizontally later).
2. **No automated live-GPS/fare API:** Circuit distances, durations, and fares remain clearly labelled conservative estimates.
3. **Chunk size advisory:** `itineraryPdf` (`pdfmake`) is lazy-loaded (`2.20 MB` / `1.05 MB` gzip) and does not affect initial page load; `index.js` is `548.75 kB` / `160.93 kB` gzip.
4. **Optional future enhancements:** Add `helmet` if stricter CSP headers are desired after verifying external Wikimedia image domains and Google Fonts; add automated off-host SQLite backup cron on your hosting volume.
5. **Minor asset note:** `Kushalnagar` and `Honnavar` may fall back to neutral placeholders when Wikimedia lookups miss; `src/assets/hero.png`, `react.svg`, and `vite.svg` remain untouched (confirm manually before removing).

---

## 8. Final Automated Test Results (Post-Hardening)

| Check | Command | Result | Duration |
|---|---|---|---|
| Frontend lint | `npm run lint` (`oxlint`) | **0 warnings, 0 errors** (64 files) | `0.80s` |
| Frontend tests | `node --test src/*.test.js` | **26 / 26 passed** | `4.63s` |
| Backend tests | `npm --prefix server test` | **68 / 68 passed** | `24.68s` |
| Production build | `npm run build` (`vite build`) | **Passed** | `4.16s` |
| FE Dependency Audit | `npm audit --omit=dev` | **0 vulnerabilities** | — |
| BE Dependency Audit | `npm --prefix server audit --omit=dev` | **0 vulnerabilities** | — |

---

## 9. Recommended Next Steps

1. Initialize Git, review `git status` against `.gitignore`, and push to GitHub.
2. Deploy frontend to a static host with SPA fallback (`/* → /index.html`) and `VITE_API_BASE_URL` pointing to your HTTPS backend.
3. Deploy backend to a Node host with a persistent volume (e.g., Render Disk / Railway Volume / Fly Volume / VPS) with `NODE_ENV=production`, `DATABASE_PATH`, `FRONTEND_ORIGIN`, strong `JWT_SECRET`, and `GEMINI_API_KEY`.
4. Smoke-test `/api/health`, login/logout cookies across origins, route refresh on `/my-trips`, itinerary generation, Expense Tracker persistence, PDF export, and AI assistant after deployment.
