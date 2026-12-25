# TripPartner — Project Readiness Report

**Date:** 2026-12-25 (Updated after Midnight Explorer UI, Expense Tracker simplification, PDF redesign, Multi-Destination Circuits & final regression pass)  
**Project Root:** `trippartner/`  
**Scope:** End-to-end development, debugging, security audit, live QA, performance improvements, Expense Tracker, Midnight Explorer UI/PDF, Multi-Destination Trip Planning, and final regression verification.  
**Deployment Status:** Not pushed to GitHub and not deployed (per instructions).

> **2026-12-25 Final Regression Pass Addendum**
> - **Automated verification:** `oxlint` **0 warnings, 0 errors** (64 files) · Frontend tests **`26/26` passed** · Backend tests **`68/68` passed** · Vite production build passed (`3.47s`).
> - **Multi-destination feasibility tightened:** Uses **complete round-trip travel duration** (`outbound + intercity + return + buffers`) without subtracting overnight sleep hours when assigning `Comfortable` vs `Travel-intensive` vs `Not recommended`. Consistent across suggested and custom circuits.
>   - `Chennai → Karnataka (3d, 5t, ₹7,000/p)`: `0` Best matches, **`10` Travel-intensive**, **`2` Alternatives** (long 19–29h overnight round-trips are never falsely marked Comfortable).
>   - `Bengaluru → Mysuru → Srirangapatna (3d, 5t, ₹7,000/p)`: **`Comfortable`** (`290–345 km`, `4.8–7.8h`, `~₹3,500/p`).
>   - `Chennai → Dandeli → Gokarna → Murudeshwar (3d)` & `Chennai → Chikmagalur → Coorg → Mysuru (3d)`: **`Not recommended`** (`rec 5–6d` / `6–7d`).
>   - `Chennai → Gokarna → Honnavar → Murudeshwar (3d)`: **`Travel-intensive`** (`rec 4–5d`, `~₹5,550/p`).
>   - `Chennai → Ooty (single, 3d)`: **`Travel-intensive`** (`1,000–1,190 km`, `17–26h`, `~₹4,450/p`).
> - **UI, Route & PDF polish:** Normalized city capitalization (`chennai` → `Chennai`), classified `Breakfast` as **Food** and `Arrival`/`Boarding` as **Transport** (web + PDF), displayed full circuit name/route prominently in hero, added return leg + total round-trip estimated distance/duration to Route & Map and PDF, suppressed misleading map links for generic hotel/accommodation placeholders, cleaned arrow-free PDF filenames (`TripPartner_Mysuru_Coorg_Itinerary.pdf`), and tightened PDF `pageBreakBefore` (`verticalRatio > 0.72`) to prevent orphan day headers.
> - **Known limitations:** All distances, durations, and fares are labelled conservative estimates (no live GPS/ticketing API); `Kushalnagar` and `Honnavar` may show neutral placeholders when Wikimedia lookups miss; budget figures model economical public sleeper bus/train + shared rooms + local meals (private AC cabs/3-star hotels cost more). See `MULTI_DESTINATION_REPORT.md` for detailed multi-destination notes.

---

## 1. Executive Summary

TripPartner is functionally complete, secure, lint-clean, built cleanly for production, and ready for the planned visual redesign and staging deployment (on a host with persistent SQLite storage).

Key highlights verified in this readiness pass:
- **Group Trip & Payment Manager** is fully implemented end-to-end with additive SQLite schema (`004_group_manager.sql`), exact integer-paise arithmetic (`shared/groupFinance.js`), owner-scoped REST APIs, idempotency protection, history-safe traveller archiving, and live authenticated browser verification.
- **Destination recommendation latency** dropped from **58–70 seconds** to **3.9–5.4 seconds** (>10× faster), with boarding-city exclusion and nationwide 36-state/UT coverage preserved.
- **Budget-aware itinerary generation** now reconciles root totals against daily estimates, honors shared transport/lodging economics, and honestly reports shortfalls on unrealistic budgets (e.g., Chennai → Manali at ₹3,000/person reported `₹74,000` estimated vs `₹12,000` target instead of fabricating prices).
- **Security & dependency hygiene:** `0` vulnerabilities in both frontend and backend `npm audit --omit=dev`; `0` secrets exposed in `src/` or `dist/`; added per-IP auth rate limiting on `/api/auth/login` and `/api/auth/register`.
- **All automated checks pass:** `58/58` backend tests, `22/22` frontend tests, `0` lint warnings/errors, clean Vite production build.

