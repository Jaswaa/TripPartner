import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import test from 'node:test'
import { createApp } from './app.js'
import { createSqliteStore } from './db/sqlite.js'

const FRONTEND_ORIGIN = 'http://localhost:5173'
const JWT_SECRET = 'test-secret-with-at-least-thirty-two-bytes'
const TEST_TRIP = {
  mode: 'itinerary',
  departureLocation: 'Bengaluru',
  destination: 'Mysuru',
  travellers: 2,
  days: 1,
  budget: 12000,
  budgetType: 'person',
}

const makeItinerary = (title) => ({
  title,
  overview: `Overview for ${title}.`,
  estimatedCostPerPersonINR: 6000,
  estimatedCostGroupINR: 12000,
  costEstimateNote: 'Approximate test estimate.',
  days: [{
    day: 1,
    dayType: 'arrival_and_departure',
    title: 'A day in Mysuru',
    estimatedCostGroupINR: 12000,
    attractions: ['Mysore Palace'],
    localFoodSuggestions: ['Local breakfast'],
    travelTips: ['Confirm current opening hours.'],
    schedule: [
      { startTime: '07:00', endTime: '08:00', endDayOffset: 0, title: 'Breakfast', description: 'Have breakfast.', location: 'Bengaluru', estimatedCostGroupINR: 500 },
      { startTime: '08:00', endTime: '10:00', endDayOffset: 0, title: 'Travel to Mysuru', description: 'Allow time for the journey.', location: 'En route', estimatedCostGroupINR: 2000 },
      { startTime: '10:00', endTime: '11:00', endDayOffset: 0, title: 'Visit palace', description: 'Explore the palace.', location: 'Mysore Palace', estimatedCostGroupINR: 1000 },
      { startTime: '11:00', endTime: '12:00', endDayOffset: 0, title: 'Rest break', description: 'Take a short break.', location: 'Mysuru', estimatedCostGroupINR: 0 },
      { startTime: '12:00', endTime: '13:00', endDayOffset: 0, title: 'Lunch', description: 'Have a regional meal.', location: 'Mysuru', estimatedCostGroupINR: 1500 },
      { startTime: '13:00', endTime: '15:00', endDayOffset: 0, title: 'Return journey', description: 'Travel back to Bengaluru.', location: 'En route', estimatedCostGroupINR: 3000 },
    ],
  }],
})

const createCookieJar = () => {
  const cookies = new Map()
  return {
    apply(response) {
      for (const header of response.headers.getSetCookie()) {
        const [cookie] = header.split(';', 1)
        const separator = cookie.indexOf('=')
        if (separator < 0) continue
        const name = cookie.slice(0, separator)
        const value = cookie.slice(separator + 1)
        if (value) cookies.set(name, value)
        else cookies.delete(name)
      }
    },
    header() {
      return [...cookies.entries()]
        .map(([name, value]) => `${name}=${value}`)
        .join('; ')
    },
  }
}

const startTestServer = async (testContext, {
  respond = async () => makeItinerary('Generated itinerary'),
  assistantRespond = async () => 'I can help you plan this trip.',
  geminiItineraryModel = 'test-primary-model',
  geminiItineraryFallbackModel = 'test-fallback-model',
  assistantGeminiModel = 'test-assistant-model',
  assistantGeminiFallbackModel = 'test-assistant-fallback-model',
  assistantModelDefaults = false,
  assistantRateLimit,
} = {}) => {
  const store = createSqliteStore({ databasePath: ':memory:' })
  let generationCalls = 0
  const itineraryRequests = []
  const geminiClient = {
    interactions: {
      create: async (request) => {
        generationCalls += 1
        itineraryRequests.push(request)
        const itinerary = await respond(generationCalls, request)
        if (
          itinerary
          && typeof itinerary === 'object'
          && typeof itinerary.output_text === 'string'
        ) {
          return itinerary
        }
        return {
          output_text: typeof itinerary === 'string'
            ? itinerary
            : JSON.stringify(itinerary),
        }
      },
    },
  }
  const assistantRequests = []
  const assistantGeminiClient = {
    interactions: {
      create: async (request, requestOptions) => {
        assistantRequests.push({ ...request, requestOptions })
        return { output_text: await assistantRespond(request, assistantRequests.length) }
      },
    },
  }
  const app = createApp({
    store,
    jwtSecret: JWT_SECRET,
    frontendOrigin: FRONTEND_ORIGIN,
    nodeEnvironment: 'test',
    cookieSameSite: 'lax',
    geminiApiKey: 'test-only-key',
    geminiClient,
    geminiItineraryModel,
    geminiItineraryFallbackModel,
    assistantGeminiClient,
    ...(!assistantModelDefaults && {
      assistantGeminiModel,
      assistantGeminiFallbackModel,
    }),
    assistantRateLimit,
    assistantGeminiRetrySleep: async () => {},
    assistantGeminiRetryRandom: () => 0.5,
  })
  const server = app.listen(0)
  await once(server, 'listening')
  const { port } = server.address()

  testContext.after(async () => {
    await new Promise((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve())
    })
    store.close()
  })

  return {
    store,
    url: `http://127.0.0.1:${port}`,
    getGenerationCalls: () => generationCalls,
    itineraryRequests,
    assistantRequests,
  }
}

