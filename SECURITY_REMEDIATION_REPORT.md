# TripPartner — Security Remediation Report

**Date:** 2026-12-30  
**Basis:** [SECURITY_AUDIT_REPORT.md](./SECURITY_AUDIT_REPORT.md) (`SEC-01` through `SEC-10`)  
**Decision Applied:** **Option A** for `SEC-01` (unauthenticated users get deterministic catalogue & offline budget estimates; live Gemini calls require authentication, trusted `Origin`, and valid CSRF).  
**Git Status:** Local changes only — **not pushed to GitHub** (awaiting owner review/approval).  
**Credentials & Data:** No credentials printed or modified; no production Turso data modified or deleted; existing uncommitted chunked-itinerary optimization changes preserved intact.

---

## 1. Summary of Implemented Fixes

| Audit ID | Severity | Status | Fix Implemented |
|---|---|---|---|
| **SEC-01** | High | **Fixed** | `POST /api/itinerary` now requires exact `Origin` + HMAC-signed `X-CSRF-Token` on **all** modes. Non-`itinerary` discovery modes (`recommendations`, `circuit-recommendations`, `budget-assessment`) run `createOptionalAuth`: unauthenticated callers immediately receive deterministic catalogue / offline budget responses (`isOfflineEstimate: true`, **0 Gemini API calls**). Authenticated `budget-assessment` now enforces `thinking_level: 'minimal'`, `max_output_tokens: 1500`, and a `15s` timeout. `src/App.jsx` passes CSRF tokens via `ensureCsrfToken()` and renders clear offline-catalogue badges/notices while preserving pending itinerary recovery after login. |
| **SEC-02** | Medium | **Fixed** | Added reusable bounded sliding-window rate limiter (`server/rateLimit.js`) with periodic expiry pruning and a hard `maxEntries = 10_000` cap (prevents memory growth on Render Free 512 MB). Moved `POST /api/itinerary` (`mode: 'itinerary'`) rate limiting **after** `requireAuth` (`6 req / 10 min` per user, `30 req / 10 min` per IP — NAT-friendly for shared Wi-Fi). Limited discovery modes (`20 req / 10 min` per user for AI, `40 req / 10 min` per IP for zero-cost offline catalogue). Hardened auth rate limiting: `login` (`40 / 15m` per IP + `10 / 15m` per normalized email), `register` (`20 / 15m` per IP), `refresh` (`100 / 15m` per IP), `logout` / `logout-all` (`60 / 15m` per IP), and `PATCH /me` / `POST /change-password` (`20 / 15m` per user). Reused the bounded limiter in `server/routes/assistant.js`. `trust proxy = 1` in production remains enabled for Render. |
| **SEC-03** | Medium | **Fixed** | Created shared bounds module `shared/tripLimits.js` (`travellers`: `1–50`, `days`: `1–30`, `budget`: `₹1–₹10,00,00,000`, `MAX_GROUP_TRAVELLERS: 100`, `MAX_GROUP_EXPENSES: 500`, `MAX_GROUP_PAYMENTS: 1000`, expense/payment max `₹10,00,00,000`). Enforced on backend (`server/routes/itinerary.js`, `server/routes/trips.js`, `server/routes/group.js`), defensively capped inside `ensureInitialTravellers` in both `sqlite.js` and `libsql.js`, and enforced in frontend forms (`src/App.jsx`, `src/GroupManagerTab.jsx`). |
| **SEC-04** | Medium | **Fixed** | Added `Strict-Transport-Security: max-age=31536000; includeSubDomains` (production only), `Permissions-Policy: camera=(), microphone=(), geolocation=()`, `Cross-Origin-Opener-Policy: same-origin-allow-popups` (compatible with future Google OAuth), and `Content-Security-Policy` allowing `'self'`, Google Fonts, Wikimedia/Wikipedia image & API fetches (including `pdfmake` canvas/data-URL embedding), `worker-src 'self' blob:`, `form-action 'self' https://accounts.google.com`, `object-src 'none'`, `base-uri 'self'`, and `frame-ancestors 'none'`. Preserves `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, and disabled `x-powered-by`. |
| **SEC-05** | Medium | **Fixed** | Disabled unverified email changes in `PATCH /api/auth/me` (returns `403` when attempting to change email) and made the email input `readOnly` in `src/auth/ProfilePage.jsx` with an explanatory note. Added `POST /api/auth/change-password` requiring `currentPassword` re-authentication and revoking all prior sessions before issuing a fresh session. |
| **SEC-06** | Low | **Fixed** | Added additive migration `server/db/migrations/005_security_hardening.sql` (`session_refresh_history` table + index). Both SQLite and libSQL adapters atomically record rotated refresh-token hashes inside `rotateRefreshToken` transactions; replaying a rotated token revokes the active session and logs a sanitized warning. Added `POST /api/auth/logout-all` and non-destructive startup cleanup of already-expired/revoked sessions in `server/index.js`. |
| **SEC-07** | Low | **Fixed** | Softened duplicate email message on `POST /api/auth/register` and removed the `details.email` field hint confirming account registration. Login continues to use dummy `scrypt` verification and generic error messages. |
| **SEC-08** | Low | **Fixed** | `GET /api/health` now returns `{"status":"ok"}` (database dialect removed). Replaced error strings referencing `JWT_SECRET`, `server/.env`, and `AI Studio rate limits` with generic user-safe messages. |
| **SEC-09** | Low | **Fixed** | Added `isSafeCategoryName()` in `shared/tripLimits.js` rejecting reserved property keys (`__proto__`, `constructor`, `prototype`, `toString`, `valueOf`, `hasOwnProperty`) and control characters while keeping custom categories working. Updated `shared/groupFinance.js` to accumulate `byCategory` on `Object.create(null)` using `Object.hasOwn`. |
| **SEC-10** | Low | **Reviewed & Preserved** | All pre-existing uncommitted optimization files (`server/geminiReliability.js`, `server/geminiReliability.test.js`, `server/itineraryValidation.js`, `server/chunkedItinerary.test.js`, chunked generation in `server/routes/itinerary.js`, `src/ItineraryResultsPage.jsx`, `src/TravelAssistant.jsx`, `src/tripApi.js`, city normalization in `server/routes/trips.js`, elapsed-time progress UI in `src/App.jsx`) were preserved intact and verified green alongside the security fixes. |

---

## 2. Files Created & Modified

### New Files
- `shared/tripLimits.js` — Shared numeric bounds and `isSafeCategoryName` helper.
- `server/rateLimit.js` — Bounded, auto-pruning sliding-window rate limiter.
- `server/db/migrations/005_security_hardening.sql` — Additive `session_refresh_history` migration.
- `server/securityRemediation.test.js` — Dedicated regression tests covering `SEC-01` through `SEC-09`.
- `SECURITY_AUDIT_REPORT.md` — Initial audit findings (created in the audit phase).
- `SECURITY_REMEDIATION_REPORT.md` — This report.

### Security Remediation Edits
- **Backend:** `server/app.js`, `server/authMiddleware.js`, `server/index.js`, `server/db/sqlite.js`, `server/db/libsql.js`, `server/routes/auth.js`, `server/routes/itinerary.js`, `server/routes/assistant.js`, `server/routes/trips.js`, `server/routes/group.js`, `shared/groupFinance.js`
- **Frontend:** `src/auth/AuthContext.jsx`, `src/auth/ProfilePage.jsx`, `src/App.jsx`, `src/GroupManagerTab.jsx`
- **Updated Tests:** `server/auth.test.js`, `server/libsqlStore.test.js`, `server/destinationRecommendations.test.js`, `server/multiDestination.test.js`

### Pre-Existing Uncommitted Itinerary Optimizations (Preserved Untouched)
- `server/geminiReliability.js`, `server/geminiReliability.test.js`, `server/itineraryValidation.js`, `server/chunkedItinerary.test.js`, `src/ItineraryResultsPage.jsx`, `src/TravelAssistant.jsx`, `src/tripApi.js` (plus chunked-itinerary sections of `server/routes/itinerary.js`, `server/routes/trips.js`, and `src/App.jsx`)

---

## 3. Automated Verification Results

| Check | Command | Result |
|---|---|---|
| **Lint** | `npm run lint` (`oxlint`, 71 files, 104 rules) | **0 warnings, 0 errors** |
| **Production Build** | `npm run build` (`vite build`) | **Passed** (`1.91s`) |
| **Frontend Tests** | `node --test src/*.test.js` | **26 / 26 passed** (PDF generation, destination images, pending itinerary recovery, operation keys, auth recovery) |
| **Backend Tests** | `npm --prefix server test` | **80 / 80 passed** (including `chunkedItinerary.test.js`, `libsqlStore.test.js`, `auth.test.js`, `securityRemediation.test.js`) |
| **Local Prod Browser & CSP QA** | Local production build (`NODE_ENV=production`, disposable SQLite DB) | **10 / 10 passed** — **0 console errors**, **0 CSP violations**, fonts & Wikimedia images loaded, offline catalogue badge shown, pending itinerary recovery, signup, itinerary generation, PDF download (`116,640` bytes), AI Assistant, Expense Tracker, read-only Profile email, My Trips, mobile `390x844` layout, logout |
| **Frontend Audit** | `npm audit --omit=dev` | **0 vulnerabilities** |
| **Server Audit** | `npm --prefix server audit --omit=dev` | **0 vulnerabilities** |

### Turso Data Safety & Migration Verification
- Migration `005_security_hardening.sql` is **strictly additive** (`CREATE TABLE IF NOT EXISTS` and `CREATE INDEX IF NOT EXISTS`). No existing tables, users, trips, travellers, expenses, or payments are altered or deleted.
- Idempotent migration execution, auth, refresh rotation, trip generation, Expense Tracker, and SPA fallback were verified via `server/libsqlStore.test.js` on a temporary libSQL database.
- **No writes were made to the live production Turso database.**

---

## 4. What Still Requires Manual Verification / Live Browser Testing

Because this remediation was kept local and non-destructive against production:
- **Live browser smoke check after deploy:** Confirm in DevTools Console that the new **CSP** header does **not** block any Wikimedia/Commons destination image, Google Fonts stylesheet, Google Maps outbound link, or `pdfmake` PDF image embedding (`canvas.toDataURL`) on both desktop and mobile viewports.
- **Production Turso migration:** On first startup after deploy, Render will automatically run `005_security_hardening.sql` once and record it in `schema_migrations`.
- **Render/Turso/AI Studio dashboard checks:** Confirm `JWT_SECRET` entropy, single-DB scoping on `TURSO_AUTH_TOKEN`, and Google AI Studio quota alerts.

---

## 5. Remaining Limitations & Next Phase

1. **In-memory rate limiting:** Counters are now bounded and pruned, **but** still reset on Render Free sleep/restart/redeploy. When ready, add a small persistent `ai_usage_daily` table in Turso for daily AI quotas.
2. **Email verification, Forgot Password & Google OAuth (Deferred to next phase):**
   - Email changes remain paused (`403`) until email verification is implemented.
   - Recommend **Brevo HTTPS API** (free tier: 300 emails/day, works without owning a custom domain) over SMTP because Render Free restricts outbound SMTP ports (`25/465/587`).
   - Planned `Cross-Origin-Opener-Policy: same-origin-allow-popups` and `form-action 'self' https://accounts.google.com` are already set for smooth Google OAuth integration later.
3. **Optional future bot protection:** If anonymous offline catalogue endpoints ever experience scraping traffic despite the `20 / 10m` CSRF-protected limit, add free **Cloudflare Turnstile**.
4. **Chunk size advisory:** `itineraryPdf` (`pdfmake`, lazy-loaded) remains ~2.20 MB (`1.05 MB` gzip) and `index.js` is ~552 kB (`162 kB` gzip) — unchanged from before and unrelated to security.

---

## 6. Deployment Instructions (When Ready)

1. Review the local diff (`git status` / `git diff`).
2. Commit and push to `main` (GitHub: `https://github.com/Jaswaa/TripPartner`) once approved.
3. Render Free will automatically run:
   - Build: `npm ci --include=dev && npm run build && npm --prefix server ci --omit=dev`
   - Start: `npm --prefix server start` (applies additive migration `005_security_hardening.sql` and prunes already-expired sessions).
4. **Post-deploy verification checklist:**
   - Check `GET /api/health` → `{"status":"ok"}` and confirm `Strict-Transport-Security`, `Content-Security-Policy`, `Permissions-Policy`, and `Cross-Origin-Opener-Policy` headers are present.
   - Confirm unauthenticated `POST /api/itinerary` without `Origin`/`CSRF` returns `403`, and `mode: "itinerary"` returns `401`.
   - Test public destination discovery (offline catalogue badge visible), login/signup, pending itinerary resume, chunked/standard itinerary generation, My Trips, Expense Tracker, AI Assistant, and PDF download (watch DevTools Console for any CSP warnings).
   - Test `/profile`: name updates work, email is read-only with the pause notice.
