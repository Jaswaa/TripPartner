import assert from 'node:assert/strict'
import { once } from 'node:events'
import test from 'node:test'
import {
  dedupeDestinations,
  estimateRoadLeg,
  evaluateCircuitFeasibility,
  formatCircuitDestinationLabel,
  parseCircuitDestinations,
} from '../shared/circuitPlanner.js'
import { buildCandidateCircuits, groupCircuitSections } from './circuitRecommendations.js'
import { createApp } from './app.js'
import { createSqliteStore } from './db/sqlite.js'

const FRONTEND_ORIGIN = 'http://localhost:5173'
const JWT_SECRET = 'test-secret-with-at-least-thirty-two-bytes'

const startServer = async (context, { geminiClient, geminiApiKey = 'test-api-key' } = {}) => {
  const store = createSqliteStore({ databasePath: ':memory:' })
  const app = createApp({
    store,
    jwtSecret: JWT_SECRET,
    frontendOrigin: FRONTEND_ORIGIN,
    nodeEnvironment: 'test',
    cookieSameSite: 'lax',
    geminiClient,
    assistantGeminiClient: geminiClient,
    geminiApiKey,
    geminiModel: 'gemini-helium',
    geminiRecommendationFallbackModel: 'gemini-3.5-flash-lite',
  })
  const server = app.listen(0)
  await once(server, 'listening')
  const { port } = server.address()

  context.after(async () => {
    await new Promise((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve())
    })
    store.close()
  })

  return { baseUrl: `http://127.0.0.1:${port}`, store }
}

const registerSession = async (baseUrl, email = 'circuit-qa@example.invalid') => {
  const csrfRes = await fetch(`${baseUrl}/api/auth/csrf`, {
    headers: { origin: FRONTEND_ORIGIN },
  })
  const csrfJson = await csrfRes.json()
  const initCookie = csrfRes.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ')

  const response = await fetch(`${baseUrl}/api/auth/register`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      origin: FRONTEND_ORIGIN,
      cookie: initCookie,
      'x-csrf-token': csrfJson.csrfToken,
    },
    body: JSON.stringify({ name: 'Circuit QA', email, password: 'StrongPassword#2026' }),
  })
  assert.equal(response.status, 201)
  const data = await response.json()
  const cookie = response.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ')
  return { cookie: cookie || initCookie, csrfToken: data.csrfToken || csrfJson.csrfToken, user: data.user }
}

const buildMultiItineraryJson = (days = 3, destinations = ['Chikmagalur', 'Coorg']) => ({
  title: 'Hills Coffee Circuit',
  overview: 'A multi-destination coffee and hill station circuit.',
  estimatedCostPerPersonINR: 8500,
  estimatedCostGroupINR: 42500,
  costEstimateNote: 'Conservative estimates.',
  days: Array.from({ length: days }, (_, idx) => {
    const dest = destinations[Math.min(idx, destinations.length - 1)]
    const isDeparture = idx === days - 1
    return {
      day: idx + 1,
      dayType: idx === 0 ? 'arrival' : isDeparture ? 'departure' : 'sightseeing',
      destination: dest,
      stayLocation: isDeparture ? 'Overnight return' : dest,
      title: `${dest} exploration`,
      estimatedCostGroupINR: Math.round(42500 / days),
      schedule: [
        { startTime: '06:00', endTime: '08:00', endDayOffset: 0, title: `Arrive in ${dest}`, description: 'Morning arrival and freshen up.', location: dest, estimatedCostGroupINR: 1500 },
        { startTime: '08:30', endTime: '09:30', endDayOffset: 0, title: 'Breakfast', description: 'Local breakfast stop.', location: dest, estimatedCostGroupINR: 1000 },
        { startTime: '10:00', endTime: '12:30', endDayOffset: 0, title: `${dest} viewpoint`, description: 'Main scenic viewpoint.', location: dest, estimatedCostGroupINR: 2000 },
        { startTime: '13:00', endTime: '14:00', endDayOffset: 0, title: 'Lunch', description: 'Regional lunch.', location: dest, estimatedCostGroupINR: 1500 },
        { startTime: '15:00', endTime: '17:30', endDayOffset: 0, title: `${dest} heritage walk`, description: 'Afternoon sightseeing.', location: dest, estimatedCostGroupINR: 2500 },
        isDeparture
          ? { startTime: '18:30', endTime: '22:00', endDayOffset: 0, title: 'Return journey to Chennai', description: 'Evening departure back home.', location: 'En route', estimatedCostGroupINR: 5667 }
          : { startTime: '21:30', endTime: '06:30', endDayOffset: 1, title: `Overnight stay in ${dest}`, description: 'Rest overnight at local stay.', location: dest, estimatedCostGroupINR: 5667 },
      ],
      attractions: [`${dest} Viewpoint`],
      localFoodSuggestions: ['Local thali'],
      travelTips: ['Start early for hill roads.'],
    }
  }),
})