const captureAssistantLogs = (testContext) => {
  const original = {
    info: console.info,
    warn: console.warn,
    error: console.error,
  }
  const logs = { info: [], warn: [], error: [] }

  console.info = (...args) => logs.info.push(args)
  console.warn = (...args) => logs.warn.push(args)
  console.error = (...args) => logs.error.push(args)
  testContext.after(() => {
    console.info = original.info
    console.warn = original.warn
    console.error = original.error
  })

  return logs
}

const sendAuth = async (url, jar, path, {
  method = 'GET',
  body,
  csrfToken,
} = {}) => {
  const headers = { Origin: FRONTEND_ORIGIN }
  if (jar.header()) headers.Cookie = jar.header()
  if (csrfToken) headers['X-CSRF-Token'] = csrfToken
  if (body !== undefined) headers['Content-Type'] = 'application/json'

  const response = await fetch(`${url}/api/auth${path}`, {
    method,
    headers,
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  })
  jar.apply(response)
  return response
}

const createAccount = async (url, email) => {
  const jar = createCookieJar()
  const csrfResponse = await sendAuth(url, jar, '/csrf')
  const { csrfToken } = await csrfResponse.json()
  const registerResponse = await sendAuth(url, jar, '/register', {
    method: 'POST',
    csrfToken,
    body: { name: 'My Trips User', email, password: 'correct horse battery staple' },
  })
  assert.equal(registerResponse.status, 201)
  const account = await registerResponse.json()
  return { jar, user: account.user, csrfToken: account.csrfToken }
}

const sendItinerary = (url, account, trip = TEST_TRIP, key = 'operation-key-0001') => (
  fetch(`${url}/api/itinerary`, {
    method: 'POST',
    headers: {
      Origin: FRONTEND_ORIGIN,
      Cookie: account.jar.header(),
      'Content-Type': 'application/json',
      'X-CSRF-Token': account.csrfToken,
      'Idempotency-Key': key,
    },
    body: JSON.stringify(trip),
  })
)

const sendTrips = (url, account, path, {
  method = 'GET',
  body,
} = {}) => {
  const headers = { Origin: FRONTEND_ORIGIN }
  if (account?.jar.header()) headers.Cookie = account.jar.header()
  if (body !== undefined) headers['Content-Type'] = 'application/json'
  if (['PATCH', 'DELETE'].includes(method)) {
    headers['X-CSRF-Token'] = account.csrfToken
  }
  return fetch(`${url}/api/trips${path}`, {
    method,
    headers,
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  })
}

const sendAssistantChat = (url, account, body) => {
  const headers = {
    Origin: FRONTEND_ORIGIN,
    'Content-Type': 'application/json',
  }
  if (account?.jar.header()) headers.Cookie = account.jar.header()
  if (account?.csrfToken) headers['X-CSRF-Token'] = account.csrfToken

  return fetch(`${url}/api/assistant/chat`, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
  })
}

const createTrip = async (url, account, trip = TEST_TRIP, key = 'operation-key-0001') => {
  const response = await sendItinerary(url, account, trip, key)
  assert.equal(response.status, 200)
  return response.json()
}

