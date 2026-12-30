# TripPartner — Comprehensive Security Audit Report

**Date:** 2026-12-30  
**Scope:** Local repository (`trippartner/`), Git history, built frontend bundles, npm dependencies, and safe non-destructive checks against production.  
**Production URL:** `https://trippartner-8h1p.onrender.com`  
**Repository:** `https://github.com/Jaswaa/TripPartner`  
**Mode:** Audit only (no application code modified, no credentials changed, no packages installed, nothing pushed).

---

## Executive Summary

Overall, TripPartner has a **strong security foundation** for its core user data: passwords use strong salted `scrypt` hashing, sessions use short-lived `HS256` JWTs paired with database-backed rotating refresh tokens in `HttpOnly; Secure; SameSite=Lax` cookies, CSRF uses HMAC-signed double-submit tokens plus exact `Origin` validation, every SQL query is parameterized, every trip/expense/payment query is scoped by `user_id`, both npm dependency trees report **0 vulnerabilities**, and **no real secrets** were found in source code, built bundles (`dist/` and live production JS), or Git history.

The beta-user perception that *"API endpoints are exposed"* likely stems from two things:
1. **Expected browser-visible endpoints** (`/api/health`, `/api/auth/csrf`, `/api/itinerary`, etc.) appearing in DevTools Network tab — these are **not** vulnerabilities by themselves.
2. **One genuine High-severity gap (`SEC-01`)**: `POST /api/itinerary` skips authentication, `Origin`, and CSRF checks for `budget-assessment`, `recommendations`, and `circuit-recommendations` modes, allowing anonymous callers to consume Gemini API quota.

### Severity Breakdown

| Severity | Count | Summary |
|---|---|---|
| **Critical** | 0 | No leaked secrets, no unauthenticated private-data access, no SQLi/XSS/IDOR, no vulnerable dependencies. |
| **High** | 1 | Unauthenticated, CSRF-less AI quota consumption on non-`itinerary` modes of `POST /api/itinerary`. |
| **Medium** | 4 | Rate-limiting architecture & unbounded Map memory leak; unbounded `travellers` input causing DB row-explosion DoS; missing HSTS/CSP/Permissions-Policy headers; email change without re-authentication or verification. |
| **Low** | 5 | No refresh-token reuse/family revocation; account enumeration on register/profile; minor stack/quota info in responses; free-text category keys in plain object; local-vs-production drift before chunked-itinerary deploy. |

---

## 1. Confirmed Vulnerabilities & Findings

### `SEC-01` — Unauthenticated & CSRF-Less AI Quota Consumption on `POST /api/itinerary`
- **Severity:** **High**
- **Affected Files & Endpoints:**
  - `server/app.js` (lines 178–193)
  - `server/routes/itinerary.js` (lines 877–993, 1422–1453)
  - Endpoint: `POST /api/itinerary` with `mode` set to `"budget-assessment"`, `"recommendations"`, or `"circuit-recommendations"`
- **Evidence & Non-Destructive Reproduction:**
  - Code in `server/app.js`:
    ```js
    const mode = request.body?.mode ?? 'itinerary'
    if (request.method !== 'POST' || mode !== 'itinerary') {
      return next()
    }
    ```
  - Live non-destructive verification against `https://trippartner-8h1p.onrender.com` (empty required fields so zero Gemini calls were triggered):
    - `POST /api/itinerary` with `{"mode":"itinerary"}` → **`401 Unauthorized`** (`"Please sign in to continue."`)
    - `POST /api/itinerary` with `{"mode":"budget-assessment"}` → **`400 Bad Request`** (field validation errors — proving authentication, `Origin`, and CSRF checks were bypassed)
    - `POST /api/itinerary` with `{"mode":"recommendations"}` → **`400 Bad Request`** (same bypass)
  - Furthermore, `recommendations` and `circuit-recommendations` invoke `requestGeminiWithFallback`, which can trigger **up to 4 upstream Gemini calls per request** (primary + retry + fallback + retry), and `budget-assessment` leaves `generationConfig` as `undefined` (`server/routes/itinerary.js:983-993`) with no `max_output_tokens`, no `thinking_level: 'minimal'`, and a 65-second request timeout.