test('alias deduplication normalizes Mysore/Mysuru, Chikmagalur/Chikkamagaluru, and Coorg/Kodagu', () => {
  const result = dedupeDestinations(['Mysore', 'Mysuru', 'Chikkamagaluru', 'Chikmagalur', 'Madikeri', 'Coorg'])
  assert.deepEqual(result.unique, ['Mysuru', 'Chikmagalur', 'Coorg'])
  assert.equal(result.duplicates.length, 3)

  const label = formatCircuitDestinationLabel(['Chikmagalur', 'Coorg', 'Mysuru'])
  assert.equal(label, 'Chikmagalur → Coorg → Mysuru')
  assert.deepEqual(parseCircuitDestinations(label), ['Chikmagalur', 'Coorg', 'Mysuru'])
})

test('estimateRoadLeg returns conservative_estimate for known stops and unavailable for unknown places', () => {
  const leg = estimateRoadLeg('Chikmagalur', 'Coorg')
  assert.equal(leg.dataSource, 'conservative_estimate')
  assert.ok(leg.approxDistanceKm.min > 90 && leg.approxDistanceKm.max < 280)
  assert.ok(leg.estimatedHours.min > 2 && leg.estimatedHours.max < 9)

  const unknown = estimateRoadLeg('Chikmagalur', 'NonExistentVillageXYZ')
  assert.equal(unknown.dataSource, 'unavailable')
  assert.equal(unknown.approxDistanceKm, null)
})

test('interstate toggle filters Mysuru + Bandipur + Ooty correctly', () => {
  const intraState = buildCandidateCircuits({
    approach: 'ai_suggested',
    departureLocation: 'Chennai',
    selectedState: 'Karnataka',
    allowInterstate: false,
    days: 4,
    travellers: 5,
    budgetPerPersonINR: 9000,
  })
  assert.ok(intraState.length > 0)
  assert.equal(intraState.some((c) => c.interstate), false)

  const interState = buildCandidateCircuits({
    approach: 'primary_destination',
    departureLocation: 'Bengaluru',
    primaryDestination: 'Mysuru',
    allowInterstate: true,
    days: 4,
    travellers: 4,
    budgetPerPersonINR: 9000,
  })
  assert.ok(interState.some((c) => c.destinations.includes('Ooty') && c.destinations.includes('Mysuru')))
})

test('primary destination Chikmagalur is always preserved across recommended circuits', () => {
  const candidates = buildCandidateCircuits({
    approach: 'primary_destination',
    departureLocation: 'Chennai',
    primaryDestination: 'Chikmagalur',
    allowInterstate: false,
    days: 3,
    travellers: 5,
    budgetPerPersonINR: 7000,
  })
  assert.ok(candidates.length > 0)
  for (const circuit of candidates) {
    assert.ok(circuit.destinations.includes('Chikmagalur'))
  }
})

test('Chennai to Karnataka 3-day ₹7,000/person classifies long overnight circuits strictly as travel_intensive or not_recommended', () => {
  const fromChennai = buildCandidateCircuits({
    approach: 'ai_suggested',
    departureLocation: 'Chennai',
    selectedState: 'Karnataka',
    allowInterstate: false,
    days: 3,
    travellers: 5,
    budgetPerPersonINR: 7000,
  })
  const chennaiSections = groupCircuitSections(fromChennai)
  // Complete round-trip from Chennai to Karnataka is 18h+ -> must NOT be falsely labelled Comfortable!
  assert.equal(chennaiSections.bestMatches.length, 0)
  assert.ok(chennaiSections.travelIntensive.length >= 3, 'Expected realistic travel_intensive Karnataka circuits from Chennai')
  assert.equal(fromChennai.some((c) => c.states.some((s) => s !== 'Karnataka')), false)
  assert.ok(fromChennai.some((c) => c.isBaseStay))
  assert.ok(fromChennai.some((c) => c.isDynamic))

  const fromBengaluru = buildCandidateCircuits({
    approach: 'ai_suggested',
    departureLocation: 'Bengaluru',
    selectedState: 'Karnataka',
    allowInterstate: false,
    days: 3,
    travellers: 5,
    budgetPerPersonINR: 7000,
  })
  const blrMys = fromBengaluru.find((c) => c.destinations.includes('Mysuru') && c.destinations.includes('Srirangapatna'))
  const chnMys = fromChennai.find((c) => c.destinations.includes('Mysuru') && c.destinations.includes('Srirangapatna'))
  assert.ok(blrMys && chnMys)
  assert.equal(blrMys.feasibilityRating, 'comfortable')
  assert.ok(blrMys.estimatedBudgetPerPersonINR < chnMys.estimatedBudgetPerPersonINR)
  assert.ok(blrMys.feasibility.estimatedTotalTravelHours < chnMys.feasibility.estimatedTotalTravelHours)

  // Chennai -> Chikmagalur -> Coorg -> Mysuru (3 days) MUST be not_recommended
  const threeStop = evaluateCircuitFeasibility({
    destinations: ['Chikmagalur', 'Coorg', 'Mysuru'],
    departureLocation: 'Chennai',
    days: 3,
    travellers: 5,
    budgetPerPersonINR: 7000,
  })
  assert.equal(threeStop.rating, 'not_recommended')
  assert.ok(threeStop.totalRoundTripKm.max > threeStop.totalRoundTripKm.min)
})