test('trip list and item APIs enforce ownership for two users', async (context) => {
  const { url } = await startTestServer(context)
  const userA = await createAccount(url, 'a@example.com')
  const userB = await createAccount(url, 'b@example.com')
  const tripA = await createTrip(url, userA, TEST_TRIP, 'shared-operation-key')
  const tripB = await createTrip(url, userB, {
    ...TEST_TRIP,
    destination: 'Coorg',
  }, 'shared-operation-key')

  assert.equal((await sendTrips(url, null, '/')).status, 401)

  const listA = await sendTrips(url, userA, '/')
  assert.equal(listA.status, 200)
  assert.deepEqual((await listA.json()).trips.map((trip) => trip.id), [tripA.tripId])

  assert.equal((await sendTrips(url, userA, `/${tripB.tripId}`)).status, 404)
  assert.equal((await sendTrips(url, userA, `/${tripB.tripId}`, {
    method: 'PATCH',
    body: { destination: 'Changed by A' },
  })).status, 404)
  assert.equal((await sendTrips(url, userA, `/${tripB.tripId}`, {
    method: 'DELETE',
  })).status, 404)

  const tripBStillExists = await sendTrips(url, userB, `/${tripB.tripId}`)
  assert.equal(tripBStillExists.status, 200)
  assert.equal((await tripBStillExists.json()).trip.destination, 'Coorg')
})

test('CORS permits the idempotency header used by itinerary generation', async (context) => {
  const { url } = await startTestServer(context)
  const response = await fetch(`${url}/api/itinerary`, {
    method: 'OPTIONS',
    headers: {
      Origin: FRONTEND_ORIGIN,
      'Access-Control-Request-Method': 'POST',
      'Access-Control-Request-Headers': 'content-type,x-csrf-token,idempotency-key',
    },
  })

  assert.equal(response.status, 204)
  assert.match(
    response.headers.get('access-control-allow-headers'),
    /idempotency-key/i,
  )
})

test('same idempotency key returns one saved trip; different inputs conflict', async (context) => {
  const { url, store, getGenerationCalls } = await startTestServer(context)
  const user = await createAccount(url, 'repeat@example.com')
  const first = await createTrip(url, user)
  const repeated = await createTrip(url, user)

  assert.equal(repeated.tripId, first.tripId)
  assert.equal(getGenerationCalls(), 1)
  assert.equal(store.trips.listByUser(user.user.id).length, 1)

  const conflict = await sendItinerary(url, user, {
    ...TEST_TRIP,
    destination: 'Coorg',
  })
  assert.equal(conflict.status, 409)
  assert.equal(store.trips.listByUser(user.user.id).length, 1)
})

test('concurrent submissions with the same key save one trip and use one generation', async (context) => {
  let releaseGeneration
  const generationGate = new Promise((resolve) => {
    releaseGeneration = resolve
  })
  const { url, store, getGenerationCalls } = await startTestServer(context, {
    respond: async () => {
      await generationGate
      return makeItinerary('Concurrent itinerary')
    },
  })
  const user = await createAccount(url, 'concurrent@example.com')
  const firstPromise = sendItinerary(url, user, TEST_TRIP, 'concurrent-operation-01')
  const secondPromise = sendItinerary(url, user, TEST_TRIP, 'concurrent-operation-01')
  await new Promise((resolve) => setTimeout(resolve, 20))
  releaseGeneration()
  const [first, second] = await Promise.all([firstPromise, secondPromise])
  const [firstData, secondData] = await Promise.all([first.json(), second.json()])

  assert.equal(first.status, 200)
  assert.equal(second.status, 200)
  assert.equal(firstData.tripId, secondData.tripId)
  assert.equal(getGenerationCalls(), 1)
  assert.equal(store.trips.listByUser(user.user.id).length, 1)
})

test('a new idempotency key creates a separate logical trip with identical details', async (context) => {
  const { url, store, getGenerationCalls } = await startTestServer(context)
  const user = await createAccount(url, 'new-operation@example.com')
  const first = await createTrip(url, user, TEST_TRIP, 'different-operation-0001')
  const second = await createTrip(url, user, TEST_TRIP, 'different-operation-0002')

  assert.notEqual(first.tripId, second.tripId)
  assert.equal(getGenerationCalls(), 2)
  assert.equal(store.trips.listByUser(user.user.id).length, 2)
})

