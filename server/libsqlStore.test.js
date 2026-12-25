import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import test from 'node:test'
import { createApp, defaultDistDir } from './app.js'
import { createStore } from './db/index.js'
import { createLibsqlStore } from './db/libsql.js'

const ORIGIN = 'https://trippartner.example.com'
const JWT_SECRET = 'libsql-test-secret-with-at-least-thirty-two-bytes'

const sampleItinerary = {
  title: 'Mysuru Heritage Weekend',
  overview: 'A relaxed heritage escape.',
  estimatedCostPerPersonINR: 5000,
  estimatedCostGroupINR: 15000,
  costEstimateNote: 'Estimated costs.',
  days: [
    {
      day: 1,
      dayType: 'arrival_and_departure',
      title: 'Palace & Market',
      estimatedCostGroupINR: 15000,
      attractions: ['Mysuru Palace'],
      localFoodSuggestions: ['Mysore Pak'],
      travelTips: ['Start early.'],
      schedule: [
        { startTime: '08:00', endTime: '11:00', endDayOffset: 0, title: 'Drive to Mysuru', description: 'Morning drive.', location: 'En route', estimatedCostGroupINR: 5000 },
        { startTime: '11:00', endTime: '12:00', endDayOffset: 0, title: 'Breakfast', description: 'Local tiffin.', location: 'Mysuru', estimatedCostGroupINR: 1500 },
        { startTime: '12:00', endTime: '15:00', endDayOffset: 0, title: 'Mysuru Palace', description: 'Palace visit.', location: 'Mysuru Palace', estimatedCostGroupINR: 1500 },
        { startTime: '15:00', endTime: '16:00', endDayOffset: 0, title: 'Lunch', description: 'Traditional meals.', location: 'City centre', estimatedCostGroupINR: 1500 },
        { startTime: '16:00', endTime: '18:00', endDayOffset: 0, title: 'Devaraja Market', description: 'Market walk.', location: 'Devaraja Market', estimatedCostGroupINR: 500 },
        { startTime: '18:00', endTime: '21:00', endDayOffset: 0, title: 'Return drive', description: 'Evening return.', location: 'En route', estimatedCostGroupINR: 5000 },
      ],
    },
  ],
}

class TestClient {
  constructor(baseUrl, origin = ORIGIN) {
    this.baseUrl = baseUrl
    this.origin = origin
    this.cookies = new Map()
    this.csrfToken = ''
  }

  capture(response) {
    for (const raw of response.headers.getSetCookie?.() || []) {
      const [pair] = raw.split(';', 1)
      const eq = pair.indexOf('=')
      if (eq > 0) this.cookies.set(pair.slice(0, eq).trim(), pair.slice(eq + 1).trim())
    }
  }

  async req(method, path, { body, headers = {} } = {}) {
    const reqHeaders = { Origin: this.origin, ...headers }
    if (this.cookies.size) {
      reqHeaders.Cookie = [...this.cookies.entries()].map(([k, v]) => `${k}=${v}`).join('; ')
    }
    if (this.csrfToken && method !== 'GET') reqHeaders['X-CSRF-Token'] = this.csrfToken
    if (body !== undefined) reqHeaders['Content-Type'] = 'application/json'
    const response = await fetch(`${this.baseUrl}${path}`, {
      method,
      headers: reqHeaders,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    })
    this.capture(response)
    const contentType = response.headers.get('content-type') || ''
    const data = contentType.includes('application/json') ? await response.json() : await response.text()
    if (data?.csrfToken) this.csrfToken = data.csrfToken
    return { status: response.status, contentType, data }
  }
}

test('production fails safely when TURSO_DATABASE_URL is missing and rejects remote URL without token', async () => {
  await assert.rejects(
    () => createStore({ nodeEnvironment: 'production', tursoDatabaseUrl: '', allowLocalSqlite: false }),
    /TURSO_DATABASE_URL/,
  )
  await assert.rejects(
    () => createLibsqlStore({ url: 'libsql://example-db.turso.io', authToken: '' }),
    /TURSO_AUTH_TOKEN/,
  )
})