test('sightseeing_excluding_overnight reports totalTripDaysIncludingTravel explicitly without hiding travel days', () => {
  const evaluation = evaluateCircuitFeasibility({
    destinations: ['Chikmagalur', 'Belur and Halebidu'],
    departureLocation: 'Chennai',
    days: 2,
    travellers: 5,
    budgetPerPersonINR: 7000,
    durationBasis: 'sightseeing_excluding_overnight',
  })
  assert.ok(evaluation.overnightTravelAssumed)
  assert.ok(evaluation.totalTripDaysIncludingTravel > 2)
})

test('custom 3-day Dandeli + Gokarna + Murudeshwar includes a trimmed alternative when not recommended', () => {
  const candidates = buildCandidateCircuits({
    approach: 'custom',
    departureLocation: 'Chennai',
    customDestinations: ['Dandeli', 'Gokarna', 'Murudeshwar'],
    days: 3,
    travellers: 5,
    budgetPerPersonINR: 7000,
  })
  assert.deepEqual(candidates[0].destinations, ['Dandeli', 'Gokarna', 'Murudeshwar'])
  assert.equal(candidates[0].isCustom, true)
  assert.ok(['travel_intensive', 'not_recommended'].includes(candidates[0].feasibilityRating))
  if (candidates[0].feasibilityRating === 'not_recommended') {
    assert.ok(candidates.some((c) => c.isAlternative && c.destinations.length === 2))
  }
})

test('unrealistic distant short low-budget circuit is flagged not_recommended with honest suggestions', () => {
  const evaluation = evaluateCircuitFeasibility({
    destinations: ['Leh', 'Manali', 'Kanyakumari'],
    departureLocation: 'Chennai',
    days: 3,
    travellers: 4,
    budgetPerPersonINR: 4000,
    durationBasis: 'total_including_travel',
  })
  assert.equal(evaluation.rating, 'not_recommended')
  assert.ok(evaluation.reasons.length >= 2)
  assert.ok(evaluation.suggestions.length >= 1)
})

test('POST /api/itinerary circuit-recommendations validates inputs and falls back deterministically offline', async (t) => {
  const { baseUrl } = await startServer(t, { geminiApiKey: '' })
  const csrfRes = await fetch(`${baseUrl}/api/auth/csrf`, { headers: { origin: FRONTEND_ORIGIN } })
  const { csrfToken } = await csrfRes.json()
  const cookie = csrfRes.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ')
  const headers = {
    'content-type': 'application/json',
    origin: FRONTEND_ORIGIN,
    cookie,
    'x-csrf-token': csrfToken,
  }

  const badCustom = await fetch(`${baseUrl}/api/itinerary`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      mode: 'circuit-recommendations',
      approach: 'custom',
      departureLocation: 'Chennai',
      customDestinations: ['Mysore', 'Mysuru'],
      travellers: 4,
      days: 3,
      budget: 7000,
      budgetType: 'person',
    }),
  })
  assert.equal(badCustom.status, 400)

  const ok = await fetch(`${baseUrl}/api/itinerary`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      mode: 'circuit-recommendations',
      approach: 'ai_suggested',
      departureLocation: 'Chennai',
      selectedState: 'Karnataka',
      allowInterstate: false,
      travellers: 5,
      days: 3,
      budget: 7000,
      budgetType: 'person',
    }),
  })
  assert.equal(ok.status, 200)
  const data = await ok.json()
  assert.ok(Array.isArray(data.circuits) && data.circuits.length > 0)
  assert.equal(data.recommendationSource, 'deterministic_catalogue')
  assert.equal(data.isOfflineEstimate, true)
})