- **Impact:** Any automated script or unauthenticated user can bypass the UI and exhaust the free-tier `GEMINI_API_KEY` quota, causing service degradation or outage for legitimate users.
- **Recommended Fix:**
  1. Require `Origin` validation + CSRF token (`requireTrustedOriginAndCsrf`) on **all** `POST /api/itinerary` modes (even if kept public for the pre-signup discovery wizard).
  2. Decide whether pre-login discovery really needs live Gemini calls:
     - **Option A (Strongest, zero-cost):** Serve unauthenticated `recommendations` and `circuit-recommendations` from the curated deterministic catalogue (`getCatalogueRecommendationResponse` / `getDeterministicCircuitResponse`) and `budget-assessment` from `estimateOfflineBudget` — reserve live Gemini ranking/assessment for authenticated users only.
     - **Option B (Public AI kept):** Enforce a tight per-IP limit (e.g., `5 req / 10 min` + global daily AI budget cap), add Cloudflare Turnstile (free tier) or Vercel BotID before invoking Gemini, and set `max_output_tokens` + `thinking_level: 'minimal'` + a `15s` timeout on `budget-assessment`.
  3. Keep `mode: 'itinerary'` strictly behind `requireAuth` + `requireTrustedOriginAndCsrf` (already enforced).

---

### `SEC-02` — Rate-Limiting Gaps, Misplaced Middleware & Unbounded In-Memory Map
- **Severity:** **Medium**
- **Affected Files & Endpoints:**
  - `server/app.js` (lines 148–166, 178)
  - `server/routes/auth.js` (lines 31–52, 202–212, 340, 399, 439)
  - `server/routes/assistant.js` (lines 147–174)
- **Evidence:**
  1. **Memory leak:** `itineraryRateBuckets` (`server/app.js:148`) is a `Map` that **never evicts expired keys** (unlike the auth and assistant limiters, which periodically clean up). Many unique IPs over time can exhaust Render Free's 512 MB memory limit.
  2. **Wrong middleware order:** `checkItineraryRateLimit` runs **before** `requireAuth` (`server/app.js:178`), so `request.user?.id` is always `undefined`. Every itinerary request falls back to IP-only bucketing — NAT/campus users share one bucket, and authenticated abusers on rotating IPs bypass per-user limits.
  3. **High burst ceiling + chunk amplification:** `ITINERARY_RATE_LIMIT = 30 / 60s`. In the **uncommitted local changes** (`ITINERARY_MAX_DAYS = 30`, `ITINERARY_CHUNK_SIZE = 5`), one 30-day itinerary triggers **6 sequential Gemini calls** (up to 24 with retries/fallbacks). At 30 req/min, a single user/IP could trigger **180–720 Gemini calls/min**.
  4. **Un-limited auth endpoints:** `POST /api/auth/refresh`, `POST /api/auth/logout`, and `PATCH /api/auth/me` have no rate limiting.
  5. **IP-only login limit:** `POST /api/auth/login` allows `25 / 15m` per IP with no per-account/email throttling, weakening defense against distributed credential stuffing.
  6. **Ephemeral storage:** All limiters live in process memory and reset whenever Render Free sleeps, restarts, or redeploys.
- **Recommended Fix:**
  1. Prune expired entries in `itineraryRateBuckets` (or replace all in-memory limiters with a shared helper using periodic cleanup + max bucket size cap).
  2. Run per-user rate limiting **after** `requireAuth` for `mode: 'itinerary'` (e.g., `5–6 / 10 min` and `20 / day` per user, plus a stricter global cap for free-tier Gemini), and keep a tight per-IP limit for any unauthenticated discovery calls.
  3. Add rate limiting on `/api/auth/refresh`, `/api/auth/logout`, and `PATCH /api/auth/me`, and add per-account (`ip + email` and `email`) throttling/backoff on `/api/auth/login`.
  4. Persist daily AI usage counters in Turso (e.g., `ai_usage_daily` table) so limits survive Render Free restarts and sleep cycles.

---

### `SEC-03` — Missing Upper Bounds on `travellers` and `budget` (Resource Exhaustion DoS)
- **Severity:** **Medium**
- **Affected Files & Endpoints:**
  - `server/routes/trips.js` (lines 41–52)
  - `server/routes/itinerary.js` (lines 690–702)
  - `server/db/sqlite.js` (lines 539–552)
  - `server/db/libsql.js` (lines 392–400)
  - `server/routes/group.js` (lines 110–141, 239–321, 418–485)
