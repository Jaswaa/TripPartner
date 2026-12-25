# TripPartner API

## Setup

Create `server/.env` from the example only if it does not already exist. If you
already have a `.env`, keep its current values and add the new auth settings;
do not replace existing keys with example placeholders. Set `GEMINI_API_KEY`
and generate a private `JWT_SECRET` with at least 32 random bytes. The `.env`
file is ignored by Git. For example, from the project root:

```powershell
if (-not (Test-Path .\server\.env)) { Copy-Item .\server\.env.example .\server\.env }
node -e "console.log(require('node:crypto').randomBytes(48).toString('base64url'))"
```

Copy the printed value into `server/.env` as `JWT_SECRET=<generated-value>`.
Keep it private and do not commit `.env`.

Set `DATABASE_PATH` to the SQLite file location. The default local database is
`server/data/trippartner.sqlite`; it is created and migrated automatically.
For production, set `NODE_ENV=production`, use HTTPS, use a private JWT secret,
and set `FRONTEND_ORIGIN` to the exact frontend origin. `COOKIE_SAME_SITE`
defaults to `lax`; use `none` only when the frontend and API are on different
sites and both are served over HTTPS.
`GEMINI_MODEL` defaults to `gemini-helium` for destination and budget requests.
Destination ranking falls back to `GEMINI_RECOMMENDATION_FALLBACK_MODEL`
(`gemini-3.5-flash-lite` by default). `GEMINI_ITINERARY_MODEL` defaults to
`gemini-3.5-flash-lite`, with `GEMINI_ITINERARY_FALLBACK_MODEL` defaulting to
`gemini-helium`. Both are stable models supporting structured output. Model
availability and quota still depend on the Google AI project; check its
current limits in Google AI Studio. `PORT` defaults to `3001`, and
`FRONTEND_ORIGIN` defaults to `http://localhost:5173`.
The trip-aware assistant independently uses `GEMINI_ASSISTANT_MODEL` (defaults
to `gemini-3.5-flash-lite`) and `GEMINI_ASSISTANT_FALLBACK_MODEL` (defaults to
`gemini-helium`); it does not inherit `GEMINI_MODEL`. Each assistant attempt has
a 10-second SDK timeout, with at most three application attempts and a 35-second
overall deadline. SDK automatic retries are disabled so retries stay bounded.

From the project root, start the backend in its own terminal:

```powershell
cd server
npm install
npm run dev
```

In another terminal, start the Vite frontend from the project root:

```powershell
if (-not (Test-Path .\.env)) { Copy-Item .\.env.example .\.env }
npm run dev
```

`VITE_API_BASE_URL` defaults to `http://localhost:3001`. Update it in the
frontend environment for a deployed API.

## Authentication

The backend provides:

- `GET /api/auth/csrf` to obtain a signed CSRF token for browser requests.
- `POST /api/auth/register` and `POST /api/auth/login` to create an account or
  sign in. Both set HttpOnly access and refresh cookies.
- `POST /api/auth/refresh` to rotate the refresh token and restore a session.
- `POST /api/auth/logout` to revoke the current session.
- `GET /api/auth/me` and `PATCH /api/auth/me` to read or update the signed-in
  user's name and email.

Passwords are stored as salted `crypto.scrypt` hashes. JWT access tokens and
opaque refresh tokens are kept in HttpOnly cookies; JavaScript never receives
either token. Mutating auth requests require the signed double-submit CSRF
token and the configured frontend origin. The in-memory auth provider checks
the current session on app load and refreshes the session when needed.

Generated itineraries are stored in SQLite and linked to the authenticated
user. The protected My Trips API lists, views, updates trip inputs, and deletes
saved trips. Every trip query is scoped to the verified session user; the API
never accepts an owner ID from the browser. The frontend can open saved
itineraries, edit inputs, regenerate the same trip record, and delete a trip
after confirmation.