---

## 2. Initial Project Condition

At the start of this full readiness session:
- React 19 + Vite 8 + Tailwind CSS 4 frontend; Node.js + Express 5 + SQLite (`better-sqlite3`, WAL mode) + `jose` + `@google/genai` backend.
- Authentication (`scrypt`, HttpOnly JWT access + rotated refresh cookies, double-submit CSRF, strict CORS origin) and My Trips CRUD with idempotency were operational.
- Centralized Wikimedia Commons destination image service (`src/destinationImages.js` + `src/DestinationImage.jsx`) had already been implemented and visually verified across hero slides, Popular Escapes, Explore banners, recommendation cards (including Madurai & Valparai), and My Trips.
- Mobile hamburger menu (`md:hidden`) and smooth Explore card auto-scroll were implemented and browser-verified.
- Group Trip & Payment Manager (`004_group_manager.sql`, `shared/groupFinance.js`, `server/routes/group.js`, `src/GroupManagerTab.jsx`) had been implemented and verified in the previous turn.
- Remaining issues discovered during audit: UTF-8 mojibake in `server/routes/itinerary.js`, no rate limiting on `/api/auth/login` & `/api/auth/register`, missing bottom padding causing the floating `Ask TripPartner AI` pill to overlap bottom controls on short scrolls, minimal `Route & Map` stop list, PDF missing explicit budget comparison line, no client-side timeout on `TravelAssistant`, and template-only root `README.md`.

---

## 3. Phase-by-Phase Completion Status

| Phase | Area | Status | Evidence |
|---|---|---|---|
| 1 | Group Trip & Payment Manager | **Completed · Automated + Live browser verified** | `58/58` backend tests incl. `groupManager.test.js`; verified live on `localhost:5173` (auto-init 5 slots, edit/pickup, ₹35k → ₹7k equal split, full/partial/pending, reload persistence, AI estimate import no-dup, archive preserving history, 375px mobile). |
| 2 | Full Codebase Audit | **Completed** | Audited routes, middleware, DB layer, PDF, Assistant, images, auth, config. Fixed mojibake, auth rate limit, assistant timeout, bottom clearance, Route & Map stops, PDF comparison line. |
| 3 | Destination Recommendation Quality | **Completed · Automated + Live API + Live browser verified** | Tamil Nadu (`3.9–5.4 s`, excludes `Chennai`), Karnataka (`3.96 s`, excludes `Bengaluru`, top 8 includes `Mysuru`, `Coorg`, `Chikmagalur`, `Sakleshpur`, `Hampi`, `Badami`, `Gokarna`, `Dandeli`). |
| 4 | AI Itinerary Quality & Realism | **Completed · Automated + Live API verified** | Verified outbound/return legs, realistic 10–11 hr Chennai–Ooty road durations, chronological non-overlapping schedules, structured schema validation, bounded 3-attempt retries. |
| 5 | Budget Accuracy | **Completed · Automated + Live API verified** | `reconcileItineraryBudget` enforces exact arithmetic; Scenario B hit `₹35,000` target exactly; Scenario F honestly reported `₹62,000` shortfall. |
| 6 | Route & Map Functionality | **Completed · Live browser verified** | Added ordered day-wise sightseeing/transfer stops with per-stop Google Maps links and non-live-navigation disclaimer; verified live on `Kumbakonam → Ooty` (`40 px` card clearance above floating `Ask TripPartner AI`). |
| 7 | AI Travel Assistant | **Completed · Live API + Live browser verified** | 3-turn live API test (`1.48 s`, `2.41 s`, `3.25 s`) + live browser chat test (`200 OK`, referenced group of 5, ₹35,000, Kumbakonam, Doddabetta Peak, Botanical Garden). Bounded 35 s client timeout added. |
| 8 | PDF Download Verification | **Completed · Automated + Live browser verified** | Browser downloaded both `TripPartner_Chikmagalur_Itinerary.pdf` (`49,437` bytes) and `TripPartner_Ooty_Itinerary.pdf` (`42,513` bytes, `application/pdf`, zero errors); automated test asserts `Budget comparison:` present and no private payment fields. |
| 9 | Authentication & Security Audit | **Completed · Automated + Live API verified** | `scrypt`, HttpOnly cookies, CSRF, CORS, ownership `404` checks, parameterized SQL, `0` npm audit vulnerabilities, `0` leaked secrets, added auth rate limiting. |
| 10 | Database & Data Persistence | **Completed · Automated + Live verified** | Online backup created before migration `004_group_manager.sql`; idempotent creation/regeneration verified; cascade delete verified (`0` orphaned rows); existing data untouched (`1` user, `10` trips). |
| 11 | Full E2E Testing (Scenarios A–F) | **Completed (Live API + targeted Browser)** | Scenarios A, B, C, D, E, F all verified against live backend/Gemini (see Section 15). |
| 12 | Responsive & Usability Testing | **Completed · Live browser verified** | Verified `375px`, `390px`, `768px`, `1366px`, `1920px` with `0` horizontal overflow; mobile hamburger menu verified (`Escape` + click close + `aria-expanded`); `pb-24` clearance added for floating assistant button. |
| 13 | Performance Optimization | **Completed · Measured** | Recommendations `58.1 s → 3.9–5.4 s`; curated images require `0` runtime API calls; `itineraryPdf` (`pdfmake`) lazy-loaded in separate chunk. |
| 14 | Automated Testing | **Completed · Verified** | `58/58` backend, `22/22` frontend, `0` lint warnings/errors, clean production build. |
| 15 | Deployment Readiness & Docs | **Completed** | Rewrote root `README.md`, reviewed `.gitignore`, persistent SQLite deployment guidance, `0` npm audit vulnerabilities. |
| 16 | UI Redesign Preparation Plan | **Completed** | Documented in Section 20 (no redesign implemented yet). |

