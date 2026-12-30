import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import test from 'node:test'
import { createApp } from './app.js'
import { createSqliteStore } from './db/sqlite.js'
import { createSlidingWindowRateLimiter } from './rateLimit.js'
import { buildGroupDashboard } from '../shared/groupFinance.js'
import { isSafeCategoryName, TRIP_LIMITS } from '../shared/tripLimits.js'

const ORIGIN = 'https://trippartner.example.com'
const JWT_SECRET = 'security-remediation-test-secret-32-bytes'

const createClient = (baseUrl, origin = ORIGIN) => {
  const cookies = new Map()
  let csrfToken = ''

  const capture = (response) => {
    for (const header of response.headers.getSetCookie?.() || []) {
      const [pair] = header.split(';', 1)
      const sep = pair.indexOf('=')
      if (sep < 0) continue
      const name = pair.slice(0, sep).trim()
      const value = pair.slice(sep + 1).trim()
      if (value) cookies.set(name, value)
      else cookies.delete(name)
    }
  }

  return {
    cookies,
    get csrfToken() { return csrfToken },
    set csrfToken(v) { csrfToken = v },
    async request(method, path, { body, headers = {}, includeCsrf = true, includeOrigin = true } = {}) {
      const reqHeaders = { ...headers }
      if (includeOrigin) reqHeaders.Origin = origin
      if (cookies.size) {
        reqHeaders.Cookie = [...cookies.entries()].map(([k, v]) => `${k}=${v}`).join('; ')
      }
      if (includeCsrf && csrfToken && method !== 'GET') reqHeaders['X-CSRF-Token'] = csrfToken
      if (body !== undefined) reqHeaders['Content-Type'] = 'application/json'
      const response = await fetch(`${baseUrl}${path}`, {
        method,
        headers: reqHeaders,
        body: body !== undefined ? JSON.stringify(body) : undefined,
      })
      capture(response)
      const contentType = response.headers.get('content-type') || ''
      const data = contentType.includes('application/json') ? await response.json() : await response.text()
      if (data?.csrfToken) csrfToken = data.csrfToken
      return { status: response.status, headers: response.headers, data }
    },
  }
}

const startApp = async (t, options = {}) => {
  const store = createSqliteStore({ databasePath: ':memory:' })
  const app = createApp({
    store,
    jwtSecret: JWT_SECRET,
    frontendOrigin: ORIGIN,
    nodeEnvironment: options.nodeEnvironment ?? 'production',
    cookieSameSite: 'lax',
    geminiApiKey: 'test-gemini-key',
    geminiClient: options.geminiClient ?? {
      interactions: {
        create: async () => {
          throw new Error('Unexpected Gemini call')
        },
      },
    },
    itineraryRateLimit: options.itineraryRateLimit,
    discoveryRateLimit: options.discoveryRateLimit,
    authRateLimit: options.authRateLimit,
  })
  const server = app.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(async () => {
    await new Promise((resolve, reject) => server.close((err) => err ? reject(err) : resolve()))
    store.close()
  })
  return { store, baseUrl: `http://127.0.0.1:${server.address().port}` }
}

test('SEC-01: unauthenticated discovery modes require Origin/CSRF and never invoke Gemini', async (t) => {
  let geminiCalls = 0
  const { baseUrl } = await startApp(t, {
    geminiClient: {
      interactions: {
        create: async () => {
          geminiCalls += 1
          return { output_text: '{}' }
        },
      },
    },
  })
  const anon = createClient(baseUrl)

  // Missing Origin / CSRF rejected with 403
  for (const mode of ['recommendations', 'circuit-recommendations', 'budget-assessment']) {
    const blocked = await anon.request('POST', '/api/itinerary', {
      includeOrigin: false,
      includeCsrf: false,
      body: { mode },
    })
    assert.equal(blocked.status, 403)
  }

  // With valid Origin + CSRF, anonymous callers receive deterministic / offline responses with 0 Gemini calls
  await anon.request('GET', '/api/auth/csrf')

  const recs = await anon.request('POST', '/api/itinerary', {
    body: {
      mode: 'recommendations',
      departureLocation: 'Chennai',
      selectedState: 'Tamil Nadu',
      travellers: 4,
      days: 3,
      budget: 8000,
      budgetType: 'person',
    },
  })
  assert.equal(recs.status, 200)
  assert.equal(recs.data.recommendationSource, 'curated_catalogue')
  assert.equal(recs.data.isOfflineEstimate, true)

  const circuits = await anon.request('POST', '/api/itinerary', {
    body: {
      mode: 'circuit-recommendations',
      approach: 'ai_suggested',
      departureLocation: 'Chennai',
      selectedState: 'Karnataka',
      travellers: 4,
      days: 3,
      budget: 8000,
      budgetType: 'person',
    },
  })
  assert.equal(circuits.status, 200)
  assert.equal(circuits.data.recommendationSource, 'deterministic_catalogue')
  assert.equal(circuits.data.isOfflineEstimate, true)

  const budget = await anon.request('POST', '/api/itinerary', {
    body: {
      mode: 'budget-assessment',
      departureLocation: 'Chennai',
      departureState: 'Tamil Nadu',
      travellers: 4,
      days: 3,
      budget: 8000,
      budgetType: 'person',
    },
  })
  assert.equal(budget.status, 200)
  assert.equal(budget.data.assessmentSource, 'offline_estimate')
  assert.equal(budget.data.isOfflineEstimate, true)
  assert.equal(geminiCalls, 0)
})

