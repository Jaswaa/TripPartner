import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import test from 'node:test'
import { createApp } from './app.js'
import { createSqliteStore } from './db/sqlite.js'
import { getItineraryChunkValidationErrors } from './itineraryValidation.js'

const ORIGIN = 'http://localhost:5173'
const JWT_SECRET = 'chunked-itinerary-test-secret-at-least-32-bytes'

const buildDay = (dayNumber, totalDays) => {
  const dayType = totalDays === 1
    ? 'arrival_and_departure'
    : dayNumber === 1
      ? 'arrival'
      : dayNumber === totalDays
        ? 'departure'
        : 'sightseeing'
  const schedule = [
    { startTime: '07:00', endTime: '08:00', endDayOffset: 0, title: 'Breakfast', description: 'Morning meal.', location: 'New Delhi', estimatedCostGroupINR: 500 },
    { startTime: '08:00', endTime: '11:00', endDayOffset: 0, title: dayNumber === 1 ? 'Outbound travel from Chennai' : dayNumber === totalDays ? 'Pack and return transfer' : `Explore Zone ${dayNumber}`, description: 'Planned transit or sightseeing.', location: 'New Delhi', estimatedCostGroupINR: 1500 },
    { startTime: '11:00', endTime: '12:30', endDayOffset: 0, title: 'Local sightseeing', description: 'Visit key landmark.', location: `Landmark ${dayNumber}`, estimatedCostGroupINR: 500 },
    { startTime: '12:30', endTime: '13:30', endDayOffset: 0, title: 'Lunch', description: 'Budget local eatery.', location: 'Central Delhi', estimatedCostGroupINR: 700 },
    { startTime: '13:30', endTime: '17:00', endDayOffset: 0, title: 'Afternoon visit', description: 'Museums and walk.', location: `Area ${dayNumber}`, estimatedCostGroupINR: 400 },
    { startTime: '18:00', endTime: '19:30', endDayOffset: 0, title: 'Dinner', description: 'Evening meal.', location: 'New Delhi', estimatedCostGroupINR: 600 },
  ]
  if (dayType !== 'departure') {
    schedule.push({ startTime: '22:00', endTime: '07:00', endDayOffset: 1, title: 'Sleep / overnight stay', description: 'Rest at budget lodge.', location: 'Budget Hotel Delhi', estimatedCostGroupINR: 1800 })
  }
  const estimatedCostGroupINR = schedule.reduce((sum, item) => sum + item.estimatedCostGroupINR, 0)
  return {
    day: dayNumber,
    dayType,
    title: `Day ${dayNumber} plan`,
    estimatedCostGroupINR,
    schedule,
    attractions: [`Landmark ${dayNumber}`],
    localFoodSuggestions: [`Local dish ${dayNumber}`],
    travelTips: [`Tip ${dayNumber}`],
  }
}

test('getItineraryChunkValidationErrors validates day ranges, dayType, and root meta cleanly', () => {
  const firstChunk = {
    title: 'Delhi Explorer',
    overview: '15 days across Delhi & NCR.',
    costEstimateNote: 'Estimated group costs.',
    days: [1, 2, 3, 4, 5].map((d) => buildDay(d, 15)),
  }
  assert.deepEqual(getItineraryChunkValidationErrors(firstChunk, { startDay: 1, endDay: 5, totalDays: 15 }), [])

  const middleChunk = { days: [6, 7, 8, 9, 10].map((d) => buildDay(d, 15)) }
  assert.deepEqual(getItineraryChunkValidationErrors(middleChunk, { startDay: 6, endDay: 10, totalDays: 15 }), [])

  const wrongDay = { days: [1, 2, 3, 4, 5].map((d) => buildDay(d, 15)) }
  assert.ok(getItineraryChunkValidationErrors(wrongDay, { startDay: 6, endDay: 10, totalDays: 15 }).length > 0)
})