- **Evidence:**
  - Both `PATCH /api/trips/:id` and `POST /api/itinerary` validate `travellers` as `Number.isSafeInteger(value) && value >= 1` with **no maximum**.
  - `GET /api/trips/:tripId/group` calls `ensureInitialTravellers({ count: trip.travellers })`, which loops `count` times inserting rows into `trip_travellers` inside a single write transaction.
  - Setting `travellers` to an extreme integer (e.g., `100000`) via `PATCH /api/trips/:id` and then hitting `GET /api/trips/:tripId/group` can hang the server and consume Turso free-tier storage quotas.
  - Similarly, `budget` has no realistic upper bound, and Group Manager endpoints do not cap maximum travellers/expenses/payments per trip.
- **Recommended Fix:**
  - Enforce sensible upper bounds in both `server/routes/trips.js` and `server/routes/itinerary.js` (e.g., `travellers` between `1` and `50`, `days` between `1` and `30`, `budget` up to e.g. `100_000_000`).
  - Cap `ensureInitialTravellers` defensively (`Math.min(50, Math.max(1, Number(count) || 1))`) and enforce reasonable per-trip limits on travellers (e.g., `100`), expenses (e.g., `500`), and payments (e.g., `1,000`).

---

### `SEC-04` — Missing HTTP Security Headers (`HSTS`, `CSP`, `Permissions-Policy`)
- **Severity:** **Medium**
- **Affected Files:** `server/app.js` (lines 95–100)
- **Evidence (Verified Live on Production):**
  - **Present:** `x-content-type-options: nosniff`, `x-frame-options: DENY`, `referrer-policy: strict-origin-when-cross-origin`, `x-powered-by` disabled.
  - **Missing:** `Strict-Transport-Security`, `Content-Security-Policy`, `Permissions-Policy`, `Cross-Origin-Opener-Policy`.
- **Impact:** Without HSTS, first-time plain-HTTP navigations are not pinned to HTTPS by browsers. Without CSP, there is no defense-in-depth layer mitigating injected scripts or unexpected third-party resource loads.
- **Recommended Fix:**
  - Add in `server/app.js` (when `nodeEnvironment === 'production'` for HSTS):
    - `Strict-Transport-Security: max-age=31536000; includeSubDomains`
    - `Permissions-Policy: camera=(), microphone=(), geolocation=()`
    - `Cross-Origin-Opener-Policy: same-origin`
    - `Content-Security-Policy` allowing only TripPartner's needed origins: `'self'` for scripts/connect (plus Wikimedia/Wikipedia image/API origins used by `destinationImages.js` and Google Fonts origins in `index.html`). Start in `Content-Security-Policy-Report-Only` to confirm PDF export (`pdfmake`) and image loading work cleanly, then enforce.

---

### `SEC-05` — Email Address Change Without Re-Authentication or Ownership Verification
- **Severity:** **Medium**
- **Affected Files & Endpoints:** `server/routes/auth.js` (lines 439–511), `PATCH /api/auth/me`
- **Evidence:** An authenticated request can immediately overwrite `users.email_normalized` with any unregistered email address without verifying the current password or confirming ownership of the new email address.
- **Impact:** If a session is briefly exposed (e.g., unlocked shared device or compromised cookie), an attacker can silently take over the account by changing its email — an impact that increases significantly once forgot-password recovery is introduced.
- **Recommended Fix:**
  - Require `currentPassword` (for password-enabled accounts) when changing email.
  - Send a single-use verification link to the new email address before swapping `email_normalized`, and notify the old email address.
  - Optionally revoke other active sessions when email or password changes.

---

### `SEC-06` — No Refresh-Token Reuse Detection or Session Cleanup
- **Severity:** **Low**
- **Affected Files:** `server/routes/auth.js` (lines 340–397), `server/db/sqlite.js` (lines 158–165), `server/db/libsql.js` (lines 256–264)
- **Evidence:** `rotateRefreshToken` updates `sessions.refresh_token_hash` in-place. Replaying an old refresh token is properly rejected with `401`, **but** the server cannot distinguish a stolen/replayed old token from an unknown token, so it cannot automatically revoke the active session family. Additionally, expired/revoked rows in `sessions` are never pruned, and there is no "Sign out of all devices" endpoint.
- **Recommended Fix:**
  - Add a `session_family_id` or `refresh_token_history` lookup so replay of a previously rotated token immediately revokes all sessions in that family.
  - Periodically delete expired/revoked sessions (e.g., on startup or daily cleanup query).
  - Add `POST /api/auth/logout-all` to revoke all sessions for `request.user.id`.