test('libSQL adapter runs migrations idempotently and supports auth, trips, idempotency, Expense Tracker, and SPA fallback', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'trippartner-libsql-'))
  const dbPath = join(dir, 'test.db')
  const dbUrl = pathToFileURL(dbPath).href
  writeFileSync(join(dir, 'index.html'), '<!doctype html><html><body>TRIPPARTNER_SPA_OK</body></html>')

  // Run store twice to verify migrations are idempotent
  const storeFirst = await createStore({ tursoDatabaseUrl: dbUrl, nodeEnvironment: 'production' })
  await storeFirst.close()
  const store = await createStore({ tursoDatabaseUrl: dbUrl, nodeEnvironment: 'production' })
  assert.equal(store.dialect, 'libsql')

  const geminiClient = {
    interactions: {
      create: async () => ({ output_text: JSON.stringify(sampleItinerary) }),
    },
  }
  const app = createApp({
    store,
    jwtSecret: JWT_SECRET,
    frontendOrigin: ORIGIN,
    nodeEnvironment: 'test',
    cookieSameSite: 'lax',
    geminiClient,
    geminiApiKey: 'test-key',
    staticDistDir: dir,
    serveStatic: true,
  })
  const server = app.listen(0)
  await once(server, 'listening')
  const baseUrl = `http://127.0.0.1:${server.address().port}`

  t.after(async () => {
    await new Promise((resolve, reject) => server.close((err) => err ? reject(err) : resolve()))
    await store.close()
    try {
      rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 })
    } catch {
      // Windows may briefly retain a handle to the temp libSQL file after close.
    }
  })

  // Health & unified SPA hosting
  const health = await fetch(`${baseUrl}/api/health`)
  assert.equal(health.status, 200)
  assert.deepEqual(await health.json(), { status: 'ok', database: 'libsql' })

  const spaRoute = await fetch(`${baseUrl}/my-trips/${randomUUID()}`)
  assert.equal(spaRoute.status, 200)
  assert.match(await spaRoute.text(), /TRIPPARTNER_SPA_OK/)

  const missingApi = await fetch(`${baseUrl}/api/does-not-exist`)
  assert.equal(missingApi.status, 404)
  assert.equal((await missingApi.json()).error, 'API endpoint not found.')

  // Auth register + refresh rotation
  const client = new TestClient(baseUrl)
  await client.req('GET', '/api/auth/csrf')
  const reg = await client.req('POST', '/api/auth/register', {
    body: { name: 'Turso User', email: 'turso@example.invalid', password: 'StrongPassword!123' },
  })
  assert.equal(reg.status, 201)
  const refresh = await client.req('POST', '/api/auth/refresh')
  assert.equal(refresh.status, 200)

  // Generate trip + idempotency replay
  const genKey = randomUUID()
  const gen1 = await client.req('POST', '/api/itinerary', {
    headers: { 'Idempotency-Key': genKey },
    body: {
      mode: 'itinerary',
      departureLocation: 'Bengaluru',
      destination: 'Mysuru',
      travellers: 3,
      days: 1,
      budget: 5000,
      budgetType: 'person',
    },
  })
  assert.equal(gen1.status, 200)
  const tripId = gen1.data.tripId
  assert.ok(tripId)

  const genDup = await client.req('POST', '/api/itinerary', {
    headers: { 'Idempotency-Key': genKey },
    body: {
      mode: 'itinerary',
      departureLocation: 'Bengaluru',
      destination: 'Mysuru',
      travellers: 3,
      days: 1,
      budget: 5000,
      budgetType: 'person',
    },
  })
  assert.equal(genDup.status, 200)
  assert.equal(genDup.data.tripId, tripId)

  // Expense Tracker flow: init 3 travellers -> ₹15,000 equal expense -> ₹5,000 payment -> archive safety
  const grpInit = await client.req('GET', `/api/trips/${tripId}/group`)
  assert.equal(grpInit.status, 200)
  assert.equal(grpInit.data.travellers.length, 3)

  const exp = await client.req('POST', `/api/trips/${tripId}/group/expenses`, {
    headers: { 'Idempotency-Key': randomUUID() },
    body: { title: 'Bus & Stay', category: 'Transportation', amountINR: 15000, splitType: 'equal' },
  })
  assert.equal(exp.status, 201)
  assert.equal(exp.data.group.dashboard.equalSplitPerPersonPaise, 500_000)

  const t1 = grpInit.data.travellers[0]
  const pay = await client.req('POST', `/api/trips/${tripId}/group/payments`, {
    headers: { 'Idempotency-Key': randomUUID() },
    body: { travellerId: t1.id, amountINR: 5000, paymentMethod: 'UPI' },
  })
  assert.equal(pay.status, 201)
  assert.equal(pay.data.group.dashboard.totalCollectedPaise, 500_000)
  assert.equal(pay.data.group.dashboard.totalPendingPaise, 1_000_000)

  // Removing paid traveller archives instead of deleting history
  const rm = await client.req('DELETE', `/api/trips/${tripId}/group/travellers/${t1.id}`)
  assert.equal(rm.status, 200)
  assert.equal(rm.data.action, 'archived')

  // Regenerate preserves Expense Tracker records
  const regen = await client.req('POST', '/api/itinerary', {
    headers: { 'Idempotency-Key': randomUUID() },
    body: {
      mode: 'itinerary',
      tripId,
      departureLocation: 'Bengaluru',
      destination: 'Mysuru',
      travellers: 3,
      days: 1,
      budget: 5000,
      budgetType: 'person',
    },
  })
  assert.equal(regen.status, 200)
  assert.equal(regen.data.tripId, tripId)

  const afterRegen = await client.req('GET', `/api/trips/${tripId}/group`)
  assert.equal(afterRegen.data.expenses.length, 1)
  assert.equal(afterRegen.data.payments.length, 1)

  // Delete trip cascades cleanly (204 No Content)
  const del = await client.req('DELETE', `/api/trips/${tripId}`)
  assert.equal(del.status, 204)
  const list = await client.req('GET', '/api/trips')
  assert.equal(list.data.trips.length, 0)
})