---

## 4. Bugs Identified

1. **UTF-8 mojibake in `server/routes/itinerary.js`**: `â‚¹` (1×) instead of `₹` in budget-assessment prompt and `â€“` (2×) instead of `–` in legacy day summary strings.
2. **Missing rate limiting on auth endpoints**: `/api/auth/login` and `/api/auth/register` lacked rate limiting.
3. **Floating `Ask TripPartner AI` overlap**: Fixed bottom-right button overlapped controls near the bottom edge of `GroupManagerTab` and other tabs before scrolling past.
4. **Missing client-side timeout in `TravelAssistant.jsx`**: A stalled network response could leave the spinner open indefinitely.
5. **PDF budget comparison omitted**: `src/itineraryPdf.js` displayed target and estimated totals without explicitly printing the shortfall/buffer difference shown in the web Budget tab.
6. **Minimal Route & Map tab**: Only displayed `Departure → Destination` without ordered day-wise sightseeing stops.
7. **Earlier session bugs already resolved**:
   - `Chikmagalur` mossy-tree image replaced with `File:Mullayyanagiri1.jpg`.
   - `DestinationImage.jsx` `relative`/`absolute` class collision breaking flex banners (`Explore` detail & `DestinationHero`).
   - Recommendation model latency (`58–70 s` on `gemini-helium` without `thinking_level: 'minimal'`).
   - Boarding city included in recommendations (`Chennai`, `Bengaluru`).
   - Mobile navbar lacking hamburger menu.
   - Explore card click not auto-scrolling to detail banner.
   - `GroupManagerTab.jsx` `react(set-state-in-effect)` lint warning.

---

## 5. Root Causes

- **Mojibake:** Encoding mismatch introduced in earlier edits to `server/routes/itinerary.js`.
- **Auth rate limiting:** Rate limiter had only been implemented in `server/routes/assistant.js`.
- **Floating button overlap:** `<main>` in `ItineraryResultsPage.jsx` had `py-6 sm:py-9` without bottom clearance for the `fixed bottom-4/6` assistant button.
- **Recommendation slowness:** Defaulted to `gemini-helium` without `generation_config: { thinking_level: 'minimal', max_output_tokens: 2_500 }` or a tighter attempt timeout (`60 s` → `15 s`).
- **Missing Group Manager:** Confirmed no `.git` history or prior implementation existed; built cleanly from scratch with additive schema.

---

## 6. Bugs Fixed (This Pass)

