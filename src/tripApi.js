import { API_BASE_URL } from './apiBase.js'

export class TripApiError extends Error {
  constructor(message, status) {
    super(message)
    this.name = 'TripApiError'
    this.status = status
  }
}

const computeRequestTimeoutMs = (path, body) => {
  if (path !== '/api/itinerary') return null
  if (body?.mode === 'itinerary' || body?.mode === undefined) {
    const days = Number(body?.days) || 1
    if (days <= 5) return 115_000
    return Math.min(255_000, Math.ceil(days / 5) * 65_000 + 20_000)
  }
  return 60_000
}

const request = async (path, {
  method = 'GET',
  body,
  csrfToken,
  idempotencyKey,
  signal,
} = {}) => {
  const headers = {}
  if (body !== undefined) headers['Content-Type'] = 'application/json'
  if (csrfToken) headers['X-CSRF-Token'] = csrfToken
  if (idempotencyKey) headers['Idempotency-Key'] = idempotencyKey

  const timeoutMs = computeRequestTimeoutMs(path, body)
  let didTimeout = false
  const timeoutController = timeoutMs ? new AbortController() : null
  const onCallerAbort = () => timeoutController?.abort()
  if (timeoutController && signal) {
    if (signal.aborted) timeoutController.abort()
    else signal.addEventListener('abort', onCallerAbort, { once: true })
  }
  const timerId = timeoutController
    ? globalThis.setTimeout(() => {
      didTimeout = true
      timeoutController.abort()
    }, timeoutMs)
    : null

  let response
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      method,
      headers,
      credentials: 'include',
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      ...(timeoutController ? { signal: timeoutController.signal } : signal ? { signal } : {}),
    })
  } catch (error) {
    if (didTimeout) {
      const days = Number(body?.days) || 0
      throw new TripApiError(
        body?.mode === 'itinerary' && days > 5
          ? `Generating a ${days}-day itinerary took longer than expected. Please retry in a moment, or plan a shorter trip for faster results.`
          : 'The request took too long. Please try again in a moment.',
        504,
      )
    }
    if (error.name === 'AbortError') throw error
    throw new TripApiError(
      'Could not connect to TripPartner. Check that the backend is running.',
    )
  } finally {
    if (timerId !== null) globalThis.clearTimeout(timerId)
    if (timeoutController && signal) signal.removeEventListener('abort', onCallerAbort)
  }

  if (response.status === 204) return null

  let data
  try {
    data = await response.json()
  } catch {
    throw new TripApiError('TripPartner returned an invalid response.', response.status)
  }

  if (!data || typeof data !== 'object') {
    throw new TripApiError('TripPartner returned an invalid response.', response.status)
  }

  if (!response.ok) {
    const details = data.details && typeof data.details === 'object'
      ? Object.values(data.details).filter((message) => typeof message === 'string')
      : []
    throw new TripApiError(
      [
        typeof data.error === 'string' ? data.error : 'The request could not be completed.',
        ...details,
      ].join(' '),
      response.status,
    )
  }

  return data
}

export const getTrips = () => request('/api/trips')

export const getTrip = (id) => request(`/api/trips/${encodeURIComponent(id)}`)

export const updateTrip = (id, updates, csrfToken) => request(
  `/api/trips/${encodeURIComponent(id)}`,
  { method: 'PATCH', body: updates, csrfToken },
)

export const deleteTrip = (id, csrfToken) => request(
  `/api/trips/${encodeURIComponent(id)}`,
  { method: 'DELETE', csrfToken },
)

export const postTripRequest = (
  tripDetails,
  signal,
  idempotencyKey,
  csrfToken,
) => request('/api/itinerary', {
  method: 'POST',
  body: tripDetails,
  signal,
  idempotencyKey,
  csrfToken,
})

export const generateItinerary = (
  tripDetails,
  { csrfToken, idempotencyKey, signal } = {},
) => postTripRequest(tripDetails, signal, idempotencyKey, csrfToken)

export const postAssistantMessage = (tripId, message, history, csrfToken, signal) => (
  request('/api/assistant/chat', {
    method: 'POST',
    body: { tripId, message, history },
    csrfToken,
    signal,
  })
)

// Group Trip & Payment Manager APIs
const groupBase = (tripId) => `/api/trips/${encodeURIComponent(tripId)}/group`

export const getTripGroup = (tripId) => request(groupBase(tripId))

export const addGroupTraveller = (tripId, payload, csrfToken) => (
  request(`${groupBase(tripId)}/travellers`, {
    method: 'POST',
    body: payload,
    csrfToken,
  })
)

export const updateGroupTraveller = (tripId, travellerId, payload, csrfToken) => (
  request(`${groupBase(tripId)}/travellers/${encodeURIComponent(travellerId)}`, {
    method: 'PATCH',
    body: payload,
    csrfToken,
  })
)

export const removeGroupTraveller = (tripId, travellerId, csrfToken) => (
  request(`${groupBase(tripId)}/travellers/${encodeURIComponent(travellerId)}`, {
    method: 'DELETE',
    csrfToken,
  })
)

export const addGroupExpense = (tripId, payload, csrfToken, idempotencyKey) => (
  request(`${groupBase(tripId)}/expenses`, {
    method: 'POST',
    body: payload,
    csrfToken,
    idempotencyKey,
  })
)

export const updateGroupExpense = (tripId, expenseId, payload, csrfToken) => (
  request(`${groupBase(tripId)}/expenses/${encodeURIComponent(expenseId)}`, {
    method: 'PATCH',
    body: payload,
    csrfToken,
  })
)

export const deleteGroupExpense = (tripId, expenseId, csrfToken) => (
  request(`${groupBase(tripId)}/expenses/${encodeURIComponent(expenseId)}`, {
    method: 'DELETE',
    csrfToken,
  })
)

export const importEstimatedGroupExpenses = (tripId, csrfToken) => (
  request(`${groupBase(tripId)}/expenses/import-estimates`, {
    method: 'POST',
    csrfToken,
  })
)

export const addGroupPayment = (tripId, payload, csrfToken, idempotencyKey) => (
  request(`${groupBase(tripId)}/payments`, {
    method: 'POST',
    body: payload,
    csrfToken,
    idempotencyKey,
  })
)

export const updateGroupPayment = (tripId, paymentId, payload, csrfToken) => (
  request(`${groupBase(tripId)}/payments/${encodeURIComponent(paymentId)}`, {
    method: 'PATCH',
    body: payload,
    csrfToken,
  })
)

export const deleteGroupPayment = (tripId, paymentId, csrfToken) => (
  request(`${groupBase(tripId)}/payments/${encodeURIComponent(paymentId)}`, {
    method: 'DELETE',
    csrfToken,
  })
)
