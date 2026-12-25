# TripPartner — Multi-Destination Trip Planning (Travel Circuits) Report

**Date:** 2026-12-25  
**Scope:** Extend TripPartner with intelligent multi-destination travel circuits while preserving single-destination planning, Midnight Explorer UI, simplified Expense Tracker, SQLite data, and existing Gemini reliability guarantees.  
**Pre-task Backup:** Created locally outside the repository prior to edits.

---

## 1. Architecture Changes

TripPartner now supports both `single` and `multi` planning modes through a shared deterministic circuit engine (`shared/circuitPlanner.js`), a backend circuit ranking module (`server/circuitRecommendations.js`), and backward-compatible extensions to the itinerary, assistant, saved trips, and PDF modules.

- **Shared Engine (`shared/circuitPlanner.js`)** — alias-aware destination normalization, deduplication, formatting/parsing (`Chikmagalur → Coorg → Mysuru`), reference coordinates (`DESTINATION_GEO`), conservative road-leg estimation (`estimateRoadLeg`), 30 curated Indian circuits across regions, nearby-destination discovery, and deterministic feasibility evaluation (`evaluateCircuitFeasibility`).
- **Backend Recommendation Engine (`server/circuitRecommendations.js`)** — candidate generation for all three multi-destination approaches, interstate filtering, primary-destination preservation, trimmed-alternative generation for impractical custom routes, and bounded Gemini ranking prompt/schema.
- **No paid APIs or new keys** — zero external routing APIs added. All road distances and transit durations are explicitly labelled conservative estimates.

## 2. Planning Flow Changes

Added a **`Single destination` / `Multiple destinations`** segmented toggle in Step 2 (`src/App.jsx` + `src/components/MultiDestinationPlanner.jsx`):

- **Single destination** — completely unchanged existing flow.
- **Multiple destinations** — supports 3 approaches:
  1. **AI Circuits** — select a state (or allow interstate combinations) to discover and compare ranked circuits.
  2. **From Primary Stop** — enter a primary destination (always preserved in every suggestion) with optional state filter and interstate toggle.
  3. **Custom Route** — search/add 2–6 stops via catalogue `<datalist>`, reorder stops earlier/later, remove stops, automatic alias duplicate blocking (`Mysore` / `Mysuru`, `Chikkamagaluru` / `Chikmagalur`, `Madikeri` / `Coorg`), and instant live feasibility preview.
- **Duration Basis** — defaults to `total_including_travel` (outbound + intercity + return included within selected days), with an explicit optional `sightseeing_excluding_overnight` mode.
- **Interstate Toggle** — defaults to `false` (respects selected state by default).

## 3. Recommendation & Ranking Logic

1. `buildCandidateCircuits()` builds deterministic candidates from `CURATED_CIRCUITS` and `findNearbyDestinationNames()`:
   - Filters out interstate circuits unless `allowInterstate: true`.
   - Always preserves `primaryDestination` when `approach === 'primary_destination'`.
   - For `approach === 'custom'`, keeps the user's exact ordered stops first (`isCustom: true`) and never silently removes stops. If a custom 3+ stop circuit is rated `not_recommended`, appends a separate trimmed alternative card (`isAlternative: true`) for user approval.
2. `POST /api/itinerary` with `mode: 'circuit-recommendations'` ranks eligible candidates via `gemini-3.5-flash-lite` (returning `recommendationSource: 'gemini_ranked_circuits'`), falling back cleanly to `deterministic_catalogue` when unconfigured, empty, or temporarily failing.

## 4. Feasibility Rules

`evaluateCircuitFeasibility()` classifies every circuit honestly into:
- **Comfortable**
- **Travel-intensive**
- **Not recommended**

### Road-Leg Speed Calibration (updated during live QA)
Earlier uniform hill factors overestimated long highway approaches (e.g., Chennai → Dandeli). `estimateRoadLeg()` now distinguishes:
- **Ghat / hill-to-hill leg** (`bothHill` or `eitherHill && straightKm < 160`): winding factor `1.48`, `28–40 km/h`.
- **Mixed long-distance approach** (`eitherHill && straightKm >= 160`, e.g., Chennai → Chikmagalur / Dandeli): winding factor `1.28`, `44–56 km/h`.
- **Plains highway leg**: winding factor `1.25`, `48–62 km/h`.

If a requested circuit is tight or exceeds budget, the API returns explicit reasons and actionable suggestions (increase duration, remove a stop, consider overnight transit, or adjust budget) without fabricating lower costs.

## 5. Database Compatibility

**Zero SQLite schema migrations required.**
- Existing `trips.destination` (`TEXT`, max `120` chars) stores the ordered label (e.g., `Mysuru → Coorg`).
- Existing `trips.itinerary_json` stores backward-compatible multi-destination metadata: `tripMode`, `circuitName`, `destinations`, `durationBasis`, `feasibility`, `transfers`, and per-day `destination` / `stayLocation`.
- Existing single-destination trips remain 100% compatible.
- Verified DB integrity after QA cleanup: **1 existing user, 12 existing trips, 0 orphan rows** across `trip_travellers`, `trip_expenses`, and `trip_payments`.