test('defaultDistDir resolves to the repository dist directory independent of cwd', async (t) => {
  const expectedDist = resolve(fileURLToPath(new URL('..', import.meta.url)), 'dist')
  assert.equal(defaultDistDir, expectedDist)

  const indexPath = join(expectedDist, 'index.html')
  if (!existsSync(indexPath)) return

  const dir = mkdtempSync(join(tmpdir(), 'trippartner-dist-'))
  const dbUrl = pathToFileURL(join(dir, 'test.db')).href
  const store = await createStore({ tursoDatabaseUrl: dbUrl, nodeEnvironment: 'production' })
  const app = createApp({
    store,
    jwtSecret: JWT_SECRET,
    frontendOrigin: ORIGIN,
    nodeEnvironment: 'production',
    cookieSameSite: 'lax',
    geminiApiKey: 'test-key',
    serveStatic: true,
  })
  const server = app.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const baseUrl = `http://127.0.0.1:${server.address().port}`

  t.after(async () => {
    await new Promise((resolveStop, rejectStop) => server.close((err) => err ? rejectStop(err) : resolveStop()))
    await store.close()
    try {
      rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 })
    } catch {
      // Windows may briefly retain a handle to the temp libSQL file after close.
    }
  })

  const rootRes = await fetch(`${baseUrl}/`)
  assert.equal(rootRes.status, 200)
  assert.match(rootRes.headers.get('content-type') || '', /text\/html/i)
  const html = await rootRes.text()
  assert.match(html, /<div id="root">/i)

  const assetMatch = html.match(/src="(\/assets\/[^"]+\.js)"/)
  if (assetMatch) {
    const assetRes = await fetch(`${baseUrl}${assetMatch[1]}`)
    assert.equal(assetRes.status, 200)
    assert.match(assetRes.headers.get('content-type') || '', /javascript/i)
  }

  const spaRes = await fetch(`${baseUrl}/my-trips/${randomUUID()}`)
  assert.equal(spaRes.status, 200)
  assert.match(await spaRes.text(), /<div id="root">/i)

  const api404 = await fetch(`${baseUrl}/api/nonexistent`)
  assert.equal(api404.status, 404)
  assert.equal((await api404.json()).error, 'API endpoint not found.')
})