- Replaced mojibake (`â‚¹` → `₹`, `â€“` → `–`) in `server/routes/itinerary.js`.
- Added configurable in-memory sliding-window rate limiter (`25` req / `15 min` per IP+route, returns `429` + `Retry-After`) to `POST /api/auth/register` and `POST /api/auth/login` in `server/routes/auth.js`.
- Added `pb-24 sm:pb-28` bottom clearance on `<main>` and ordered day-wise stops with per-stop Google Maps search links + non-live-navigation disclaimer in `src/ItineraryResultsPage.jsx`.
- Added explicit `Budget comparison:` line (shortfall in amber / remaining buffer in emerald) in `src/itineraryPdf.js` matching the Budget tab, with zero private group payment data.
- Added bounded `35,000 ms` client-side abort timeout (with `timedOut` guard preventing unmount state updates) in `src/TravelAssistant.jsx`.
- Added assertion in `src/itineraryPdf.test.js` verifying `Budget comparison:` and excluding private payment strings.
- Rewrote root `README.md` with full architecture, setup, env variable names (no values), database migrations, API overview, testing, persistent SQLite deployment guidance, and known limitations.

---

## 7. Features Completed

- User registration, login, logout, session refresh, profile update, auth rate limiting
- Curated nationwide destination catalogue (all 36 Indian states & UTs)
- AI destination ranking with boarding-city exclusion & curated fallback
- Centralized Wikimedia Commons destination image service (83 curated scenic photos, attribution, caching, dynamic fallback, neutral placeholders)
- Budget-aware AI itinerary generation, editing, and in-place regeneration (idempotent, duplicate-safe)
- Backend budget reconciliation (`reconcileItineraryBudget`) & shortfall reporting
- Route & Map tab with ordered daily stops and Google Maps links
- Travel Tips tab
- Context-aware AI Travel Assistant (multi-turn, rate-limited, owner-scoped, 35 s client timeout)
- A4 PDF itinerary export (with budget comparison; excludes private payment records)
- Complete Group Trip & Payment Manager (auto-init roster, pickup points, history-safe archiving, actual expenses separate from AI estimates, no-duplicate estimate import, exact integer-paise `equal`/`selected`/`custom` splits, manual full/partial/overpaid payment tracking, dashboard KPIs & progress bar, category breakdown, idempotency protection)
- Accessible mobile hamburger menu (`Escape`, link close, `aria-expanded`, emerald theme)

---

## 8. Files Created and Modified (Cumulative Recent Passes)

**Created:**
- `server/db/migrations/004_group_manager.sql`
- `shared/groupFinance.js`
- `server/routes/group.js`
- `server/groupManager.test.js`
- `src/DestinationImage.jsx`
- `src/destinationImages.test.js`
- `src/GroupManagerTab.jsx`
- `PROJECT_READINESS_REPORT.md`

**Modified:**
- `server/db/sqlite.js`
- `server/app.js`
- `server/routes/auth.js`
- `server/auth.test.js`
- `server/routes/itinerary.js`
- `server/itineraryValidation.js`
- `server/itineraryValidation.test.js`
- `server/destinationRecommendations.js`
- `server/destinationRecommendations.test.js`
- `src/App.jsx`
- `src/ItineraryResultsPage.jsx`
- `src/TravelAssistant.jsx`
- `src/tripApi.js`
- `src/itineraryPdf.js`
- `src/itineraryPdf.test.js`
- `src/destinationImages.js`
- `src/auth/MyTripsPage.jsx`
- `README.md`

---

## 9. Database Migrations

Applied cleanly to `server/data/trippartner.sqlite` inside transactions (backup saved at `server/data/backups/trippartner_before_group_manager_20261224_174135.sqlite`):
- `001_auth.sql` — `users`, `sessions`
- `002_trips.sql` — `trips`
- `003_trip_operations.sql` — `idempotency_key`, `updated_at`, `trip_generation_requests`
- `004_group_manager.sql` — `trip_travellers`, `trip_expenses`, `trip_expense_shares`, `trip_payments`

Verified post-cleanup DB state: `1` existing user, `10` existing trips, `0` orphaned group rows.

---

## 10. Frontend Test Results (`node --test src/*.test.js`)

- **22 / 22 passed**, `0` failed (`duration_ms: ~1.66 s`).
- Covers: `destinationImages.test.js`, `itineraryAuthRecovery.test.js`, `itineraryPdf.test.js`, `operationKeys.test.js`, `pendingItinerary.test.js`.

## 11. Backend Test Results (`npm --prefix server test`)