test('SQLite uniqueness rejects a concurrent duplicate operation write', async (context) => {
  const { url, store } = await startTestServer(context)
  const user = await createAccount(url, 'database-unique@example.com')
  const createdAt = new Date().toISOString()
  const makeTrip = (id) => ({
    id,
    userId: user.user.id,
    departureLocation: TEST_TRIP.departureLocation,
    destination: TEST_TRIP.destination,
    travellers: TEST_TRIP.travellers,
    days: TEST_TRIP.days,
    budget: TEST_TRIP.budget,
    budgetType: TEST_TRIP.budgetType,
    itinerary: makeItinerary('Unique constraint test'),
    model: 'test-model',
    createdAt,
    idempotencyKey: 'database-unique-operation',
  })
  const makeOperation = () => ({
    idempotencyKey: 'database-unique-operation',
    requestHash: 'same-request-hash',
    createdAt,
  })

  const outcomes = await Promise.allSettled([
    Promise.resolve().then(() => store.trips.createGenerated(
      makeTrip(randomUUID()),
      makeOperation(),
    )),
    Promise.resolve().then(() => store.trips.createGenerated(
      makeTrip(randomUUID()),
      makeOperation(),
    )),
  ])

  assert.equal(outcomes.filter((outcome) => outcome.status === 'fulfilled').length, 1)
  assert.equal(outcomes.filter((outcome) => outcome.status === 'rejected').length, 1)
  assert.equal(store.trips.listByUser(user.user.id).length, 1)
})

test('invalid first itinerary is corrected on attempt two and saves exactly one trip', async (context) => {
  const { url, store, getGenerationCalls, itineraryRequests } = await startTestServer(context, {
    respond: async (call) => call === 1 ? {} : makeItinerary('Retried itinerary'),
  })
  const user = await createAccount(url, 'retry@example.com')
  const response = await sendItinerary(url, user, TEST_TRIP, 'corrected-itinerary-operation')

  assert.equal(response.status, 200)
  const saved = await response.json()
  assert.equal(saved.itinerary.title, 'Retried itinerary')
  assert.equal(getGenerationCalls(), 2)
  assert.equal(itineraryRequests.length, 2)
  assert.deepEqual(
    itineraryRequests.map(({ model }) => model),
    ['test-primary-model', 'test-primary-model'],
  )
  assert.match(itineraryRequests[0].input, /"destination":"Mysuru"/)
  assert.ok(itineraryRequests[1].input.startsWith(itineraryRequests[0].input))
  assert.match(itineraryRequests[1].input, /title is required/)
  assert.equal(itineraryRequests[0].generation_config.max_output_tokens, 4_300)
  assert.equal(itineraryRequests[1].generation_config.max_output_tokens, 6_300)
  assert.equal(
    itineraryRequests[0].response_format.schema.properties.days.minItems,
    undefined,
  )
  assert.equal(
    itineraryRequests[0].response_format.schema.properties.days.maxItems,
    undefined,
  )
  assert.equal(store.trips.listByUser(user.user.id).length, 1)
})

test('truncated Gemini responses are corrected with an increased output-token limit', async (context) => {
  const { url, itineraryRequests, getGenerationCalls } = await startTestServer(context, {
    respond: async (call) => call === 1
      ? { status: 'incomplete', output_text: '{"title":"Partial' }
      : makeItinerary('Completed itinerary'),
  })
  const user = await createAccount(url, 'truncated-itinerary@example.com')

  const response = await sendItinerary(url, user, TEST_TRIP, 'truncated-itinerary-operation')

  assert.equal(response.status, 200)
  assert.equal((await response.json()).itinerary.title, 'Completed itinerary')
  assert.equal(getGenerationCalls(), 2)
  assert.match(itineraryRequests[1].input, /output was incomplete/)
  assert.ok(
    itineraryRequests[1].generation_config.max_output_tokens
      > itineraryRequests[0].generation_config.max_output_tokens,
  )
})

test('invalid JSON is retried and fails without saving after recovery attempts are exhausted', async (context) => {
  const { url, store, getGenerationCalls } = await startTestServer(context, {
    respond: async () => '{ invalid JSON',
  })
  const user = await createAccount(url, 'invalid-json@example.com')
  const response = await sendItinerary(url, user, TEST_TRIP, 'invalid-json-operation')
  const data = await response.json()

  assert.equal(response.status, 502)
  assert.match(data.error, /invalid itinerary/i)
  assert.equal(getGenerationCalls(), 3)
  assert.equal(store.trips.listByUser(user.user.id).length, 0)
})

