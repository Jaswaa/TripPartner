const STORAGE_KEY = 'trippartner.pending-itinerary.v1'
const REQUEST_FIELDS = [
  'mode',
  'departureLocation',
  'destination',
  'travellers',
  'days',
  'budget',
  'budgetType',
]

const sameTripRequest = (first, second) => (
  REQUEST_FIELDS.every((field) => first[field] === second[field])
)

export const readPendingItinerary = () => {
  let saved
  try {
    saved = sessionStorage.getItem(STORAGE_KEY)
  } catch {
    return null
  }

  if (!saved) return null

  let pending
  try {
    pending = JSON.parse(saved)
  } catch {
    try {
      sessionStorage.removeItem(STORAGE_KEY)
    } catch {
      return null
    }
    return null
  }

  if (
    !pending
    || typeof pending !== 'object'
    || pending.request?.mode !== 'itinerary'
    || !pending.planner
    || typeof pending.planner !== 'object'
  ) {
    try {
      sessionStorage.removeItem(STORAGE_KEY)
    } catch {
      return null
    }
    return null
  }

  return pending
}

export const savePendingItinerary = (pending) => {
  sessionStorage.setItem(STORAGE_KEY, JSON.stringify(pending))
}

export const preparePendingItinerary = (request, planner, previousPending) => {
  const canReuseKey = previousPending?.autoResume
    && typeof previousPending.idempotencyKey === 'string'
    && sameTripRequest(previousPending.request, request)

  return {
    request,
    planner,
    autoResume: true,
    idempotencyKey: canReuseKey
      ? previousPending.idempotencyKey
      : globalThis.crypto.randomUUID(),
  }
}

export const clearPendingItinerary = () => {
  try {
    sessionStorage.removeItem(STORAGE_KEY)
  } catch {
    return
  }
}

export const cancelPendingItinerary = () => {
  const pending = readPendingItinerary()
  if (pending) {
    savePendingItinerary({ ...pending, autoResume: false })
  }
}

export const schedulePendingItineraryResume = (
  pending,
  authStatus,
  user,
  resume,
) => {
  if (!pending?.autoResume || authStatus !== 'authenticated' || !user) {
    return () => {}
  }

  const timer = globalThis.setTimeout(() => resume(pending), 0)
  return () => globalThis.clearTimeout(timer)
}