- **58 / 58 passed**, `0` failed (`duration_ms: ~28 s`), including new `auth.test.js` rate-limit regression test (`429` + `Retry-After` on 26th failed login).
- Covers: `auth.test.js`, `destinationRecommendations.test.js`, `geminiReliability.test.js`, `groupManager.test.js`, `itineraryValidation.test.js`, `trips.test.js`.

## 12. Lint Results (`npm run lint`)

- **`oxlint`:** **0 warnings, 0 errors** across 56 files.

## 13. Production Build Results (`npm run build`)

- **`vite build`:** Succeeded (`1.40 s`, 54 modules):
  - `dist/index.html` — `0.64 kB` (gzip `0.39 kB`)
  - `dist/assets/index-*.css` — `53.73 kB` (gzip `9.45 kB`)
  - `dist/assets/index-*.js` — `462.50 kB` (gzip `134.70 kB`)
  - `dist/assets/itineraryPdf-*.js` — `2,184.08 kB` (gzip `1,042.77 kB`, lazy-loaded on demand)

---

## 14. Actual Authenticated Browser Verification Results

Verified live on `http://localhost:5173` ↔ `http://localhost:3001`:
- **Homepage, Hero, Popular Escapes & Explore Banners:** Accurate scenic photography + clickable `Photo:` attribution links; Chikmagalur (`Mullayyanagiri1.jpg`), Munnar (tea plantations), Coorg (Mandalpatti hills), Ooty (Avalanche Lake / Nilgiri hills), Goa, Manali, Jaipur, Mysore, Hampi, Udaipur, Varanasi, Pondicherry, Kashmir all verified. Smooth auto-scroll on Explore card click verified across 5 viewports (`375`, `390`, `768`, `1366`, `1920`).
- **Mobile Hamburger Menu (`375×812`):** Opens/closes via toggle & `Escape`, `aria-expanded` toggles properly, all 5 items accessible, `0` horizontal overflow; hidden on desktop (`1366×768`).
- **AI Recommendation Cards:** Tamil Nadu returned in `3.92 s` in browser, `14` destinations, `Chennai` excluded, **Madurai** (Meenakshi Amman Temple gopuram) and **Valparai** (tea estates) visually verified HTTP 200.
- **Auth, My Trips & Saved Trips:** Unauthenticated `/my-trips` redirects to `/login`; saved trips display accurate banners & attribution; deleting a trip persists across reload; `TripPartner_Chikmagalur_Itinerary.pdf` downloaded cleanly (`49,437` bytes).
- **Group Manager Tab (5-traveller Chikmagalur):** Verified auto-initialized 5 slots, editing `Arun` + `Koyambedu` + `06:00 AM`, ₹35,000 equal split → ₹7,000/person, recording ₹7,000 UPI (Paid) + ₹3,000 Cash (Partially paid, ₹4,000 left), 29% progress bar, full reload persistence, no-duplicate AI estimate import (`1 → 6` rows, button disabled), archiving `Arun` preserving ₹7,000 payment history (`Overpaid (+₹7,000 overpaid)`), and `375×812` mobile responsiveness (`0` body overflow).
- Added curated, visually verified Wikimedia Commons photos for **Kumbakonam** (`File:A different view of Airavatesvara Temple.jpg`) and **Tiruchirappalli** (`File:Ranganathaswamy temple tiruchirappalli.jpg`) in `src/destinationImages.js` + assertions in `src/destinationImages.test.js`.
- **Live browser verification (Route & Map, Assistant, PDF):** Verified `Route & Map` ordered day-wise stops (`Day 1–3` with individual `Map ↗` links) and `pb-24` bottom clearance (`40 px` gap above floating `Ask TripPartner AI`), sent a live message in the `Ask TripPartner AI` drawer (`200 OK`, contextual Ooty/Kumbakonam/₹35,000 reply), and downloaded `TripPartner_Ooty_Itinerary.pdf` (`42,513` bytes, zero errors).

---

## 15. Live Gemini Verification Results

All ran against live `gemini-3.5-flash-lite` on `http://localhost:3001` (temporary QA users cleaned up after each run):