test('invalid itinerary exhausts correction attempts without saving', async (context) => {
  const { url, store, getGenerationCalls, itineraryRequests } = await startTestServer(context, {
    respond: async () => ({ ...makeItinerary('Invalid itinerary'), days: [] }),
  })
  const user = await createAccount(url, 'invalid-itinerary@example.com')
  const response = await sendItinerary(url, user, TEST_TRIP, 'invalid-itinerary-operation')
  const data = await response.json()

  assert.equal(response.status, 502)
  assert.match(data.error, /invalid itinerary/i)
  assert.equal(getGenerationCalls(), 3)
  assert.deepEqual(
    itineraryRequests.map(({ model }) => model),
    ['test-primary-model', 'test-primary-model', 'test-fallback-model'],
  )
  assert.equal(store.trips.listByUser(user.user.id).length, 0)
})

test('database failure returns an explicit error and the same idempotency key can retry', async (context) => {
  const { url, store, getGenerationCalls } = await startTestServer(context)
  const user = await createAccount(url, 'save-retry@example.com')
  const createGenerated = store.trips.createGenerated
  store.trips.createGenerated = () => {
    throw new Error('Synthetic SQLite failure.')
  }

  const failed = await sendItinerary(url, user, TEST_TRIP, 'save-retry-operation')
  const failedData = await failed.json()

  assert.equal(failed.status, 500)
  assert.match(failedData.error, /generated but could not be saved/i)
  assert.equal(getGenerationCalls(), 1)
  assert.equal(store.trips.listByUser(user.user.id).length, 0)

  store.trips.createGenerated = createGenerated
  const retry = await sendItinerary(url, user, TEST_TRIP, 'save-retry-operation')
  assert.equal(retry.status, 200)
  assert.equal(getGenerationCalls(), 2)
  assert.equal(store.trips.listByUser(user.user.id).length, 1)
})

test('regeneration updates the owned trip and exhausted correction preserves its itinerary', async (context) => {
  const { url, store, getGenerationCalls } = await startTestServer(context, {
    respond: async (call) => {
      if (call === 1) return makeItinerary('Original saved itinerary')
      if (call === 2) return makeItinerary('Updated saved itinerary')
      return {}
    },
  })
  const user = await createAccount(url, 'regenerate@example.com')
  const created = await createTrip(url, user, TEST_TRIP, 'initial-trip-operation-01')
  const updatedRequest = {
    ...TEST_TRIP,
    destination: 'Coorg',
    tripId: created.tripId,
  }

  const regenerated = await sendItinerary(
    url,
    user,
    updatedRequest,
    'regeneration-operation-01',
  )
  assert.equal(regenerated.status, 200)
  assert.equal((await regenerated.json()).itinerary.title, 'Updated saved itinerary')

  const failedRegeneration = await sendItinerary(
    url,
    user,
    { ...updatedRequest, destination: 'Ooty' },
    'regeneration-operation-02',
  )
  assert.equal(failedRegeneration.status, 502)
  assert.equal(getGenerationCalls(), 5)

  const saved = await sendTrips(url, user, `/${created.tripId}`)
  const savedTrip = (await saved.json()).trip
  assert.equal(savedTrip.destination, 'Coorg')
  assert.equal(savedTrip.itinerary.title, 'Updated saved itinerary')
  assert.equal(store.trips.listByUser(user.user.id).length, 1)
})

test('database failure during regeneration keeps the saved itinerary and permits retry', async (context) => {
  const { url, store, getGenerationCalls } = await startTestServer(context)
  const user = await createAccount(url, 'regenerate-save-failure@example.com')
  const created = await createTrip(url, user, TEST_TRIP, 'before-save-failure-key')
  const updateGeneratedForUser = store.trips.updateGeneratedForUser
  store.trips.updateGeneratedForUser = () => {
    throw new Error('Synthetic regeneration database failure.')
  }
  const regenerationRequest = {
    ...TEST_TRIP,
    destination: 'Coorg',
    tripId: created.tripId,
  }

  const failed = await sendItinerary(
    url,
    user,
    regenerationRequest,
    'regeneration-save-failure-key',
  )
  assert.equal(failed.status, 500)
  assert.equal(getGenerationCalls(), 2)

  let savedResponse = await sendTrips(url, user, `/${created.tripId}`)
  let savedTrip = (await savedResponse.json()).trip
  assert.equal(savedTrip.destination, TEST_TRIP.destination)
  assert.equal(savedTrip.itinerary.title, 'Generated itinerary')

  store.trips.updateGeneratedForUser = updateGeneratedForUser
  const retry = await sendItinerary(
    url,
    user,
    regenerationRequest,
    'regeneration-save-failure-key',
  )
  assert.equal(retry.status, 200)
  assert.equal(getGenerationCalls(), 3)

  savedResponse = await sendTrips(url, user, `/${created.tripId}`)
  savedTrip = (await savedResponse.json()).trip
  assert.equal(savedTrip.destination, 'Coorg')
  assert.equal(store.trips.listByUser(user.user.id).length, 1)
})