test('SEC-02: rate limiter prunes expired entries and enforces maxEntries cap', () => {
  const limiter = createSlidingWindowRateLimiter({ maxRequests: 2, windowMs: 1_000, maxEntries: 5 })
  for (let i = 0; i < 20; i += 1) {
    assert.equal(limiter(`ip:${i}`, 1_000), 0)
  }
  assert.equal(limiter('ip:19', 1_100), 0)
  assert.ok(limiter('ip:19', 1_200) >= 1)
  // After window expires, pruned and allowed again
  assert.equal(limiter('ip:19', 3_000), 0)
})

test('SEC-03 & SEC-09: rejects excessive trip inputs and unsafe expense categories', async (t) => {
  const { store, baseUrl } = await startApp(t)
  const client = createClient(baseUrl)
  await client.request('GET', '/api/auth/csrf')
  const reg = await client.request('POST', '/api/auth/register', {
    body: { name: 'Bounds User', email: 'bounds@example.invalid', password: 'StrongPassword#2026' },
  })
  assert.equal(reg.status, 201)

  const tripId = randomUUID()
  store.trips.create({
    id: tripId,
    userId: reg.data.user.id,
    departureLocation: 'Chennai',
    destination: 'Ooty',
    travellers: 2,
    days: 2,
    budget: 10000,
    budgetType: 'person',
    itinerary: { title: 'Ooty', days: [] },
    model: 'test',
    createdAt: new Date().toISOString(),
  })

  // Exceeding bounds rejected on PATCH /api/trips/:id
  const badTravellers = await client.request('PATCH', `/api/trips/${tripId}`, {
    body: { travellers: TRIP_LIMITS.MAX_TRAVELLERS + 1 },
  })
  assert.equal(badTravellers.status, 400)
  const badDays = await client.request('PATCH', `/api/trips/${tripId}`, {
    body: { days: TRIP_LIMITS.MAX_DAYS + 1 },
  })
  assert.equal(badDays.status, 400)
  const badBudget = await client.request('PATCH', `/api/trips/${tripId}`, {
    body: { budget: TRIP_LIMITS.MAX_BUDGET_INR + 1 },
  })
  assert.equal(badBudget.status, 400)

  // Unsafe category keys rejected on backend and helper
  assert.equal(isSafeCategoryName('__proto__'), false)
  assert.equal(isSafeCategoryName('constructor'), false)
  assert.equal(isSafeCategoryName('Parking'), true)

  await client.request('GET', `/api/trips/${tripId}/group`)
  const badCat = await client.request('POST', `/api/trips/${tripId}/group/expenses`, {
    headers: { 'Idempotency-Key': randomUUID() },
    body: { title: 'Test', category: '__proto__', amountINR: 100, splitType: 'equal' },
  })
  assert.equal(badCat.status, 400)

  // Dashboard safely isolates '__proto__' key without mutating Object.prototype or entry prototype
  const dash = buildGroupDashboard({
    travellers: [{ id: 't1', name: 'A', isActive: true }],
    expenses: [{ category: '__proto__', amountPaise: 1000, shares: [{ travellerId: 't1', sharePaise: 1000 }] }],
    payments: [],
  })
  assert.equal(Object.getPrototypeOf(dash.travellerSummaries[0].byCategory), Object.prototype)
  assert.equal(({}).owedPaise, undefined)
  assert.equal(dash.travellerSummaries[0].byCategory.owedPaise, undefined)
})