New itinerary-generation requests must include an `Idempotency-Key` header.
The frontend creates and retains a unique key for the logical operation across
authentication redirects and retries. SQLite enforces uniqueness per user;
reusing a key with different inputs returns `409 Conflict`. Failed generation
does not reserve the key. Regeneration sends the owned `tripId` in the
itinerary request and updates the existing saved record only after successful
generation.

Migration `003_trip_operations.sql` adds nullable idempotency keys and update
timestamps without deleting existing trip records, then creates a per-user
unique index and a generation-request registry. Existing trips retain a null
idempotency key.

My Trips endpoints:

- `GET /api/trips` lists the authenticated user's trip summaries.
- `GET /api/trips/:id` returns that user's saved trip and itinerary.
- `PATCH /api/trips/:id` updates departure, destination, traveller count,
  duration, budget, and budget type.
- `DELETE /api/trips/:id` deletes an owned trip.

All endpoints require authentication. Mutating trip requests also require
the existing origin and CSRF checks.

## Travel assistant

`POST /api/assistant/chat` accepts `{ "tripId", "message", "history" }`.
It requires the existing authenticated session, matching frontend origin, and
CSRF token. The server loads the trip by both trip ID and authenticated user ID,
then supplies bounded itinerary and budget context to Gemini. Client-supplied
trip context is rejected. Messages are limited to 2,000 characters and history
to 10 messages; a per-user in-memory limit allows 12 requests per minute.

The browser keeps conversation history only in component state for the current
trip view. The endpoint uses the Interactions API with `store: false`; it does
not persist chat messages or modify/create trips. Temporary Gemini errors,
including connection timeouts, use bounded retries and the configured fallback.
The assistant sends a compact itinerary summary and requests concise replies.
Answers are plain text and should be treated as practical suggestions, not live
price, weather, opening-hour, or availability data.

Run the backend tests from `server/` with `npm test`.

The health endpoint is `GET http://localhost:3001/api/health`.
`POST http://localhost:3001/api/itinerary` accepts `departureLocation`,
`travellers`, `days`, `budget`, `budgetType` (`total` or `person`), and a `mode`.
Use `mode: "recommendations"` with `selectedState` to get 8-12 unique
destinations in the user's chosen destination state. `departureState` is
optional for recommendations; when provided, it is validated against
recognized boarding cities. `budget-assessment` requires a boarding state
(provided directly or detected from a recognized city).
The current frontend sends the detected boarding state for that validation but
does not use it to choose the recommendation state. Itinerary requests use
`mode: "itinerary"` with a `destination` and a unique idempotency key.
Itinerary generation has a 20-second per-attempt timeout, a 65-second overall
deadline, and makes at most three Gemini requests total: up to two attempts on
the configured itinerary model, then one fallback attempt after a temporary
provider failure or invalid response. Invalid JSON or schema responses receive
a corrective prompt with field-level validation feedback; every response is
validated before persistence. Destination ranking uses the same bounded retry
policy, then returns the curated state catalogue if AI ranking remains
unavailable. Retries use exponential backoff with jitter; permanent request and
authentication errors are not retried. Normalization and database failures do
not retry Gemini. Concurrent retries of the same authenticated logical
operation are coalesced, while distinct keys remain distinct trips even when
their inputs match. Backend logs include the failing stage, validation fields,
sanitized original error details, model, actual attempt count, response
receipt, retry delay, and overall `/api/itinerary` response times without
logging trip details or API keys. Rate-limit, network, server, and timeout
failures return actionable HTTP errors.
`mode: "budget-assessment"` remains available for cost-based same-state and
interstate estimates; it is not part of the current destination discovery flow.
Recommendation candidates are screened for tourist appeal, estimated route
distance and travel time, trip duration, per-person budget, and group
suitability. Route times and costs are estimates, not live data.

The API uses the official Google
[`@google/genai` SDK and Interactions API](https://ai.google.dev/gemini-api/docs/interactions-overview).
Itinerary requests return `{ "itinerary": { ... }, "model": "..." }`;
recommendation requests return name-only objects in
`{ "recommendations": [{ "name": "..." }], "model": "..." }`.
