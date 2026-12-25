import assert from 'node:assert/strict'
import test from 'node:test'
import {
  cancelPendingItinerary,
  clearPendingItinerary,
  preparePendingItinerary,
  readPendingItinerary,
  savePendingItinerary,
  schedulePendingItineraryResume,
} from './pendingItinerary.js'

const storage = new Map()
globalThis.sessionStorage = {
  getItem: (key) => storage.get(key) ?? null,
  setItem: (key, value) => storage.set(key, value),
  removeItem: (key) => storage.delete(key),
}

test('pending trip details survive a reload and retain the exact itinerary request', () => {
  const pending = {
    request: {
      mode: 'itinerary',
      destination: 'Mysuru',
      departureLocation: 'Bengaluru',
      travellers: 3,
      days: 2,
      budget: 12000,
      budgetType: 'person',
    },
    planner: { destinationChoice: 'yes', selectedExploreState: 'Karnataka' },
    autoResume: true,
  }

  savePendingItinerary(pending)

  assert.deepEqual(readPendingItinerary(), pending)
})

test('cancelling auth keeps the planner draft but prevents automatic generation', () => {
  const pending = {
    request: { mode: 'itinerary', destination: 'Mysuru' },
    planner: { destination: 'Mysuru', days: 2 },
    autoResume: true,
  }
  savePendingItinerary(pending)

  cancelPendingItinerary()

  assert.deepEqual(readPendingItinerary(), { ...pending, autoResume: false })
  clearPendingItinerary()
  assert.equal(readPendingItinerary(), null)
})

test('the same pending logical generation reuses its key; changed details get a new key', () => {
  const request = {
    mode: 'itinerary',
    departureLocation: 'Bengaluru',
    destination: 'Mysuru',
    travellers: 2,
    days: 2,
    budget: 12000,
    budgetType: 'person',
  }
  const first = preparePendingItinerary(request, {}, null)
  const retry = preparePendingItinerary(request, {}, first)
  const changed = preparePendingItinerary(
    { ...request, destination: 'Coorg' },
    {},
    retry,
  )

  assert.equal(retry.idempotencyKey, first.idempotencyKey)
  assert.notEqual(changed.idempotencyKey, first.idempotencyKey)
})

test('pending itinerary does not resume while authentication is unresolved or absent', async () => {
  const pending = {
    request: { mode: 'itinerary', destination: 'Mysuru' },
    idempotencyKey: 'original-operation-key',
    autoResume: true,
  }
  let resumes = 0

  schedulePendingItineraryResume(pending, 'loading', null, () => { resumes += 1 })
  schedulePendingItineraryResume(pending, 'unauthenticated', null, () => { resumes += 1 })
  await new Promise((resolve) => globalThis.setTimeout(resolve, 5))

  assert.equal(resumes, 0)
  assert.equal(pending.idempotencyKey, 'original-operation-key')
})

test('pending itinerary resumes once after login despite StrictMode effect replay', async () => {
  const pending = {
    request: { mode: 'itinerary', destination: 'Mysuru' },
    idempotencyKey: 'original-operation-key',
    autoResume: true,
  }
  const user = { id: 'authenticated-user' }
  const resumed = []

  const strictModeFirstPass = schedulePendingItineraryResume(
    pending,
    'authenticated',
    user,
    (operation) => resumed.push(operation.idempotencyKey),
  )
  strictModeFirstPass()
  schedulePendingItineraryResume(
    pending,
    'authenticated',
    user,
    (operation) => resumed.push(operation.idempotencyKey),
  )
  await new Promise((resolve) => globalThis.setTimeout(resolve, 5))

  assert.deepEqual(resumed, ['original-operation-key'])
})