---

### `SEC-07` — Account Enumeration on Registration & Profile Update
- **Severity:** **Low**
- **Affected Files & Endpoints:** `server/routes/auth.js` (lines 266–271, 483–489)
- **Evidence:** `POST /api/auth/register` and `PATCH /api/auth/me` return `409 Conflict` with `"An account with this email already exists."` (Note: `POST /api/auth/login` properly prevents both message and timing enumeration using a dummy `scrypt` hash.)
- **Impact:** Attackers can check whether specific email addresses are registered on TripPartner.
- **Recommended Fix:** Acceptable short-term UX trade-off on beta signup if paired with strict rate limiting/CAPTCHA. Long-term (once email sending is added for forgot-password), return a generic response and notify existing email owners via email instead.

---

### `SEC-08` — Minor Information Disclosure in Health & Error Responses
- **Severity:** **Low**
- **Affected Files & Endpoints:**
  - `server/app.js` (lines 110–112, 124, 133, 142, 186)
  - `server/routes/auth.js` (line 220)
  - `server/routes/itinerary.js` (lines 873, 1867)
- **Evidence:**
  - `GET /api/health` returns `{"status":"ok","database":"libsql"}` (discloses database dialect).
  - `server/routes/itinerary.js:873` references `server/.env` if `GEMINI_API_KEY` is missing; line `1867` reveals `"Gemini quota for this project is currently exhausted. Check the AI Studio rate limits..."`.
  - Misconfiguration `503` messages mention `JWT_SECRET`.
- **Recommended Fix:** Return `{"status":"ok"}` from `/api/health` (log dialect server-side only) and return generic user-facing messages (`"The planning service is temporarily unavailable."`) instead of internal env var names, file paths, or provider quota details.

---

### `SEC-09` — Free-Text Expense Category Keys Assigned on Plain Object
- **Severity:** **Low**
- **Affected Files:** `server/routes/group.js` (lines 266, 340, 463, 528), `shared/groupFinance.js` (lines 265–268, 287–290)
- **Evidence:** User-supplied `category` strings (up to 60 chars) are not validated against `EXPENSE_CATEGORIES` and are assigned onto `entry.byCategory = {}` with bracket notation (`entry.byCategory[cat.category] = ...`). While this does **not** cause global prototype pollution (only mutates that transient per-traveller object if `category === '__proto__'`), it is defensive hygiene to fix.
- **Recommended Fix:** Use `Object.create(null)` or `Map` inside `buildGroupDashboard`, and optionally restrict or reject reserved keys (`__proto__`, `constructor`, `prototype`) in `server/routes/group.js`.

---

### `SEC-10` — Local-vs-Production Drift & Unverified Dashboard Controls
- **Severity:** **Low (Operational)**
- **Evidence:**
  - Production `last-modified` header is `Fri, 25 Dec 2026 09:10:28 GMT` (`14:40 IST`), matching commit `d3a3ac5`.
  - The local workspace has **9 modified files + 1 untracked test** (`15:02 IST`) adding chunked 30-day itinerary generation (`ITINERARY_MAX_DAYS = 30`), timeout/retry updates, and city-name normalization — **not yet deployed**.
  - External dashboard settings in **Render**, **Turso**, and **Google AI Studio** cannot be inspected from outside and require manual owner verification (checklist in Section 4).
- **Recommended Fix:** Address `SEC-01`, `SEC-02`, and `SEC-03` **before** deploying the chunked 30-day itinerary update, because chunking multiplies per-request Gemini calls.

---

## 2. False Positives & Public-by-Design Endpoints

These items may look alarming during casual inspection or automated scanning, but are **confirmed NOT to be vulnerabilities**:

| Item | Why It Is NOT a Vulnerability |
|---|---|
| `Select-String` hit for `AIza...` in `dist/assets/itineraryPdf-CJXP8wSk.js` | PowerShell `Select-String` is case-insensitive by default and matched random base64 substrings inside `pdfmake`'s embedded Roboto fonts. A case-sensitive regex scan returned **0 matches** across all local `dist/` assets and the live production bundle (`index-CN2mdrpf.js`, 548,421 bytes). |
| `libsql://` match in Git commit `115cc4b` | All 4 occurrences are documentation/test placeholders (`libsql://...`, `libsql://your-db-name.turso.io`, `libsql://example-db.turso.io`). No real Turso URL or token was ever committed. |
| `OPTIONS` CORS preflight showing `Access-Control-Allow-Origin: https://trippartner-8h1p.onrender.com` for an untrusted `Origin: https://evil.example` | Expected behavior of the `cors` package with a fixed origin string. Because the returned header does **not** match `https://evil.example` and is not `*`, browsers block cross-origin reads. State-changing routes also reject mismatched `Origin` headers server-side with `403`. |
| Publicly visible `/api/health`, `/api/auth/csrf`, `/api/auth/login`, `/api/auth/register`, `/api/auth/refresh`, `/api/auth/logout` | Required for any web app to function; seeing endpoint URLs in browser DevTools is normal. Auth/session/CSRF protections are properly enforced server-side. |
| `trip_csrf` cookie has `httpOnly: false` | Intentional requirement of the double-submit cookie pattern so the React frontend can read/match the CSRF token. It carries **no** authentication privilege and is HMAC-signed with a key derived from `JWT_SECRET`. |
| `sessionStorage` usage (`pendingItinerary.js`, `operationKeys.js`) | Stores only non-sensitive trip form drafts and UUID idempotency keys (cleared on tab close). Auth tokens are **never** stored in `localStorage` or `sessionStorage`. |
| `npm` dependency audit | Both frontend (`156` packages) and server (`131` packages) reported **0 known vulnerabilities**. |

---

## 3. Security Features Already Implemented (Verified)

| Area | Status | Verified Implementation |
|---|---|---|
| **Secrets & Bundle Hygiene** | Strong | `0` API keys, JWTs, `libsql://` URLs, or server env references in local `dist/` or live `index-CN2mdrpf.js`. Zero `.env`/`.sqlite`/`.db` files ever committed in Git history. `.gitignore` excludes `.env*`, `*.sqlite*`, `*.db*`, `server/data/`. |
| **Password Hashing** | Strong | Salted `crypto.scrypt` (`N=32768, r=8, p=1`, 64-byte key, 16-byte salt) verified with `timingSafeEqual` (`server/auth/crypto.js`). Dummy hash check on unknown email login mitigates timing attacks. Password length 12–128 chars. |
| **JWT & Sessions** | Strong | `HS256` access tokens (`15m` TTL, `iss`, `aud`, `sub`, `sid` validated via `jose`), `JWT_SECRET >= 32 bytes` enforced, server-side session lookup on every authenticated request, `SHA-256`-hashed `30d` refresh tokens with atomic conditional rotation. |
| **Cookie Security** | Strong | Live production `/api/auth/csrf` confirmed `Secure; SameSite=Lax; Path=/api; Cache-Control: no-store`. `trip_access` (`Path=/api`) and `trip_refresh` (`Path=/api/auth`) are `HttpOnly`. `SameSite=None` rejected unless `NODE_ENV=production`. |
| **CSRF & CORS** | Strong | Exact `Origin === frontendOrigin` check + HMAC-signed double-submit CSRF token verified with `timingSafeEqual`. Strict single-origin CORS (`credentials: true`). |
| **Protected Endpoint Rejection** | Verified Live | Unauthenticated requests rejected with `401` on `GET /api/trips`, `GET /api/auth/me`, `GET /api/trips/:id/group`, `POST /api/assistant/chat`, and `POST /api/itinerary` (`mode: "itinerary"`). |
| **Authorization / IDOR Protection** | Strong | All trip, traveller, expense, payment, and assistant queries enforce UUID regex validation and owner scoping (`WHERE ... AND user_id = ?`). |
| **SQL Injection** | Strong | 100% parameterized prepared statements across both `server/db/sqlite.js` and `server/db/libsql.js`. |
| **XSS & Link Safety** | Strong | Zero uses of `dangerouslySetInnerHTML`, `innerHTML`, `outerHTML`, `document.write`, `eval(`, or `new Function`. All `target="_blank"` anchors use `rel="noopener noreferrer"` or `rel="noreferrer"`. |
| **Request Size & Prompt Hygiene** | Strong | `express.json({ limit: '32kb' })`; `store: false` on Gemini calls; explicit untrusted-data framing in prompts; API-key/JWT redaction in server error logs (`redactSensitiveErrorText`). |
| **Idempotency** | Strong | Scoped `Idempotency-Key` + `request_hash` deduplication for itinerary generation (including in-flight deduplication), expenses, and payments. |
| **Baseline Headers & Proxy** | Good | `x-powered-by` disabled, `trust proxy = 1` in production, `nosniff`, `DENY`, `strict-origin-when-cross-origin` verified live. |
| **Dependency Health** | Clean | `npm audit` → **0 vulnerabilities** (frontend & server). |

