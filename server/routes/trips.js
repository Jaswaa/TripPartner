import { Router } from 'express'

const TRIP_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const INPUT_FIELDS = [
  'departureLocation',
  'destination',
  'travellers',
  'days',
  'budget',
  'budgetType',
]

const isObjectBody = (body) => (
  body && typeof body === 'object' && !Array.isArray(body)
)

const validateTripInputs = (body, currentTrip) => {
  const errors = {}
  const inputs = {}

  for (const field of INPUT_FIELDS) {
    inputs[field] = currentTrip[field]
  }

  for (const field of Object.keys(body)) {
    if (!INPUT_FIELDS.includes(field)) {
      errors[field] = 'This trip field cannot be updated.'
      continue
    }

    const value = body[field]
    if (['departureLocation', 'destination'].includes(field)) {
      if (typeof value !== 'string' || !value.trim() || value.trim().length > 120) {
        errors[field] = `${field === 'departureLocation' ? 'Departure location' : 'Destination'} must be 1 to 120 characters.`
      } else {
        inputs[field] = value.trim()
      }
    } else if (['travellers', 'days'].includes(field)) {
      if (!Number.isSafeInteger(value) || value < 1) {
        errors[field] = `${field === 'travellers' ? 'Travellers' : 'Trip duration'} must be a whole number of at least 1.`
      } else {
        inputs[field] = value
      }
    } else if (field === 'budget') {
      if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
        errors.budget = 'Budget must be a number greater than 0.'
      } else {
        inputs.budget = value
      }
    } else if (field === 'budgetType') {
      if (!['total', 'person'].includes(value)) {
        errors.budgetType = 'Budget type must be "total" or "person".'
      } else {
        inputs.budgetType = value
      }
    }
  }

  return { errors, inputs }
}

export const createTripsRouter = ({
  store,
  requireAuth,
  requireTrustedOriginAndCsrf,
}) => {
  const router = Router()

  router.get('/', requireAuth, async (request, response) => {
    response.set('Cache-Control', 'no-store')
    return response.json({ trips: await store.trips.listByUser(request.user.id) })
  })

  router.get('/:id', requireAuth, async (request, response) => {
    if (!TRIP_ID_PATTERN.test(request.params.id)) {
      return response.status(400).json({ error: 'Trip ID is invalid.' })
    }

    const trip = await store.trips.findByIdForUser(request.user.id, request.params.id)
    if (!trip) {
      return response.status(404).json({ error: 'Trip was not found.' })
    }

    response.set('Cache-Control', 'no-store')
    return response.json({ trip })
  })

  router.patch('/:id', requireAuth, requireTrustedOriginAndCsrf, async (request, response) => {
    if (!TRIP_ID_PATTERN.test(request.params.id)) {
      return response.status(400).json({ error: 'Trip ID is invalid.' })
    }

    if (!isObjectBody(request.body) || Object.keys(request.body).length === 0) {
      return response.status(400).json({ error: 'Provide trip details to update.' })
    }

    const currentTrip = await store.trips.findByIdForUser(request.user.id, request.params.id)
    if (!currentTrip) {
      return response.status(404).json({ error: 'Trip was not found.' })
    }

    const { errors, inputs } = validateTripInputs(request.body, currentTrip)
    if (Object.keys(errors).length > 0) {
      return response.status(400).json({
        error: 'Please correct the trip details and try again.',
        details: errors,
      })
    }

    const trip = await store.trips.updateInputsForUser(
      request.user.id,
      request.params.id,
      inputs,
      new Date().toISOString(),
    )
    if (!trip) {
      return response.status(404).json({ error: 'Trip was not found.' })
    }

    response.set('Cache-Control', 'no-store')
    return response.json({ trip })
  })

  router.delete('/:id', requireAuth, requireTrustedOriginAndCsrf, async (request, response) => {
    if (!TRIP_ID_PATTERN.test(request.params.id)) {
      return response.status(400).json({ error: 'Trip ID is invalid.' })
    }

    if (!(await store.trips.deleteForUser(request.user.id, request.params.id))) {
      return response.status(404).json({ error: 'Trip was not found.' })
    }

    return response.status(204).end()
  })

  return router
}