test('multi-destination itinerary save, regen preserving Expense Tracker data, and assistant context work end to end', async (t) => {
  const capturedPrompts = []
  const geminiClient = {
    interactions: {
      create: async (payload) => {
        const prompt = typeof payload?.input === 'string'
          ? payload.input
          : JSON.stringify(payload)
        capturedPrompts.push(prompt)
        if (prompt.includes('TripPartner AI Travel Assistant') || prompt.includes('Is three days enough')) {
          return { output_text: 'Yes, you can add Mysuru on Day 3 if you extend to 4 days.' }
        }
        return { output_text: JSON.stringify(buildMultiItineraryJson(3, ['Chikmagalur', 'Coorg', 'Mysuru'])) }
      },
    },
  }

  const { baseUrl } = await startServer(t, { geminiClient })
  const session = await registerSession(baseUrl)

  // Generate & save multi-destination trip
  const genRes = await fetch(`${baseUrl}/api/itinerary`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      origin: FRONTEND_ORIGIN,
      cookie: session.cookie,
      'x-csrf-token': session.csrfToken,
      'idempotency-key': 'circuit-gen-key-0001',
    },
    body: JSON.stringify({
      mode: 'itinerary',
      tripMode: 'multi',
      circuitName: 'Hills & Heritage Circuit',
      destinations: ['Chikmagalur', 'Coorg', 'Mysuru'],
      durationBasis: 'total_including_travel',
      departureLocation: 'Chennai',
      destination: 'Chikmagalur → Coorg → Mysuru',
      travellers: 5,
      days: 3,
      budget: 9000,
      budgetType: 'person',
    }),
  })
  assert.equal(genRes.status, 200)
  const genData = await genRes.json()
  assert.ok(genData.tripId)
  assert.equal(genData.itinerary.tripMode, 'multi')
  assert.deepEqual(genData.itinerary.destinations, ['Chikmagalur', 'Coorg', 'Mysuru'])
  assert.ok(Array.isArray(genData.itinerary.transfers) && genData.itinerary.transfers.length >= 2)
  assert.ok(genData.itinerary.feasibility?.rating)

  // Initialize Expense Tracker travellers and add an expense before regenerating
  const initGroup = await fetch(`${baseUrl}/api/trips/${genData.tripId}/group`, {
    headers: { cookie: session.cookie },
  })
  assert.equal(initGroup.status, 200)

  const expRes = await fetch(`${baseUrl}/api/trips/${genData.tripId}/group/expenses`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      origin: FRONTEND_ORIGIN,
      cookie: session.cookie,
      'x-csrf-token': session.csrfToken,
      'idempotency-key': 'circuit-exp-key-0001',
    },
    body: JSON.stringify({
      title: 'Tempo traveller advance',
      category: 'Transportation',
      description: 'Circuit advance booking',
      amountINR: 10000,
      splitType: 'equal',
    }),
  })
  assert.equal(expRes.status, 201)

  // Regenerate in place
  const regenRes = await fetch(`${baseUrl}/api/itinerary`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      origin: FRONTEND_ORIGIN,
      cookie: session.cookie,
      'x-csrf-token': session.csrfToken,
      'idempotency-key': 'circuit-regen-key-0002',
    },
    body: JSON.stringify({
      mode: 'itinerary',
      tripId: genData.tripId,
      tripMode: 'multi',
      circuitName: 'Hills & Heritage Circuit',
      destinations: ['Chikmagalur', 'Coorg', 'Mysuru'],
      durationBasis: 'total_including_travel',
      departureLocation: 'Chennai',
      destination: 'Chikmagalur → Coorg → Mysuru',
      travellers: 5,
      days: 3,
      budget: 9000,
      budgetType: 'person',
    }),
  })
  assert.equal(regenRes.status, 200)
  const regenData = await regenRes.json()
  assert.equal(regenData.tripId, genData.tripId)

  // Verify Expense Tracker data remained intact
  const groupRes = await fetch(`${baseUrl}/api/trips/${genData.tripId}/group`, {
    headers: { cookie: session.cookie },
  })
  assert.equal(groupRes.status, 200)
  const groupData = await groupRes.json()
  assert.equal(groupData.expenses.length, 1)
  assert.equal(groupData.expenses[0].amountINR, 10000)

  // Verify assistant receives full multi-destination context
  const chatRes = await fetch(`${baseUrl}/api/assistant/chat`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      origin: FRONTEND_ORIGIN,
      cookie: session.cookie,
      'x-csrf-token': session.csrfToken,
    },
    body: JSON.stringify({
      tripId: genData.tripId,
      message: 'Is three days enough for Chikmagalur, Coorg and Mysuru?',
      history: [],
    }),
  })
  assert.equal(chatRes.status, 200)
  const assistantPrompt = capturedPrompts.at(-1)
  assert.match(assistantPrompt, /tripMode.*multi/)
  assert.match(assistantPrompt, /destinations.*Chikmagalur.*Coorg.*Mysuru/)
  assert.match(assistantPrompt, /transfers/)
  assert.match(assistantPrompt, /feasibility/)
})
