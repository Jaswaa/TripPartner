import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import test from 'node:test'
import { createApp } from './app.js'
import { createSqliteStore } from './db/sqlite.js'
import {
  computeExpenseShares,
  formatPaiseINR,
  getPaymentStatus,
  splitEqualPaise,
} from '../shared/groupFinance.js'

const FRONTEND_ORIGIN = 'http://localhost:5173'
const JWT_SECRET = 'test-secret-with-at-least-thirty-two-bytes'

const sampleItinerary = {
  title: 'Test Chikmagalur Trip',
  overview: 'A 3-day group escape.',
  estimatedCostPerPersonINR: 7_000,
  estimatedCostGroupINR: 35_000,
  costEstimateNote: 'Estimated costs.',
  days: [
    {
      day: 1,
      dayType: 'arrival',
      title: 'Arrival',
      estimatedCostGroupINR: 15_000,
      attractions: ['Mullayanagiri'],
      localFoodSuggestions: ['Akki rotti'],
      travelTips: ['Start early.'],
      schedule: [
        { startTime: '06:00', endTime: '12:00', endDayOffset: 0, title: 'Bus travel from Chennai', description: 'Shared bus.', location: 'En route', estimatedCostGroupINR: 10_000 },
        { startTime: '12:00', endTime: '13:00', endDayOffset: 0, title: 'Lunch', description: 'Local lunch.', location: 'Town', estimatedCostGroupINR: 2_000 },
        { startTime: '13:00', endTime: '14:00', endDayOffset: 0, title: 'Rest', description: 'Short rest.', location: 'Homestay', estimatedCostGroupINR: 0 },
        { startTime: '14:00', endTime: '17:00', endDayOffset: 0, title: 'Explore coffee estate', description: 'Estate walk.', location: 'Estate', estimatedCostGroupINR: 500 },
        { startTime: '19:00', endTime: '20:00', endDayOffset: 0, title: 'Dinner', description: 'Local dinner.', location: 'Town', estimatedCostGroupINR: 1_500 },
        { startTime: '22:00', endTime: '07:00', endDayOffset: 1, title: 'Overnight homestay stay', description: 'Rest overnight.', location: 'Homestay', estimatedCostGroupINR: 1_000 },
      ],
    },
    {
      day: 2,
      dayType: 'sightseeing',
      title: 'Hills',
      estimatedCostGroupINR: 10_000,
      attractions: ['Baba Budangiri'],
      localFoodSuggestions: ['Filter coffee'],
      travelTips: ['Carry jacket.'],
      schedule: [
        { startTime: '07:00', endTime: '08:00', endDayOffset: 0, title: 'Breakfast', description: 'Morning meal.', location: 'Homestay', estimatedCostGroupINR: 1_000 },
        { startTime: '08:00', endTime: '12:00', endDayOffset: 0, title: 'Visit Baba Budangiri peak', description: 'Scenic drive.', location: 'Peak', estimatedCostGroupINR: 3_000 },
        { startTime: '12:00', endTime: '13:00', endDayOffset: 0, title: 'Lunch', description: 'Lunch break.', location: 'Town', estimatedCostGroupINR: 2_000 },
        { startTime: '14:00', endTime: '17:00', endDayOffset: 0, title: 'Jeep safari activity', description: 'Guided ride.', location: 'Hills', estimatedCostGroupINR: 2_000 },
        { startTime: '19:00', endTime: '20:00', endDayOffset: 0, title: 'Dinner', description: 'Group dinner.', location: 'Town', estimatedCostGroupINR: 1_000 },
        { startTime: '22:00', endTime: '07:00', endDayOffset: 1, title: 'Overnight homestay stay', description: 'Rest overnight.', location: 'Homestay', estimatedCostGroupINR: 1_000 },
      ],
    },
    {
      day: 3,
      dayType: 'departure',
      title: 'Return',
      estimatedCostGroupINR: 10_000,
      attractions: ['Market'],
      localFoodSuggestions: ['Local snacks'],
      travelTips: ['Keep buffer.'],
      schedule: [
        { startTime: '07:00', endTime: '08:00', endDayOffset: 0, title: 'Breakfast', description: 'Final breakfast.', location: 'Homestay', estimatedCostGroupINR: 1_000 },
        { startTime: '08:00', endTime: '09:00', endDayOffset: 0, title: 'Check out', description: 'Pack up.', location: 'Homestay', estimatedCostGroupINR: 0 },
        { startTime: '09:00', endTime: '11:00', endDayOffset: 0, title: 'Coffee market shopping', description: 'Souvenirs.', location: 'Market', estimatedCostGroupINR: 0 },
        { startTime: '11:00', endTime: '12:00', endDayOffset: 0, title: 'Lunch', description: 'Lunch.', location: 'Town', estimatedCostGroupINR: 1_000 },
        { startTime: '12:00', endTime: '20:00', endDayOffset: 0, title: 'Return bus journey to Chennai', description: 'Return ride.', location: 'En route', estimatedCostGroupINR: 8_000 },
        { startTime: '20:00', endTime: '21:00', endDayOffset: 0, title: 'Arrival in Chennai', description: 'Trip ends.', location: 'Chennai', estimatedCostGroupINR: 0 },
      ],
    },
  ],
}