test('trip inputs can be edited and owned trips can be deleted', async (context) => {
  const { url } = await startTestServer(context)
  const user = await createAccount(url, 'edit-delete@example.com')
  const created = await createTrip(url, user)

  const update = await sendTrips(url, user, `/${created.tripId}`, {
    method: 'PATCH',
    body: { destination: 'Coorg', days: 3, budget: 15000 },
  })
  assert.equal(update.status, 200)
  const updatedTrip = (await update.json()).trip
  assert.equal(updatedTrip.destination, 'Coorg')
  assert.equal(updatedTrip.days, 3)
  assert.equal(updatedTrip.budget, 15000)

  const deletion = await sendTrips(url, user, `/${created.tripId}`, { method: 'DELETE' })
  assert.equal(deletion.status, 204)
  assert.equal((await sendTrips(url, user, `/${created.tripId}`)).status, 404)
})

test('assistant chat requires an authenticated session and CSRF token', async (context) => {
  const { url, assistantRequests } = await startTestServer(context)
  const payload = {
    tripId: randomUUID(),
    message: 'What should we pack?',
    history: [],
  }

  const unauthenticated = await sendAssistantChat(url, null, payload)
  assert.equal(unauthenticated.status, 401)

  const user = await createAccount(url, 'assistant-auth@example.com')
  const withoutCsrf = await fetch(`${url}/api/assistant/chat`, {
    method: 'POST',
    headers: {
      Origin: FRONTEND_ORIGIN,
      Cookie: user.jar.header(),
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  })
  assert.equal(withoutCsrf.status, 403)
  assert.equal(assistantRequests.length, 0)
})

test('assistant rejects trips not owned by the authenticated user', async (context) => {
  const { url, assistantRequests } = await startTestServer(context)
  const owner = await createAccount(url, 'assistant-owner@example.com')
  const otherUser = await createAccount(url, 'assistant-other@example.com')
  const trip = await createTrip(url, owner)

  const response = await sendAssistantChat(url, otherUser, {
    tripId: trip.tripId,
    message: 'What should we pack?',
    history: [],
  })

  assert.equal(response.status, 404)
  assert.equal(assistantRequests.length, 0)
})

test('assistant receives private trip context and bounded multi-turn history without creating trips', async (context) => {
  const { url, store, assistantRequests } = await startTestServer(context, {
    assistantRespond: async (_request, call) => `Travel answer ${call}.`,
  })
  const user = await createAccount(url, 'assistant-context@example.com')
  const trip = await createTrip(url, user)
  const tripCount = store.trips.listByUser(user.user.id).length

  const firstResponse = await sendAssistantChat(url, user, {
    tripId: trip.tripId,
    message: 'What is our trip budget?',
    history: [],
  })
  assert.equal(firstResponse.status, 200)
  assert.equal((await firstResponse.json()).message, 'Travel answer 1.')

  const secondResponse = await sendAssistantChat(url, user, {
    tripId: trip.tripId,
    message: 'Can we reduce it?',
    history: [
      { role: 'user', content: 'What is our trip budget?' },
      { role: 'assistant', content: 'Your group budget is â‚¹24,000.' },
    ],
  })
  assert.equal(secondResponse.status, 200)

  const [firstRequest, secondRequest] = assistantRequests
  const tripPrompt = firstRequest.system_instruction
  assert.match(tripPrompt, /"destination":"Mysuru"/)
  assert.match(tripPrompt, /"boardingCity":"Bengaluru"/)
  assert.match(tripPrompt, /"durationDays":1/)
  assert.match(tripPrompt, /"travellers":2/)
  assert.match(tripPrompt, /"budgetPerPersonINR":12000/)
  assert.match(tripPrompt, /"totalGroupBudgetINR":24000/)
  assert.match(tripPrompt, /"estimatedCostGroupINR":12000/)
  assert.match(tripPrompt, /"title":"Travel to Mysuru"/)
  assert.doesNotMatch(tripPrompt, /My Trips User|assistant-context@example\.com/)
  assert.equal(firstRequest.store, false)
  assert.deepEqual(
    secondRequest.input.map(({ type }) => type),
    ['user_input', 'model_output', 'user_input'],
  )
  assert.equal(
    secondRequest.input[0].content[0].text,
    'What is our trip budget?',
  )
  assert.equal(secondRequest.input[2].content[0].text, 'Can we reduce it?')
  assert.equal(store.trips.listByUser(user.user.id).length, tripCount)
})

test('assistant defaults independently to flash-lite and recovers from SDK connection timeouts with its fallback', async (context) => {
  const logs = captureAssistantLogs(context)
  const environment = {
    GEMINI_ASSISTANT_MODEL: process.env.GEMINI_ASSISTANT_MODEL,
    GEMINI_ASSISTANT_FALLBACK_MODEL: process.env.GEMINI_ASSISTANT_FALLBACK_MODEL,
    GEMINI_MODEL: process.env.GEMINI_MODEL,
  }
  process.env.GEMINI_ASSISTANT_MODEL = ''
  process.env.GEMINI_ASSISTANT_FALLBACK_MODEL = ''
  process.env.GEMINI_MODEL = 'shared-model-must-not-be-used'

  try {
    const { url, assistantRequests } = await startTestServer(context, {
      assistantModelDefaults: true,
      assistantRespond: async (_request, call) => {
        if (call < 3) {
          throw Object.assign(new Error('Connection timed out.'), {
            name: 'APIConnectionTimeoutError',
          })
        }
        return 'Try the palace museum early, then choose a nearby local restaurant.'
      },
    })
    const user = await createAccount(url, 'assistant-timeout-recovery@example.com')
    const trip = await createTrip(url, user)

    const response = await sendAssistantChat(url, user, {
      tripId: trip.tripId,
      message: 'How can we improve our itinerary?',
      history: [],
    })

    assert.equal(response.status, 200)
    assert.match((await response.json()).message, /palace museum/i)
    assert.deepEqual(
      assistantRequests.map(({ model }) => model),
      [
        'gemini-3.5-flash-lite',
        'gemini-3.5-flash-lite',
        'gemini-helium',
      ],
    )
    assert.ok(assistantRequests.every(
      ({ requestOptions }) => requestOptions.timeout_ms === 10_000,
    ))
    assert.equal(assistantRequests[0].generation_config.max_output_tokens, 350)
    assert.match(assistantRequests[0].system_instruction, /"title":"Travel to Mysuru"/)
    assert.doesNotMatch(assistantRequests[0].system_instruction, /Have breakfast\./)

    const retryLogs = logs.warn
      .filter(([message]) => message === 'Travel assistant Gemini retry scheduled.')
      .map(([, details]) => details)
    assert.equal(retryLogs.length, 2)
    assert.ok(retryLogs.every(({ reason }) => reason === 'timeout'))

    const successLog = logs.info.find(
      ([message]) => message === 'Travel assistant Gemini request completed.',
    )?.[1]
    assert.equal(successLog.model, 'gemini-helium')
    assert.equal(successLog.attempts, 3)
    assert.equal(successLog.retry_attempts, 2)
    assert.equal(successLog.fallback_used, true)
    assert.equal(successLog.response_received, true)
    assert.equal(successLog.outcome, 'success')
    assert.equal(successLog.timeout_ms, 10_000)
    assert.equal(successLog.deadline_ms, 35_000)
    assert.ok(Number.isFinite(successLog.response_duration_ms))
  } finally {
    for (const [key, value] of Object.entries(environment)) {
      if (value === undefined) delete process.env[key]
      else process.env[key] = value
    }
  }
})

test('assistant validates message size, history size, and rejects client-supplied trip context', async (context) => {
  const { url, assistantRequests } = await startTestServer(context)
  const user = await createAccount(url, 'assistant-validation@example.com')
  const trip = await createTrip(url, user)
  const base = { tripId: trip.tripId, message: 'Help with our itinerary.', history: [] }
  const tooManyHistoryMessages = Array.from({ length: 11 }, () => ({
    role: 'user',
    content: 'A previous question.',
  }))
  const tooMuchHistoryText = Array.from({ length: 6 }, () => ({
    role: 'user',
    content: 'x'.repeat(1_500),
  }))

  const responses = await Promise.all([
    sendAssistantChat(url, user, { ...base, message: 'x'.repeat(2_001) }),
    sendAssistantChat(url, user, { ...base, history: tooManyHistoryMessages }),
    sendAssistantChat(url, user, { ...base, history: tooMuchHistoryText }),
    sendAssistantChat(url, user, { ...base, itinerary: makeItinerary('Injected context') }),
  ])

  assert.ok(responses.every((response) => response.status === 400))
  assert.equal(assistantRequests.length, 0)
})

test('assistant Gemini retries temporary errors at most three times then returns a friendly error', async (context) => {
  const { url, assistantRequests } = await startTestServer(context, {
    assistantRespond: async () => {
      throw Object.assign(new Error('Temporary provider overload.'), { status: 503 })
    },
  })
  const user = await createAccount(url, 'assistant-retry@example.com')
  const trip = await createTrip(url, user)

  const response = await sendAssistantChat(url, user, {
    tripId: trip.tripId,
    message: 'Suggest a food stop.',
    history: [],
  })
  const data = await response.json()

  assert.equal(response.status, 503)
  assert.match(data.error, /temporarily unavailable/i)
  assert.equal(assistantRequests.length, 3)
  assert.deepEqual(
    assistantRequests.map(({ model }) => model),
    ['test-assistant-model', 'test-assistant-model', 'test-assistant-fallback-model'],
  )
})

test('assistant exhausts bounded retries for SDK connection timeouts with accurate diagnostics', async (context) => {
  const logs = captureAssistantLogs(context)
  const { url, assistantRequests } = await startTestServer(context, {
    assistantRespond: async () => {
      throw Object.assign(new Error('Connection timed out.'), {
        name: 'APIConnectionTimeoutError',
      })
    },
  })
  const user = await createAccount(url, 'assistant-timeout-exhausted@example.com')
  const trip = await createTrip(url, user)

  const response = await sendAssistantChat(url, user, {
    tripId: trip.tripId,
    message: 'Suggest a relaxed activity.',
    history: [],
  })
  const data = await response.json()

  assert.equal(response.status, 504)
  assert.match(data.error, /taking longer than expected/i)
  assert.equal(assistantRequests.length, 3)
  assert.deepEqual(
    assistantRequests.map(({ model }) => model),
    [
      'test-assistant-model',
      'test-assistant-model',
      'test-assistant-fallback-model',
    ],
  )

  const failureLog = logs.error.find(
    ([message]) => message === 'Travel assistant Gemini request failed.',
  )?.[1]
  assert.equal(failureLog.model, 'test-assistant-fallback-model')
  assert.equal(failureLog.attempts, 3)
  assert.equal(failureLog.retry_attempts, 2)
  assert.equal(failureLog.status, undefined)
  assert.equal(failureLog.retry_classification_status, 408)
  assert.equal(failureLog.reason, 'timeout')
  assert.equal(failureLog.name, 'APIConnectionTimeoutError')
  assert.equal(failureLog.fallback_used, true)
  assert.equal(failureLog.response_received, false)
  assert.equal(failureLog.outcome, 'failure')
  assert.equal(failureLog.timeout_ms, 10_000)
  assert.equal(failureLog.deadline_ms, 35_000)
  assert.ok(Number.isFinite(failureLog.response_duration_ms))
})

test('assistant rate limits requests per authenticated user', async (context) => {
  const { url, assistantRequests } = await startTestServer(context, {
    assistantRateLimit: { maxRequests: 2, windowMs: 60_000 },
  })
  const user = await createAccount(url, 'assistant-rate@example.com')
  const trip = await createTrip(url, user)
  const payload = {
    tripId: trip.tripId,
    message: 'Suggest a relaxed activity.',
    history: [],
  }

  assert.equal((await sendAssistantChat(url, user, payload)).status, 200)
  assert.equal((await sendAssistantChat(url, user, payload)).status, 200)
  const limited = await sendAssistantChat(url, user, payload)
  assert.equal(limited.status, 429)
  assert.ok(limited.headers.get('retry-after'))
  assert.equal(assistantRequests.length, 2)
})