---

## 4. Production Configuration & Local-vs-Production Checklist

### Verified Live (`https://trippartner-8h1p.onrender.com`)
- HTTPS enforced via Cloudflare + Render (`x-render-origin-server: Render`).
- Turso/libSQL active (`GET /api/health` → `database: "libsql"`).
- `NODE_ENV=production` active (`Secure` cookie flag observed on `/api/auth/csrf`).
- `COOKIE_SAME_SITE=lax` active (matching unified same-origin hosting).
- `FRONTEND_ORIGIN` correctly locked to `https://trippartner-8h1p.onrender.com`.

### Differences Between Local and Production
| Aspect | Local Development | Production (Render + Turso) |
|---|---|---|
| Database | Local SQLite (`server/data/trippartner.sqlite`) | Remote Turso cloud (`libsql`) |
| Cookies | `Secure: false` (HTTP `localhost`) | `Secure: true; SameSite=Lax` (HTTPS) |
| API Hosting | Separate origins (`localhost:5173` → `localhost:3001`) | Unified same-origin (`dist/` served by Express) |
| Rate Limits | In-memory (persists while dev server runs) | In-memory (resets on Render Free sleep/restart) |
| Code Version | Includes uncommitted chunked 30-day itinerary changes | Deployed from commit `d3a3ac5` (`Dec 25, 2026 09:10 UTC`) |

### Manual Checks to Perform in Provider Dashboards (Not Accessible Externally)
- **Render Dashboard:** Confirm `JWT_SECRET` is randomly generated (≥ 32 bytes), `NODE_ENV=production`, `COOKIE_SAME_SITE=lax`, `FRONTEND_ORIGIN` has no trailing slash, and `ALLOW_LOCAL_SQLITE` is unset/`false`.
- **Turso Dashboard:** Confirm `TURSO_AUTH_TOKEN` is scoped to the **single** TripPartner database (not org-wide admin), note token expiration/rotation schedule, and verify backups/point-in-time recovery limits on the Free plan.
- **Google AI Studio / Cloud Console:** Configure spending/quota alerts and restrict/rotate `GEMINI_API_KEY` if you suspect any unusual quota spike.

---

## 5. Architecture Plan for Upcoming Auth Features (Free-Tier Compatible)

Both **Google OAuth** and **Forgot Password** can be added cleanly **without losing any existing users, saved trips, travellers, expenses, or payments** (all tables reference `users.id`, which stays unchanged).

### Database Changes (`server/db/migrations/005_auth_enhancements.sql`)
Additive, backward-compatible migration:
- `auth_identities`: `(id, user_id REFERENCES users(id) ON DELETE CASCADE, provider TEXT, provider_user_id TEXT, email_verified INTEGER, created_at TEXT, UNIQUE(provider, provider_user_id))`
- `password_reset_tokens`: `(id, user_id REFERENCES users(id) ON DELETE CASCADE, token_hash TEXT UNIQUE, expires_at TEXT, used_at TEXT, created_at TEXT)`
- `email_verification_tokens`: `(id, user_id REFERENCES users(id) ON DELETE CASCADE, new_email TEXT, token_hash TEXT UNIQUE, expires_at TEXT, used_at TEXT, created_at TEXT)` (also solves `SEC-05`!)
- `users.email_verified_at TEXT` (via `ALTER TABLE users ADD COLUMN`)
- *Practical SQLite/libSQL tip:* For Google-only users, store a non-verifiable sentinel (e.g., `'!oauth_only'`) in `users.password_hash` — `verifyPassword` in `server/auth/crypto.js` already rejects non-`scrypt` strings safely, avoiding a risky table rebuild migration in Turso!