## 6. Gemini Schema Changes

- Added `CIRCUIT_RANKING_SCHEMA` for `mode: 'circuit-recommendations'`.
- Extended `itinerarySchema` day items with optional `destination` and `stayLocation` text fields (no extra nested constraints, keeping structured-output compatibility).
- Extended `server/routes/assistant.js` (`buildTripContext`) to include `tripMode`, `circuitName`, `destinations`, `durationBasis`, `feasibility`, `transfers`, and per-day `destination` / `stayLocation`.
- All existing timeout, bounded retry, schema validation, and idempotency mechanisms remain preserved.

## 7. Files Created / Modified

**Created:**
- `shared/circuitPlanner.js`
- `server/circuitRecommendations.js`
- `src/components/MultiDestinationPlanner.jsx`
- `src/components/feasibilityMeta.js` (extracted to keep Fast Refresh lint clean)
- `server/multiDestination.test.js`
- `MULTI_DESTINATION_REPORT.md`

**Modified:**
- `server/routes/itinerary.js` (`mode: 'circuit-recommendations'` + multi-destination `mode: 'itinerary'`)
- `server/routes/assistant.js` (multi-destination trip context)
- `src/App.jsx` (planner mode toggle, builder, `circuit-recommendations` step, snapshot/request wiring)
- `src/ItineraryResultsPage.jsx` (circuit overview strip, `Day N · <destination>`, `Stay:` badge, multi-stop Google Maps directions link, ordered stops corridor, per-day `stopDestination` search suffix)
- `src/auth/MyTripsPage.jsx` (`parseCircuitDestinations` thumbnail + `CIRCUIT · N STOPS` badge on list summaries)
- `src/auth/SavedTripPage.jsx` (preserve multi-destination fields during in-place regeneration)
- `src/itineraryPdf.js` (multi-destination hero/overview, `DAY N · <destination>`, `STAY: <stayLocation>`, multi-stop round-trip Google Maps link, sanitized `→`/`↗` glyphs to prevent Roboto tofu boxes)
- `src/destinationImages.js` (fixed verified Karnataka Wikipedia titles: `Gokarna beach`, `Badami cave temples`, `Hoysaleswara Temple`)
- `src/itineraryPdf.test.js` (added multi-destination PDF test)

## 8. Test Results

### Automated Checks (All Passing)
| Suite | Command | Result | Duration |
|---|---|---|---|
| Lint | `npm run lint` (`oxlint`) | **0 warnings, 0 errors** (64 files) | `0.48s` |
| Frontend tests | `node --test src/*.test.js` | **25 / 25 passed** | `3.30s` |
| Backend tests | `npm --prefix server test` | **66 / 66 passed** (58 existing + 8 new) | `23.29s` |
| Production build | `npm run build` (`vite build`) | **Passed** | `2.15s` |

### Live API Scenarios (`http://localhost:3001`)
| Scenario | Inputs | Status & Latency | Outcome |
|---|---|---|---|
| **B — AI Circuits (KA)** | Chennai, 3d, 5t, ₹7,000/p | `200 OK` · `2.57s` | 8 Karnataka circuits via `gemini_ranked_circuits`; top picks `Chikmagalur → Belur and Halebidu` (`rec 4–6d`, `~₹9,700/p`), `Chikmagalur → Sakleshpur` (`rec 4–6d`, `~₹9,900/p`); honest `not_recommended` for 3 days from Chennai |
| **C — Primary Stop** | Chennai, primary `Chikmagalur`, 3d | `200 OK` · `1.67s` | Every returned circuit preserved `Chikmagalur` |
| **D — Custom Route** | Chennai, `Dandeli + Gokarna + Murudeshwar`, 3d | `200 OK` · `1.24s` | Exact stops kept (`~48h` est. road transit, `not_recommended`, `rec 5–7d`, `~₹12,500/p`) + separate trimmed alternative `Dandeli & Gokarna` |
| **E — Interstate** | Bengaluru, primary `Mysuru`, `allowInterstate: true`, 4d | `200 OK` · `1.47s` | Included `Mysuru → Ooty` (`travel_intensive`, `rec 4–6d`) and `Mysuru → Bandipur → Ooty` (`travel_intensive`, `rec 5–7d`) |
| **F — Unrealistic** | Chennai, `Leh + Manali + Kanyakumari`, 3d, ₹4,000/p | `200 OK` · `1.15s` | Flagged `not_recommended` (`~197h` est. transit, `~₹35,200/p`, `₹31,200/p` above target) with actionable suggestions |
| **G — Live Save + Expense Tracker + Assistant** | Bengaluru → `Mysuru → Coorg`, 3d, 4t, ₹8,000/p | Generate `6.52s` · Chat `1.55s` | Saved `tripMode: "multi"`, `estimatedCostGroupINR: 32000`, `3` transfers, `travel_intensive`; Expense Tracker initialized & stored `₹6,000` (`600000` paise); live assistant replied `200 OK` |

