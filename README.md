# TripPartner — AI Travel Planner

TripPartner is a full-stack Indian travel planning web application that combines curated nationwide destination discovery, budget-aware AI itinerary generation, PDF export, a trip-scoped AI travel assistant, centralized Wikimedia Commons destination imagery with attribution, and a manual Group Trip & Payment Manager.

## Problem Statement

Planning group trips across India often requires juggling destination research, travel durations, realistic budgets, pickup coordination, shared expenses, and individual payments across spreadsheets and chat apps. TripPartner brings these workflows together in one authenticated planner backed by persistent SQLite storage.

## Key Features

- **Curated Destination & Multi-Destination Circuit Discovery**: Nationwide catalogue covering all 36 Indian states and union territories with boarding-city exclusion, dynamic nearby-pair discovery, single-base-stay detection, strict complete round-trip feasibility ratings (`Comfortable`, `Travel-intensive`, `Not recommended`), 3-tier result sections (`Best matches`, `Travel-intensive options`, `Alternatives`), and curated fallback when AI ranking is unavailable.
- **Budget-Aware AI Itinerary Generation & Regeneration**: Single- and multi-destination chronological, non-overlapping schedules with explicit outbound/return travel, overnight departure/arrival guidance, backend budget reconciliation, honest shortfall/buffer reporting, and in-place regeneration without creating duplicate trips.
- **Centralized Destination Image Service**: Verified, landscape-oriented Wikimedia Commons photography with author/license attribution, alias and state disambiguation, quality/relevance filtering, concurrency limiting, persistent caching, and neutral placeholders when no relevant image is available.
- **Route & Map Planning**: Displays departure/destination routing, ordered multi-stop corridors, estimated return and total round-trip distance/duration, Google Maps round-trip directions links, and generic-stay map-link suppression (clearly labelled as approximate estimates, not live navigation).
- **Simplified Expense Tracker**:
  - Auto-initialized traveller roster integrated directly with payment tracking.
  - Categorized actual group expenses with automatic equal splitting using exact integer-paise arithmetic (`shared/groupFinance.js`), kept separate from AI estimates.
  - Full/partial/pending/overpaid manual payment tracking, payment history editing/deletion, collection progress bar, and idempotent submission.
  - Backward-compatible preservation of legacy custom/selected-traveller allocations and historical records.
- **Context-Aware AI Travel Assistant**: Trip-scoped chat (`store: false`, bounded history, per-user rate limit, client timeout) aware of full multi-destination circuits, transfers, and feasibility without modifying saved trips or exposing private payment records.
- **Midnight Explorer PDF Export**: Print-ready A4 PDF generation (`pdfmake`) with `#0B1120` hero, curated scenic photo fallback, vector activity icons (`Breakfast` → `Food`, `Arrival`/`Transit` → `Transport`), clickable multi-stop Google Maps links, return & round-trip distance summary, arrow-free filenames, and running `Page X of Y` footers (excludes private group payment records).
- **Authentication & Security**: Salted `crypto.scrypt` password hashing, HttpOnly JWT access and rotated refresh cookies, double-submit signed CSRF tokens, strict origin CORS checks, auth rate limiting, parameterized SQLite queries, and strict per-user ownership checks.

## Technology Stack

- **Frontend**: React 19, Vite 8, React Router 7, Tailwind CSS 4, `pdfmake`
- **Backend**: Node.js, Express 5, SQLite (`better-sqlite3`, WAL mode), `jose`, `@google/genai`
- **Linting & Testing**: `oxlint`, Node built-in test runner (`node --test`) — **0 lint warnings/errors**, **26/26 frontend tests**, **68/68 backend tests** (verified 2026-12-25).

## Architecture Overview

```text
trippartner/
├── shared/                  # Shared Indian locations & integer-paise group finance logic
├── src/                     # React + Vite frontend
│   ├── auth/                # Login, Signup, Profile, My Trips, Saved Trip pages
│   ├── DestinationImage.jsx # Reusable lazy-loading image component with attribution
│   ├── destinationImages.js # Centralized curated + dynamic Commons/Wikipedia image service
│   ├── GroupManagerTab.jsx  # Group roster, pickup, expense splitting & payment tracker
│   ├── ItineraryResultsPage.jsx
│   ├── TravelAssistant.jsx
│   └── itineraryPdf.js
└── server/                  # Express + SQLite API server
    ├── auth/                # scrypt crypto & JWT helpers
    ├── db/migrations/       # Additive SQLite migrations (001–004)
    └── routes/              # auth, itinerary, trips, group, assistant
```

## Local Installation & Setup

### Prerequisites
- Node.js 20+ (tested on Node v22)
- npm
- A Google Gemini API key (free tier or billed project in Google AI Studio)

### 1. Install Dependencies

```powershell
npm install
npm --prefix server install
```

### 2. Configure Environment Variables

Never commit real `.env` files. Create local environment files from examples if available:

**Backend (`server/.env`)** — variable names only:
- `GEMINI_API_KEY` — Google Gemini API key (required for live AI features)
- `JWT_SECRET` — Strong random secret (at least 32 bytes; generate with `node -e "console.log(require('node:crypto').randomBytes(48).toString('base64url'))"`)
- `PORT` — API port (default: `3001`)
- `FRONTEND_ORIGIN` — Exact allowed browser origin (default: `http://localhost:5173`)
- `DATABASE_PATH` — Optional SQLite file path (default: `server/data/trippartner.sqlite`)
- `NODE_ENV` — `development` locally; `production` when deployed over HTTPS
- `COOKIE_SAME_SITE` — `lax` (default), `strict`, or `none` (requires HTTPS in production)
- Optional model overrides: `GEMINI_MODEL`, `GEMINI_RECOMMENDATION_FALLBACK_MODEL`, `GEMINI_ITINERARY_MODEL`, `GEMINI_ITINERARY_FALLBACK_MODEL`, `GEMINI_ASSISTANT_MODEL`, `GEMINI_ASSISTANT_FALLBACK_MODEL`

**Frontend (`.env`)**:
- `VITE_API_BASE_URL` — Backend API base URL (default: `http://localhost:3001`)

### 3. Database Setup

SQLite is created and migrated automatically on server startup via additive migrations in `server/db/migrations/`:
1. `001_auth.sql` — `users`, `sessions`
2. `002_trips.sql` — `trips`
3. `003_trip_operations.sql` — `idempotency_key`, `updated_at`, `trip_generation_requests`
4. `004_group_manager.sql` — `trip_travellers`, `trip_expenses`, `trip_expense_shares`, `trip_payments`

### 4. Run Frontend & Backend Locally

Terminal 1 (backend):
```powershell
npm --prefix server run dev
```

Terminal 2 (frontend):
```powershell
npm run dev
```

- Frontend: `http://localhost:5173`
- Backend health check: `http://localhost:3001/api/health`

## Testing, Lint & Build Commands

```powershell
# Backend tests
npm --prefix server test

# Frontend tests
node --test src/*.test.js

# Lint
npm run lint

# Production build
npm run build
```

## Free Cloud Deployment (Render Free + Turso Free)

TripPartner supports unified single-service hosting where Express serves both the compiled React frontend (`dist/`) and `/api/*` from the same origin, backed by **Turso Cloud Free (libSQL)**. Local development continues to use SQLite automatically.

1. **Create a free Turso database:**
   - Sign in at https://turso.tech and create a database on the Starter (Free) plan.
   - Copy the database URL (`TURSO_DATABASE_URL`, starts with `libsql://`) and generate an auth token (`TURSO_AUTH_TOKEN`).
   - All migrations in `server/db/migrations/` run automatically and idempotently on first server startup.
2. **Create a free Render Web Service (using `render.yaml` or manual setup):**
   - Connect your GitHub repository (`https://github.com/Jaswaa/TripPartner`).
   - **Runtime:** Node 22 (`>=22 <23`)
   - **Plan:** Free
   - **Build Command:** `npm ci --include=dev && npm run build && npm --prefix server ci --omit=dev`
   - **Start Command:** `npm --prefix server start`
   - **Health Check Path:** `/api/health`
3. **Set Render environment variables (names only — never commit values):**
   - `NODE_ENV=production`
   - `COOKIE_SAME_SITE=lax` *(same-origin hosting)*
   - `TURSO_DATABASE_URL`
   - `TURSO_AUTH_TOKEN`
   - `GEMINI_API_KEY`
   - `JWT_SECRET` *(32+ random bytes)*
   - `FRONTEND_ORIGIN` *(your exact Render HTTPS URL, e.g. `https://trippartner.onrender.com`, no trailing slash)*
   - `VITE_API_BASE_URL` *(leave empty in production for same-origin requests)*

## API Overview

- `GET /api/health` — Server health check
- `/api/auth` — `GET /csrf`, `POST /register`, `POST /login`, `POST /refresh`, `POST /logout`, `GET /me`, `PATCH /me`
- `POST /api/itinerary` — `mode: "recommendations"` (curated state discovery + Gemini ranking), `mode: "itinerary"` (auth + CSRF + `Idempotency-Key`, creates or regenerates owned `tripId`), `mode: "budget-assessment"`
- `/api/trips` — `GET /`, `GET /:id`, `PATCH /:id`, `DELETE /:id`
- `/api/trips/:tripId/group` — `GET /`, travellers CRUD, expenses CRUD, `POST /expenses/import-estimates`, payments CRUD
- `POST /api/assistant/chat` — Trip-scoped AI travel assistant (rate-limited, owner-scoped)

## Deployment Notes (Persistent SQLite)

Because TripPartner stores users, sessions, saved trips, and group records in SQLite, deploy the backend to a host with **persistent disk storage** (for example: Render with a Persistent Disk, Railway with a Volume, Fly.io with a Volume, or a Linux VPS). Avoid ephemeral serverless filesystems without persistent volumes.

Production checklist:
- Set `NODE_ENV=production` and serve both frontend and API over HTTPS.
- Set `FRONTEND_ORIGIN` to the exact deployed frontend URL and `VITE_API_BASE_URL` to the deployed API URL.
- Generate a strong unique `JWT_SECRET` (≥ 32 bytes) and set `GEMINI_API_KEY`.
- Configure `DATABASE_PATH` on the persistent volume and schedule regular SQLite backups.

## Known Limitations & Future Improvements

- AI-generated travel times and costs are estimates, not live traffic, fares, or ticket availability.
- Group payment tracking is manual; no online payment gateway is integrated.
- Some secondary non-curated destinations rely on Wikipedia/Wikimedia Commons dynamic lookups, which can return neutral placeholders under rate limits.
- In-memory rate limiting resets on server restart (use Redis if scaling horizontally).
- Full dark-themed premium visual redesign is planned as a separate phase using reference designs.