test('SEC-04 & SEC-08: production headers are present and /api/health hides DB dialect', async (t) => {
  const { baseUrl } = await startApp(t, { nodeEnvironment: 'production' })
  const res = await fetch(`${baseUrl}/api/health`)
  assert.equal(res.status, 200)
  assert.deepEqual(await res.json(), { status: 'ok' })
  assert.equal(res.headers.get('x-content-type-options'), 'nosniff')
  assert.equal(res.headers.get('x-frame-options'), 'DENY')
  assert.equal(res.headers.get('referrer-policy'), 'strict-origin-when-cross-origin')
  assert.equal(res.headers.get('permissions-policy'), 'camera=(), microphone=(), geolocation=()')
  assert.equal(res.headers.get('cross-origin-opener-policy'), 'same-origin-allow-popups')
  assert.match(res.headers.get('strict-transport-security') || '', /max-age=31536000/)
  const csp = res.headers.get('content-security-policy') || ''
  assert.match(csp, /script-src 'self'/)
  assert.match(csp, /upload\.wikimedia\.org/)
  assert.match(csp, /object-src 'none'/)
  assert.match(csp, /frame-ancestors 'none'/)
})

test('SEC-05, SEC-06 & SEC-07: blocks unverified email changes, detects refresh reuse, supports password change & logout-all, and softens duplicate register error', async (t) => {
  const { baseUrl } = await startApp(t)
  const client = createClient(baseUrl)
  await client.request('GET', '/api/auth/csrf')
  const reg = await client.request('POST', '/api/auth/register', {
    body: { name: 'Owner', email: 'owner@example.invalid', password: 'StrongPassword#2026' },
  })
  assert.equal(reg.status, 201)

  // SEC-07: duplicate email response avoids explicit field-level registration leak
  const dup = await client.request('POST', '/api/auth/register', {
    body: { name: 'Other', email: 'owner@example.invalid', password: 'StrongPassword#2026' },
  })
  assert.equal(dup.status, 409)
  assert.equal(dup.data.details, undefined)

  // SEC-05: changing email via PATCH /api/auth/me is disabled
  const emailChange = await client.request('PATCH', '/api/auth/me', {
    body: { name: 'Owner', email: 'attacker@example.invalid' },
  })
  assert.equal(emailChange.status, 403)

  // SEC-05: change password requires current password
  const badPwd = await client.request('POST', '/api/auth/change-password', {
    body: { currentPassword: 'WrongPassword#2026', newPassword: 'NewStrongPassword#2027' },
  })
  assert.equal(badPwd.status, 401)
  const goodPwd = await client.request('POST', '/api/auth/change-password', {
    body: { currentPassword: 'StrongPassword#2026', newPassword: 'NewStrongPassword#2027' },
  })
  assert.equal(goodPwd.status, 200)

  // SEC-06: rotating refresh token and replaying the old token revokes the active session
  const oldRefresh = client.cookies.get('trip_refresh')
  const rotated = await client.request('POST', '/api/auth/refresh')
  assert.equal(rotated.status, 200)
  const newRefresh = client.cookies.get('trip_refresh')
  assert.notEqual(oldRefresh, newRefresh)

  const attacker = createClient(baseUrl)
  await attacker.request('GET', '/api/auth/csrf')
  attacker.cookies.set('trip_refresh', oldRefresh)
  const replay = await attacker.request('POST', '/api/auth/refresh')
  assert.equal(replay.status, 401)

  // Victim's active session was revoked because reuse was detected
  assert.equal((await client.request('GET', '/api/auth/me')).status, 401)

  // Logout-all revokes multiple sessions
  const login1 = createClient(baseUrl)
  await login1.request('GET', '/api/auth/csrf')
  assert.equal((await login1.request('POST', '/api/auth/login', {
    body: { email: 'owner@example.invalid', password: 'NewStrongPassword#2027' },
  })).status, 200)

  const login2 = createClient(baseUrl)
  await login2.request('GET', '/api/auth/csrf')
  assert.equal((await login2.request('POST', '/api/auth/login', {
    body: { email: 'owner@example.invalid', password: 'NewStrongPassword#2027' },
  })).status, 200)

  assert.equal((await login1.request('POST', '/api/auth/logout-all')).status, 200)
  assert.equal((await login2.request('GET', '/api/auth/me')).status, 401)
})