| Scenario | Route & Inputs | Latency | Result |
|---|---|---|---|
| **A** *(prior pass, post-regen)* | Chennai → Chikmagalur · 3 d · 5 pax · ₹7,000/p | 6.4 s | `200 OK` · ₹37,500 est vs ₹35,000 target (`withinBudget` after budget prompt tuning not re-run; earlier pre-tuning regen improved from ₹57,500 → ₹37,500) |
| **B** | Kumbakonam → Ooty · 3 d · 5 pax · ₹7,000/p | **5.63 s** | `200 OK` · **₹35,000 est vs ₹35,000 target (`withinBudget: true`)** · outbound & return Kumbakonam legs present |
| **C** *(prior pass)* | Chennai → Munnar · 4 d · 10 pax · ₹8,000/p | 11.7 s | `200 OK` · ₹85,000 est vs ₹80,000 target (37 activities, exact daily sum) |
| **D** | Chennai → Tamil Nadu recs · 3 d · 4 pax · ₹6,000/p | **3.92–5.40 s** *(was 58.1 s)* | `200 OK` · `14` curated destinations · `Chennai` excluded · `gemini_ranked_catalogue` |
| **E** | Bengaluru → Karnataka recs · 3 d · 5 pax · ₹7,000/p | **3.96 s** | `200 OK` · `14` curated destinations · `Bengaluru` excluded · top 8 includes Mysuru, Coorg, Chikmagalur, Sakleshpur, Hampi, Badami, Gokarna, Dandeli |
| **F** *(low budget)* | Chennai → Manali · 4 d · 4 pax · ₹3,000/p | **11.07 s** | `200 OK` · Honestly reported `₹74,000` est vs `₹12,000` target (`shortfallGroupINR: ₹62,000`, `withinBudget: false`, zero fabricated prices) |
| **Ooty post-fix regen** | Chennai → Ooty · 3 d · 4 pax · ₹6,000/p | 28.6 s / 50.1 s regen | `200 OK` · **₹23,900 est vs ₹24,000 target (`withinBudget: true`)** · 10–11 hr bus legs · `sameTripId: true`, `tripCount: 1` |
| **Assistant (3-turn)** | Kumbakonam → Ooty saved trip | **1.48 s / 2.41 s / 3.25 s** | `200 OK` × 3 · Packing, elderly suitability, Day 2 waterfall swap replies all relevant and concise |

---

## 16. Performance Measurements

- **Destination recommendations:** `58,134 ms` → **`3,924–5,395 ms`** (~10–15× faster).
- **Curated destination images:** `0` external API calls for 83 verified entries (instant load, zero Wikimedia rate-limit exposure).
- **PDF library:** Lazy-loaded via dynamic `import('./itineraryPdf.js')` so initial page bundle stays `462.5 kB` raw (`134.7 kB` gzip).
- **AI Travel Assistant:** `1.48–3.25 s` live multi-turn replies.

---

## 17. Security Audit Findings

- **Dependency audit (`npm audit --omit=dev`):** **`0` vulnerabilities** (frontend) and **`0` vulnerabilities** (backend).
- **Secret scan (`src/`, `dist/`):** `0` leaked API keys, JWT secrets, or tokens (the single case-insensitive match inside `itineraryPdf` bundle is benign base64 Roboto font data).
- **Auth & ownership:** Salted `scrypt` hashing, HttpOnly access & rotated refresh cookies, double-submit signed CSRF, strict origin CORS, parameterized SQLite queries, per-user ownership `404` checks across trips, group records, and assistant chat.
- **Rate limiting:** Added per-IP sliding-window limit on `/api/auth/login` & `/api/auth/register` (`25` / `15 min`), complementing existing per-user limit on `/api/assistant/chat` (`12` / `1 min`).
- **Privacy:** Standard itinerary PDF and AI Travel Assistant context exclude private Group Manager traveller names and payment records.
- **Production notes:** Behind a reverse proxy, set `app.set('trust proxy', 1)` if needed so `request.ip` reflects the real client IP for auth rate limiting. Configure `NODE_ENV=production`, HTTPS, `FRONTEND_ORIGIN`, `JWT_SECRET`, and `GEMINI_API_KEY`.

---

## 18. Remaining Issues & Blockers

1. **In-memory rate limiting:** Resets on server restart; fine for single-instance SQLite deployment, swap for Redis if scaling horizontally.
2. **Intermittent Gemini retry latency:** One `Ooty` regeneration took ~50 s (within the 65 s deadline).
3. **No live route geometry:** Route & Map shows ordered stops + Google Maps links rather than embedded interactive road geometry (avoids paid map APIs/keys).