test('15-day itinerary runs 3 sequential 5-day chunks, retries only the failed chunk, normalizes departure city, and rejects >30 days', async (t) => {
  const store = createSqliteStore({ databasePath: ':memory:' })
  const prompts = []
  let chunk2Calls = 0
  const geminiClient = {
    interactions: {
      create: async (request, requestOptions) => {
        prompts.push({ input: request.input, timeout: requestOptions?.timeout_ms })
        if (request.input.includes('Days 1 to 5')) {
          return {
            status: 'completed',
            output_text: JSON.stringify({
              title: '15-Day New Delhi Circuit',
              overview: 'Budget journey from Chennai to New Delhi.',
              costEstimateNote: 'Estimated costs; sleeper train recommended.',
              days: [1, 2, 3, 4, 5].map((d) => buildDay(d, 15)),
            }),
          }
        }
        if (request.input.includes('Days 6 to 10')) {
          chunk2Calls += 1
          if (chunk2Calls === 1) {
            throw Object.assign(new Error('503 temporary spike'), { status: 503 })
          }
          return {
            status: 'completed',
            output_text: JSON.stringify({
              days: [6, 7, 8, 9, 10].map((d) => buildDay(d, 15)),
            }),
          }
        }
        return {
          status: 'completed',
          output_text: JSON.stringify({
            days: [11, 12, 13, 14, 15].map((d) => buildDay(d, 15)),
          }),
        }
      },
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
  })
  const server = app.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const baseUrl = `http://127.0.0.1:${server.address().port}`
  t.after(async () => {
    await new Promise((resolve, reject) => server.close((e) => e ? reject(e) : resolve()))
    store.close()
  })

  const cookies = new Map()
  let csrfToken = ''
  const req = async (method, path, body, extraHeaders = {}) => {
    const headers = { Origin: ORIGIN, ...extraHeaders }
    if (cookies.size) headers.Cookie = [...cookies.entries()].map(([k, v]) => `${k}=${v}`).join('; ')
    if (csrfToken && method !== 'GET') headers['X-CSRF-Token'] = csrfToken
    if (body !== undefined) headers['Content-Type'] = 'application/json'
    const res = await fetch(`${baseUrl}${path}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    })
    for (const raw of res.headers.getSetCookie?.() || []) {
      const [pair] = raw.split(';', 1)
      const eq = pair.indexOf('=')
      if (eq > 0) cookies.set(pair.slice(0, eq).trim(), pair.slice(eq + 1).trim())
    }
    const data = await res.json()
    if (data?.csrfToken) csrfToken = data.csrfToken
    return { status: res.status, data }
  }

  await req('GET', '/api/auth/csrf')
  const reg = await req('POST', '/api/auth/register', {
    name: 'Chunk QA',
    email: 'chunk@example.invalid',
    password: 'StrongPassword!123',
  })
  assert.equal(reg.status, 201)

  // Reject >30 days cleanly before hitting Gemini
  const tooLong = await req('POST', '/api/itinerary', {
    mode: 'itinerary',
    departureLocation: 'chennai',
    destination: 'New Delhi',
    travellers: 5,
    days: 31,
    budget: 15000,
    budgetType: 'person',
  }, { 'Idempotency-Key': randomUUID() })
  assert.equal(tooLong.status, 400)
  assert.match(tooLong.data.details.days, /1 to 30 days/)
  assert.equal(prompts.length, 0)

  // Generate 15-day trip with lowercase departure city
  const gen = await req('POST', '/api/itinerary', {
    mode: 'itinerary',
    departureLocation: 'chennai',
    destination: 'New Delhi',
    travellers: 5,
    days: 15,
    budget: 15000,
    budgetType: 'person',
  }, { 'Idempotency-Key': randomUUID() })
  assert.equal(gen.status, 200, JSON.stringify(gen.data))
  assert.equal(gen.data.itinerary.days.length, 15)
  assert.equal(gen.data.itinerary.days[0].dayType, 'arrival')
  assert.equal(gen.data.itinerary.days[14].dayType, 'departure')

  // Verify only chunk 2 retried (1 + 2 + 1 = 4 total calls, chunk 1 never re-run)
  assert.equal(prompts.length, 4)
  assert.ok(prompts[0].timeout >= 35_000)
  // Verify continuity context passed visited attractions from Chunk 1 to Chunk 2
  assert.match(prompts[1].input, /Landmark 1/)
  // Verify departure city was normalized to "Chennai" in saved trip
  const saved = await req('GET', `/api/trips/${gen.data.tripId}`)
  assert.equal(saved.status, 200)
  assert.equal(saved.data.trip.departureLocation, 'Chennai')
})