### 1. Google OAuth 2.0 / OIDC (Free)
- **Provider:** Google Cloud Console OAuth 2.0 Web Client (**free**).
- **Zero extra auth packages needed:** Use Authorization Code Flow with **PKCE (`S256`)**, `state`, and `nonce` stored in a short-lived `HttpOnly; Secure; SameSite=Lax` cookie (`Path=/api/auth/google`), and verify the returned ID token using **`jose`** (already installed!) against Google's JWKS (`iss`, `aud`, `exp`, `nonce`, `email_verified === true`).
- **Redirect URIs:** `http://localhost:3001/api/auth/google/callback` (dev) and `https://trippartner-8h1p.onrender.com/api/auth/google/callback` (prod).
- **Safe Account Linking (Prevents Pre-Account Takeover):**
  - Returning Google user → match `(provider='google', sub)` in `auth_identities` → issue standard TripPartner `sessions` + cookies.
  - Brand-new email → create `users` row (preserving `email_verified_at`) + `auth_identities` row + `sessions` row atomically.
  - Existing password-based account with same email → **do not silently merge** if `email_verified_at` is null; ask the user to sign in once with their password and link Google from `/profile` (or after verifying email ownership). Once linked, all existing trips/expenses remain attached to the same `users.id`.

### 2. Secure Forgot Password (Free-Tier Email)
- **Email delivery (important Render Free note):** Render Free restricts outbound SMTP (`25/465/587`), so prefer an **HTTPS email API** over raw SMTP:
  - **Brevo (Free):** 300 emails/day via HTTPS API; works with a verified sender email (no custom domain strictly required for testing).
  - **Resend (Free):** 3,000 emails/month (100/day) via HTTPS API; great DX, requires a verified custom domain to send to arbitrary beta users.
- **Security Flow:**
  1. `POST /api/auth/forgot-password` — CSRF + rate limit by IP and normalized email. Generate `randomBytes(32).toString('base64url')`, store **SHA-256 hash only**, TTL **20 minutes**, revoke prior unused reset tokens for that user. **Always return identical `200` message** so attackers cannot enumerate accounts.
  2. `POST /api/auth/reset-password` — validate hash + unexpired + unused, enforce 12–128 char password rule, update `password_hash` (`scrypt`), set `used_at`, and **revoke all active `sessions` for that user** inside one DB transaction.
  3. Add `POST /api/auth/change-password` (requires `currentPassword`) and email-verification flow for `PATCH /api/auth/me` (`SEC-05`).

---

## 6. Recommended Implementation Plan

| Phase | Priority | Changes |
|---|---|---|
| **Phase 1 — Immediate Hardening (before deploying chunked itineraries)** | High / Medium | Fix `SEC-01` (protect non-`itinerary` modes of `POST /api/itinerary` with Origin/CSRF + deterministic fallback or Turnstile + `budget-assessment` token/timeout limits). Fix `SEC-02` (prune `itineraryRateBuckets`, move per-user limiter after `requireAuth`, tighten itinerary & auth limits, add `/refresh`/`/logout`/`/me` limits, persist daily AI quota in Turso). Fix `SEC-03` (bound `travellers`, `budget`, and per-trip group record counts). |
| **Phase 2 — Headers & Account Hardening** | Medium / Low | Fix `SEC-04` (add HSTS, `Permissions-Policy`, `COOP`, and CSP — report-only first, then enforce). Fix `SEC-08` (generic `/api/health` and error messages). Fix `SEC-09` (`Object.create(null)` + category validation). Fix `SEC-06` (refresh-token family revocation, `logout-all`, expired session pruning). |
| **Phase 3 — Auth Enhancements** | Feature | Add migration `005_auth_enhancements.sql`, integrate Brevo/Resend HTTPS email API, implement `forgot-password` / `reset-password` / `change-password` + verified email changes (`SEC-05`), then add Google OAuth (PKCE + `state` + `nonce` + `jose` JWKS verification) with safe account linking. |
| **Phase 4 — Verification & Release** | Release | Run `npm run lint`, frontend/backend test suites, `npm run build`, add automated security tests (unauth 401/403 on all `/api/itinerary` modes, `travellers` upper bound, rate-limit eviction, HSTS/CSP headers, OAuth/reset edge cases), then deploy alongside the pending chunked-itinerary work. |
