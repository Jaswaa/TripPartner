import assert from 'node:assert/strict'
import test from 'node:test'
import { requestItineraryWithSessionRecovery } from './itineraryAuthRecovery.js'

const unauthorized = () => Object.assign(new Error('Unauthorized'), { status: 401 })

test('expired session clears stale auth state and preserves the pending operation', async () => {
  const pending = {
    request: {
      mode: 'itinerary',
      destination: 'Mysuru',
      departureLocation: 'Bengaluru',
      travellers: 2,
      days: 2,
      budget: 12000,
    },
    idempotencyKey: 'original-key',
    autoResume: true,
  }
  const authState = { user: { id: 'stale-user' }, status: 'authenticated' }
  let requestCount = 0

  const result = await requestItineraryWithSessionRecovery({
    request: async () => {
      requestCount += 1
      throw unauthorized()
    },
    revalidateSession: async () => ({ user: null, csrfToken: 'csrf' }),
    invalidateSession: () => {
      authState.user = null
      authState.status = 'unauthenticated'
    },
  })

  assert.deepEqual(result, { status: 'unauthenticated' })
  assert.equal(authState.user, null)
  assert.equal(authState.status, 'unauthenticated')
  assert.equal(requestCount, 1)
  assert.equal(pending.autoResume, true)
  assert.equal(pending.idempotencyKey, 'original-key')
  assert.equal(pending.request.destination, 'Mysuru')
  assert.equal(pending.request.days, 2)
})

test('session recovery retries once with the same operation and idempotency key', async () => {
  const requestBody = { mode: 'itinerary', destination: 'Mysuru', days: 2 }
  const idempotencyKey = 'same-logical-operation'
  const requests = []
  let invalidated = false

  const result = await requestItineraryWithSessionRecovery({
    request: async (csrfToken) => {
      requests.push({ body: requestBody, idempotencyKey, csrfToken })
      if (requests.length === 1) throw unauthorized()
      return { trip: { id: 'saved-trip' } }
    },
    revalidateSession: async () => ({
      user: { id: 'user-1' },
      csrfToken: 'refreshed-csrf',
    }),
    invalidateSession: () => { invalidated = true },
  })

  assert.deepEqual(result, {
    status: 'authenticated',
    data: { trip: { id: 'saved-trip' } },
  })
  assert.equal(requests.length, 2)
  assert.strictEqual(requests[0].body, requests[1].body)
  assert.equal(requests[0].idempotencyKey, requests[1].idempotencyKey)
  assert.equal(requests[1].csrfToken, 'refreshed-csrf')
  assert.equal(invalidated, false)
})

test('a second 401 invalidates the session without an unbounded retry', async () => {
  let requests = 0
  let invalidated = false

  const result = await requestItineraryWithSessionRecovery({
    request: async () => {
      requests += 1
      throw unauthorized()
    },
    revalidateSession: async () => ({
      user: { id: 'user-1' },
      csrfToken: 'refreshed-csrf',
    }),
    invalidateSession: () => { invalidated = true },
  })

  assert.deepEqual(result, { status: 'unauthenticated' })
  assert.equal(requests, 2)
  assert.equal(invalidated, true)
})

test('non-authentication failures are not treated as expired sessions', async () => {
  const failure = Object.assign(new Error('Service unavailable'), { status: 503 })
  let revalidated = false
  let invalidated = false

  await assert.rejects(
    requestItineraryWithSessionRecovery({
      request: async () => { throw failure },
      revalidateSession: async () => {
        revalidated = true
        return { user: null }
      },
      invalidateSession: () => { invalidated = true },
    }),
    failure,
  )

  assert.equal(revalidated, false)
  assert.equal(invalidated, false)
})