### Visual PDF Inspection (`read_file`)
- Rendered live `TripPartner_MultiDest_Mysuru_Coorg.pdf` (`79 KB`, `5` pages, `hasTofuArrow: false`).
- Verified visually: Midnight Navy hero (`Mysuru to Coorg`), zero tofu arrows, ₹32,000 / ₹8,000 / ₹8,000 budget cards, category progress bars, honest feasibility warning (`~18 hrs` road transit), `DAY 1 · Mysuru` (`STAY: MYSURU`), `DAY 2 · Coorg` (`STAY: COORG`), `DAY 3 · Bengaluru` (`STAY: BENGALURU`), color-coded vector timeline icons, clickable `Open directions in Google Maps` link, and per-stop `View map` links.

## 9. Browser Verification & Bugs Caught/Fixed

Verified live on `http://localhost:5173` ↔ `http://localhost:3001` with a disposable QA account (deleted after verification). Zero console errors and zero HTTP 4xx/5xx failures on final re-verification.

- **Bugs caught during first browser pass and fixed:**
  1. `MyTripsPage.jsx` omitted `CIRCUIT · 2 STOPS` badge because `GET /api/trips` returns summary rows without `itinerary` JSON → fixed to derive count from `parseCircuitDestinations(trip.destination)`.
  2. `CircuitRecommendationCards` feasibility pill dark backdrop was overridden by `meta.badgeClass` background utility → pinned explicit dark frosted backdrop (`rgba(11, 17, 32, 0.9)`) for crisp contrast over bright skies.
  3. `Route & Map` per-activity `Map` links appended combined `Mysuru → Coorg` → fixed to use `day.destination` (verified `Abbey Falls, Coorg`).
  4. 3 Karnataka Wikipedia REST summary titles returned 404 (`Om Beach, Gokarna`, `Agastya Lake, Badami`, `Chennakesava Temple, Belur`) → updated to verified HTTP 200 titles (`Gokarna beach`, `Badami cave temples`, `Hoysaleswara Temple`).
- **Host-verified final screenshots:**
  - Desktop circuit recommendation cards (fixed badges + scenic photos): verified locally in browser QA (`final_step_69.png`, not committed to repo).
  - Mobile (`390×844`) saved multi-destination trip (no horizontal overflow, `Day 1 · Mysuru`, `Stay: Mysuru`): verified locally in browser QA (`final_step_47.png`, not committed to repo).

## 10. Performance Summary

- Circuit recommendations (live Gemini ranking): `1.15s – 2.57s`
- Live 3-day multi-destination itinerary generation: `6.52s`
- Live multi-destination AI assistant reply: `1.55s`
- Production bundle build: `2.15s` (`index.js` `534.04 kB` / `156.45 kB` gzip; `GroupManagerTab.js` lazy chunk `33.87 kB`; `itineraryPdf.js` lazy chunk `2,197.43 kB`)

## 11. Known Limitations & Remaining Polish

1. **Estimated transit (no live navigation API):** Road distances and travel durations are conservative haversine-based estimates with winding/terrain factors, clearly marked as estimates rather than live GPS/traffic data.
2. **Dandeli Wikipedia lookup flake:** During final screenshot capture, `Dandeli` returned `status: 0` momentarily (likely transient client/network timing) while `Dandeli Wildlife Sanctuary` and `Kali River (Karnataka)` returned `200 OK`; consider adding a curated static photo URL for Dandeli later.
3. **PDF Day 2 header orphan:** On the inspected 5-page `Mysuru to Coorg` PDF, the Day 2 Midnight Navy header bar sat near the bottom of page 2 while its first activity card began on page 3; wrapping the day header + first timeline row in an unbreakable block would tighten pagination further.
4. **Budget donut sum note:** In the generated `Mysuru → Coorg` trip, individual activity estimates summed to `₹27,000` while the reconciled daily/group estimate was `₹32,000` (`₹5,000` unallocated buffer/offset displayed transparently).
5. **Mobile FAB overlap:** On `390×844` mobile viewports, the floating `Ask TripPartner AI` button can briefly overlap scrolled text beneath it.

## 12. Restrictions Respected

- Single-destination planning preserved and tested.
- Simplified Expense Tracker preserved unchanged and verified intact across itinerary regeneration.
- No existing users/trips deleted; disposable QA account and scratch credentials cleaned up.
- No `.env` secrets read, exposed, modified, or committed.
- No paid services or new API keys added.
- Not pushed to GitHub and not deployed.