class Client {
  constructor(baseUrl) {
    this.baseUrl = baseUrl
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

  async req(method, path, { body, headers = {}, includeCsrf = true } = {}) {
    const reqHeaders = { Origin: FRONTEND_ORIGIN, ...headers }
    if (this.cookies.size) {
      reqHeaders.Cookie = [...this.cookies.entries()].map(([k, v]) => `${k}=${v}`).join('; ')
    }
    if (includeCsrf && this.csrfToken && method !== 'GET') {
      reqHeaders['X-CSRF-Token'] = this.csrfToken
    }
    if (body !== undefined) reqHeaders['Content-Type'] = 'application/json'

    const response = await fetch(`${this.baseUrl}${path}`, {
      method,
      headers: reqHeaders,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    })
    this.capture(response)
    const text = await response.text()
    const json = text ? JSON.parse(text) : null
    if (json?.csrfToken) this.csrfToken = json.csrfToken
    return { status: response.status, json }
  }
}

const setup = async (context) => {
  const store = createSqliteStore({ databasePath: ':memory:' })
  const geminiClient = {
    interactions: {
      create: async () => ({
        output_text: JSON.stringify(sampleItinerary),
      }),
    },
  }
  const app = createApp({
    store,
    jwtSecret: JWT_SECRET,
    frontendOrigin: FRONTEND_ORIGIN,
    nodeEnvironment: 'test',
    cookieSameSite: 'lax',
    geminiClient,
    geminiApiKey: 'test-key',
  })
  const server = app.listen(0)
  await once(server, 'listening')
  const { port } = server.address()
  context.after(async () => {
    await new Promise((resolve, reject) => server.close((err) => err ? reject(err) : resolve()))
    store.close()
  })
  const baseUrl = `http://127.0.0.1:${port}`

  const userA = new Client(baseUrl)
  await userA.req('GET', '/api/auth/csrf')
  const regA = await userA.req('POST', '/api/auth/register', {
    body: { name: 'Organizer A', email: 'orga@example.com', password: 'StrongPassword!123' },
  })
  assert.equal(regA.status, 201)

  const tripId = randomUUID()
  store.trips.create({
    id: tripId,
    userId: regA.json.user.id,
    departureLocation: 'Chennai',
    destination: 'Chikmagalur',
    travellers: 5,
    days: 3,
    budget: 7_000,
    budgetType: 'person',
    itinerary: sampleItinerary,
    model: 'test-model',
    createdAt: new Date().toISOString(),
  })

  const userB = new Client(baseUrl)
  await userB.req('GET', '/api/auth/csrf')
  await userB.req('POST', '/api/auth/register', {
    body: { name: 'Other User B', email: 'orgb@example.com', password: 'StrongPassword!123' },
  })

  return { store, baseUrl, userA, userB, tripId }
}

test('integer paise equal split handles exact and remainder-distributing rounding', () => {
  assert.deepEqual(splitEqualPaise(3_500_000, 5), [700_000, 700_000, 700_000, 700_000, 700_000])
  assert.deepEqual(splitEqualPaise(10_000, 3), [3_334, 3_333, 3_333])
  assert.equal(splitEqualPaise(10_000, 3).reduce((a, b) => a + b, 0), 10_000)
  assert.equal(formatPaiseINR(3_500_000), '₹35,000')
  assert.equal(formatPaiseINR(3_334), '₹33.34')

  const badCustom = computeExpenseShares({
    amountPaise: 100_000,
    splitType: 'custom',
    validTravellerIds: ['t1', 't2'],
    customShares: [
      { travellerId: 't1', amountINR: 400 },
      { travellerId: 't2', amountINR: 500 },
    ],
  })
  assert.match(badCustom.error, /must equal the total expense/i)

  assert.equal(getPaymentStatus(700_000, 0), 'pending')
  assert.equal(getPaymentStatus(700_000, 300_000), 'partial')
  assert.equal(getPaymentStatus(700_000, 700_000), 'paid')
  assert.equal(getPaymentStatus(700_000, 800_000), 'overpaid')
})

test('5-traveller trip with ₹35,000 expense splits equally at ₹7,000 and tracks full/partial/pending/overpaid payments', async (context) => {
  const { userA, tripId } = await setup(context)

  // Auto-initializes 5 travellers from trip.travellers
  const initRes = await userA.req('GET', `/api/trips/${tripId}/group`)
  assert.equal(initRes.status, 200)
  assert.equal(initRes.json.travellers.length, 5)

  const [t1, t2, t3, t4, t5] = initRes.json.travellers
  // Edit name + pickup details on Traveller 1
  const editT1 = await userA.req('PATCH', `/api/trips/${tripId}/group/travellers/${t1.id}`, {
    body: { name: 'Arun', pickupLocation: 'Koyambedu', pickupTime: '06:00 AM' },
  })
  assert.equal(editT1.status, 200)
  assert.equal(editT1.json.traveller.name, 'Arun')
  assert.equal(editT1.json.traveller.pickupLocation, 'Koyambedu')

  // Add ₹35,000 equal expense
  const expKey = randomUUID()
  const expRes = await userA.req('POST', `/api/trips/${tripId}/group/expenses`, {
    headers: { 'Idempotency-Key': expKey },
    body: {
      title: 'Tempo Traveller & Stay Package',
      category: 'Transportation',
      description: 'Complete 3-day group package',
      amountINR: 35_000,
      splitType: 'equal',
    },
  })
  assert.equal(expRes.status, 201)
  assert.equal(expRes.json.group.dashboard.totalExpensePaise, 3_500_000)
  assert.equal(expRes.json.group.dashboard.equalSplitPerPersonPaise, 700_000)

  // Duplicate expense replay prevented
  const dupExp = await userA.req('POST', `/api/trips/${tripId}/group/expenses`, {
    headers: { 'Idempotency-Key': expKey },
    body: {
      title: 'Tempo Traveller & Stay Package',
      category: 'Transportation',
      amountINR: 35_000,
      splitType: 'equal',
    },
  })
  assert.equal(dupExp.status, 200)
  assert.equal(dupExp.json.duplicate, true)
  assert.equal(dupExp.json.group.expenses.length, 1)

  // T1 pays full ₹7,000 (with idempotency replay check)
  const payKey = randomUUID()
  const pay1 = await userA.req('POST', `/api/trips/${tripId}/group/payments`, {
    headers: { 'Idempotency-Key': payKey },
    body: { travellerId: t1.id, category: 'Transportation', amountINR: 7_000, paymentDate: '2026-12-24', paymentMethod: 'UPI', notes: 'Full share' },
  })
  assert.equal(pay1.status, 201)

  const dupPay = await userA.req('POST', `/api/trips/${tripId}/group/payments`, {
    headers: { 'Idempotency-Key': payKey },
    body: { travellerId: t1.id, category: 'Transportation', amountINR: 7_000, paymentDate: '2026-12-24', paymentMethod: 'UPI', notes: 'Full share' },
  })
  assert.equal(dupPay.status, 200)
  assert.equal(dupPay.json.duplicate, true)
  assert.equal(dupPay.json.group.payments.length, 1)

  // T2 pays partial ₹3,000
  await userA.req('POST', `/api/trips/${tripId}/group/payments`, {
    body: { travellerId: t2.id, category: 'Transportation', amountINR: 3_000, paymentDate: '2026-12-24', paymentMethod: 'Cash' },
  })

  // T3 overpays ₹8,000
  const pay3 = await userA.req('POST', `/api/trips/${tripId}/group/payments`, {
    body: { travellerId: t3.id, category: 'Transportation', amountINR: 8_000, paymentDate: '2026-12-24', paymentMethod: 'Bank Transfer' },
  })
  assert.equal(pay3.status, 201)

  const d = pay3.json.group.dashboard
  assert.equal(d.totalCollectedPaise, 1_800_000) // 18,000
  assert.equal(d.totalOverpaidPaise, 100_000) // T3 overpaid 1,000
  assert.equal(d.totalPendingPaise, 1_800_000) // T2 (4k) + T4 (7k) + T5 (7k) = 18k
  assert.equal(d.collectionPercent, 51)

  const byId = new Map(d.travellerSummaries.map((s) => [s.travellerId, s]))
  assert.equal(byId.get(t1.id).status, 'paid')
  assert.equal(byId.get(t2.id).status, 'partial')
  assert.equal(byId.get(t2.id).remainingPaise, 400_000)
  assert.equal(byId.get(t3.id).status, 'overpaid')
  assert.equal(byId.get(t3.id).overpaidPaise, 100_000)
  assert.equal(byId.get(t4.id).status, 'pending')
  assert.equal(byId.get(t5.id).status, 'pending')

  // Correct T3 payment down to ₹7,000
  const fixPay3 = await userA.req('PATCH', `/api/trips/${tripId}/group/payments/${pay3.json.payment.id}`, {
    body: { amountINR: 7_000, notes: 'Adjusted after ₹1,000 refund' },
  })
  assert.equal(fixPay3.status, 200)
  assert.equal(fixPay3.json.group.dashboard.totalOverpaidPaise, 0)
  assert.equal(fixPay3.json.group.dashboard.travellerSummaries.find((s) => s.travellerId === t3.id).status, 'paid')

  // Removing T1 (who has payment history) archives instead of deleting!
  const remT1 = await userA.req('DELETE', `/api/trips/${tripId}/group/travellers/${t1.id}`)
  assert.equal(remT1.status, 200)
  assert.equal(remT1.json.action, 'archived')
  assert.equal(remT1.json.group.payments.some((p) => p.travellerId === t1.id), true)
  assert.equal(remT1.json.group.dashboard.totalTravellers, 4)

  // Removing T5 (no payments or custom splits) deletes cleanly and recalculates equal split!
  const remT5 = await userA.req('DELETE', `/api/trips/${tripId}/group/travellers/${t5.id}`)
  assert.equal(remT5.status, 200)
  assert.equal(remT5.json.action, 'deleted')
  assert.equal(remT5.json.group.dashboard.totalTravellers, 3)
  assert.equal(remT5.json.group.dashboard.totalExpensePaise, 3_500_000)
})

test('selected-traveller split, custom split validation, expense edit/delete, and AI estimate import work cleanly', async (context) => {
  const { userA, tripId } = await setup(context)
  const initRes = await userA.req('GET', `/api/trips/${tripId}/group`)
  const [t1, t2, t3] = initRes.json.travellers

  // Selected-traveller split (₹1,500 among T1 & T2 only -> ₹750 each)
  const selRes = await userA.req('POST', `/api/trips/${tripId}/group/expenses`, {
    body: {
      title: 'Jeep Safari',
      category: 'Activities',
      amountINR: 1_500,
      splitType: 'selected',
      selectedTravellerIds: [t1.id, t2.id],
    },
  })
  assert.equal(selRes.status, 201)
  const t3Summary = selRes.json.group.dashboard.travellerSummaries.find((s) => s.travellerId === t3.id)
  assert.equal(t3Summary.owedPaise, 0)

  // Custom split mismatch rejected (400)
  const badCustom = await userA.req('POST', `/api/trips/${tripId}/group/expenses`, {
    body: {
      title: 'Custom Stay',
      category: 'Accommodation',
      amountINR: 2_000,
      splitType: 'custom',
      customShares: [
        { travellerId: t1.id, amountINR: 1_000 },
        { travellerId: t2.id, amountINR: 500 },
      ],
    },
  })
  assert.equal(badCustom.status, 400)

  // Valid custom split + custom category
  const customRes = await userA.req('POST', `/api/trips/${tripId}/group/expenses`, {
    body: {
      title: 'Toll & Parking',
      category: 'Road Tolls',
      amountINR: 1_000,
      splitType: 'custom',
      customShares: [
        { travellerId: t1.id, amountINR: 600 },
        { travellerId: t2.id, amountINR: 400 },
      ],
    },
  })
  assert.equal(customRes.status, 201)

  // Edit expense amount
  const editRes = await userA.req('PATCH', `/api/trips/${tripId}/group/expenses/${selRes.json.expense.id}`, {
    body: { amountINR: 1_800, splitType: 'selected', selectedTravellerIds: [t1.id, t2.id] },
  })
  assert.equal(editRes.status, 200)
  assert.equal(editRes.json.group.dashboard.totalExpensePaise, 280_000)

  // Delete expense
  const delRes = await userA.req('DELETE', `/api/trips/${tripId}/group/expenses/${customRes.json.expense.id}`)
  assert.equal(delRes.status, 200)
  assert.equal(delRes.json.group.dashboard.totalExpensePaise, 180_000)

  // Import AI estimated expenses (first time imports, second time skips all duplicates!)
  const import1 = await userA.req('POST', `/api/trips/${tripId}/group/expenses/import-estimates`)
  assert.equal(import1.status, 200)
  assert.ok(import1.json.importedCount > 0)
  assert.equal(import1.json.skippedCount, 0)

  const import2 = await userA.req('POST', `/api/trips/${tripId}/group/expenses/import-estimates`)
  assert.equal(import2.status, 200)
  assert.equal(import2.json.importedCount, 0)
  assert.equal(import2.json.skippedCount, import1.json.importedCount)
})

test('group data enforces auth/ownership, persists across regeneration, and cascades on trip delete', async (context) => {
  const { store, baseUrl, userA, userB, tripId } = await setup(context)

  // Unauthenticated blocked
  const anon = new Client(baseUrl)
  assert.equal((await anon.req('GET', `/api/trips/${tripId}/group`)).status, 401)

  // User A initializes & adds data
  const initA = await userA.req('GET', `/api/trips/${tripId}/group`)
  const t1 = initA.json.travellers[0]
  await userA.req('PATCH', `/api/trips/${tripId}/group/travellers/${t1.id}`, {
    body: { name: 'Priya', pickupLocation: 'Tambaram', pickupTime: '05:30 AM' },
  })
  await userA.req('POST', `/api/trips/${tripId}/group/expenses`, {
    body: { title: 'Advance Booking', category: 'Accommodation', amountINR: 5_000, splitType: 'equal' },
  })
  await userA.req('POST', `/api/trips/${tripId}/group/payments`, {
    body: { travellerId: t1.id, category: 'Accommodation', amountINR: 1_000, paymentDate: '2026-12-24', paymentMethod: 'UPI' },
  })

  // Missing CSRF blocked
  assert.equal((await userA.req('POST', `/api/trips/${tripId}/group/travellers`, {
    includeCsrf: false,
    body: { name: 'Bad' },
  })).status, 403)

  // User B blocked (404)
  assert.equal((await userB.req('GET', `/api/trips/${tripId}/group`)).status, 404)
  assert.equal((await userB.req('POST', `/api/trips/${tripId}/group/travellers`, { body: { name: 'Hack' } })).status, 404)

  // Regenerate itinerary on SAME tripId — group data MUST be preserved!
  const regen = await userA.req('POST', '/api/itinerary', {
    headers: { 'Idempotency-Key': randomUUID() },
    body: {
      mode: 'itinerary',
      tripId,
      departureLocation: 'Chennai',
      destination: 'Chikmagalur',
      travellers: 5,
      days: 3,
      budget: 7_000,
      budgetType: 'person',
    },
  })
  assert.equal(regen.status, 200)
  assert.equal(regen.json.tripId, tripId)

  const afterRegen = await userA.req('GET', `/api/trips/${tripId}/group`)
  assert.equal(afterRegen.json.travellers.find((t) => t.id === t1.id).name, 'Priya')
  assert.equal(afterRegen.json.expenses.length, 1)
  assert.equal(afterRegen.json.payments.length, 1)

  // Deleting trip cascades cleanly with zero orphans
  assert.equal((await userA.req('DELETE', `/api/trips/${tripId}`)).status, 204)
  assert.equal(store.group.listTravellers(tripId, '').length, 0)
  assert.equal(store.group.listExpenses(tripId, '').length, 0)
  assert.equal(store.group.listPayments(tripId, '').length, 0)
})