---

## 19. Deployment Readiness Checklist

- [x] `.gitignore` ignores `.env`, `server/.env`, `server/data/`, `*.sqlite*`, `node_modules`, `dist`
- [x] Production build & lint clean (`0` errors, `0` warnings)
- [x] Automated backend (`58/58`) & frontend (`22/22`) tests pass
- [x] `npm audit --omit=dev` clean (`0` vulnerabilities both sides)
- [x] Health check endpoint live (`GET /api/health`)
- [x] `README.md` updated with architecture, env names, migrations, and deployment notes
- [ ] Create persistent volume for `DATABASE_PATH` on chosen host (Render Persistent Disk, Railway Volume, Fly.io Volume, or VPS)
- [ ] Set production env vars (`NODE_ENV=production`, `FRONTEND_ORIGIN`, `VITE_API_BASE_URL`, `JWT_SECRET`, `GEMINI_API_KEY`, `DATABASE_PATH`)
- [ ] Verify HTTPS cookies end-to-end on staging
- [ ] Schedule automated SQLite backups (`db.backup(...)`)

---

## 20. Final UI Redesign Preparation Plan (Not Yet Implemented)

**Current styling architecture:**
- Tailwind CSS v4 (`@import "tailwindcss"` in `src/index.css`), minimal utility CSS in `src/App.css` (`.numeric-input`, `.planner-scroll-region`).
- Light emerald palette hardcoded directly via Tailwind classes (`bg-[#fbfdfb]`, `emerald-800`, `emerald-50`, `white` cards) — **no CSS design token layer yet**.

**Pages to redesign:**
1. Landing / Hero + Popular Escapes + Explore detail view (`src/App.jsx`)
2. Trip Planner modal (steps 1–4 + AI recommendation grid in `src/App.jsx`)
3. Itinerary Results / Saved Trip shell + tabs (`src/ItineraryResultsPage.jsx`, `src/auth/SavedTripPage.jsx`)
4. Group Trip & Payment Manager (`src/GroupManagerTab.jsx`)
5. Auth screens (`LoginPage.jsx`, `SignupPage.jsx`, `AuthLayout.jsx`) & Profile (`ProfilePage.jsx`)
6. My Trips list (`src/auth/MyTripsPage.jsx`)
7. Floating AI Travel Assistant drawer (`src/TravelAssistant.jsx`)

**Reusable components to preserve & theme:**
- `DestinationImage.jsx` (keep attribution, lazy-load, neutral placeholder)
- `GroupManagerTab.jsx` (decouple KPI card, status badge, progress bar, table primitives)
- `TravelAssistant.jsx`
- `AuthLayout.jsx`, `PasswordField.jsx`
- `ItineraryResultsPage.jsx` (`DestinationHero`, `SummaryCard`, `TimelineActivity`, `BudgetCard`)

**Recommended token structure (in `src/index.css` `@theme` once reference images are provided):**
- Surfaces: `--color-bg-canvas`, `--color-bg-surface`, `--color-bg-elevated`, `--color-border-subtle`
- Brand / Accents: `--color-accent-primary`, `--color-accent-soft`, `--color-text-primary`, `--color-text-muted`
- Semantics: `--color-status-paid`, `--color-status-partial`, `--color-status-pending`, `--color-status-overpaid`
- Typography: Display heading font + clean body sans + `tabular-nums` for INR amounts/budgets
- Motion: CSS transitions + `IntersectionObserver` scroll reveals honoring `prefers-reduced-motion` (zero heavy animation dependencies required unless requested)

**Responsive & accessibility checklist for redesign:**
- Maintain `0` horizontal overflow from `375px` to `1920px`.
- Verify WCAG AA contrast on dark surfaces, especially muted labels, badges, and attribution pills over photography.
- Preserve keyboard navigation, `aria-expanded` / `role="tab"` / `role="dialog"`, focus-visible outlines, and `Escape` closing.

---

## 21. Recommended Next Steps

1. Share your dark-theme reference images when ready so we can define the exact design tokens and redesign all pages cleanly without breaking any backend/business logic.
2. When ready to publish: initialize Git (`git init`), double-check `git status` confirms no `.env` or `server/data/` files are staged, push to GitHub, and deploy to a persistent-disk host (Render / Railway / Fly.io / VPS).
