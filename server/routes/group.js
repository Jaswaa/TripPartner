import { randomUUID } from 'node:crypto'
import { Router } from 'express'
import {
  buildEstimatedExpensesFromItinerary,
  buildGroupDashboard,
  computeExpenseShares,
  EXPENSE_CATEGORIES,
  paiseToRupees,
  PAYMENT_METHODS,
  rupeesToPaise,
} from '../../shared/groupFinance.js'
import { isSafeCategoryName, TRIP_LIMITS } from '../../shared/tripLimits.js'

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/
const IDEMPOTENCY_PATTERN = /^[A-Za-z0-9._:-]{1,128}$/

const isObjectBody = (body) => (
  body && typeof body === 'object' && !Array.isArray(body)
)

const cleanText = (value, maxLength = 120) => (
  typeof value === 'string' ? value.trim().slice(0, maxLength) : ''
)

const isValidDate = (value) => {
  if (typeof value !== 'string' || !DATE_PATTERN.test(value)) return false
  const date = new Date(`${value}T00:00:00Z`)
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value
}

const buildGroupPayload = async (store, userId, trip) => {
  const travellers = await store.group.listTravellers(trip.id, userId)
  const expenses = await store.group.listExpenses(trip.id, userId)
  const payments = await store.group.listPayments(trip.id, userId)
  const estimatedCandidates = buildEstimatedExpensesFromItinerary(trip.itinerary)
  const existingSourceKeys = new Set(
    expenses.map((expense) => expense.sourceKey).filter(Boolean),
  )
  const importableEstimatesCount = estimatedCandidates.filter(
    (item) => !existingSourceKeys.has(item.sourceKey),
  ).length

  return {
    tripId: trip.id,
    tripTravellerCount: trip.travellers,
    categories: EXPENSE_CATEGORIES,
    paymentMethods: PAYMENT_METHODS,
    travellers,
    expenses: expenses.map((expense) => ({
      ...expense,
      amountINR: paiseToRupees(expense.amountPaise),
      shares: expense.shares.map((share) => ({
        ...share,
        amountINR: paiseToRupees(share.sharePaise),
      })),
    })),
    payments: payments.map((payment) => ({
      ...payment,
      amountINR: paiseToRupees(payment.amountPaise),
    })),
    dashboard: buildGroupDashboard({ travellers, expenses, payments }),
    importableEstimatesCount,
  }
}

const ensureOwnTrip = async (request, response, store) => {
  const { tripId } = request.params
  if (!UUID_PATTERN.test(tripId)) {
    response.status(400).json({ error: 'Trip ID is invalid.' })
    return null
  }
  const trip = await store.trips.findByIdForUser(request.user.id, tripId)
  if (!trip) {
    response.status(404).json({ error: 'Trip was not found.' })
    return null
  }
  return trip
}

const getIdempotencyKey = (request) => {
  const raw = request.get('idempotency-key')?.trim()
  if (!raw) return undefined
  return IDEMPOTENCY_PATTERN.test(raw) ? raw : null
}

export const createGroupRouter = ({
  store,
  requireAuth,
  requireTrustedOriginAndCsrf,
}) => {
  const router = Router({ mergeParams: true })

  // GET group snapshot (auto-initializes traveller slots from trip.travellers if empty).
  router.get('/', requireAuth, async (request, response) => {
    const trip = await ensureOwnTrip(request, response, store)
    if (!trip) return undefined

    await store.group.ensureInitialTravellers({
      tripId: trip.id,
      userId: request.user.id,
      count: trip.travellers,
      now: new Date().toISOString(),
    })

    response.set('Cache-Control', 'no-store')
    return response.json(await buildGroupPayload(store, request.user.id, trip))
  })

  // --- TRAVELLERS ---
  router.post('/travellers', requireAuth, requireTrustedOriginAndCsrf, async (request, response) => {
    const trip = await ensureOwnTrip(request, response, store)
    if (!trip) return undefined
    if (!isObjectBody(request.body)) {
      return response.status(400).json({ error: 'Invalid traveller payload.' })
    }

    const name = cleanText(request.body.name, 80)
    const pickupLocation = cleanText(request.body.pickupLocation, 140)
    const pickupTime = cleanText(request.body.pickupTime, 40)

    if (!name) {
      return response.status(400).json({ error: 'Enter a traveller name.' })
    }
    if (
      typeof store.group.countTravellers === 'function'
      && await store.group.countTravellers(trip.id, request.user.id) >= TRIP_LIMITS.MAX_GROUP_TRAVELLERS
    ) {
      return response.status(400).json({
        error: `A trip can have at most ${TRIP_LIMITS.MAX_GROUP_TRAVELLERS} travellers.`,
      })
    }

    const now = new Date().toISOString()
    const traveller = await store.group.addTraveller({
      id: randomUUID(),
      tripId: trip.id,
      userId: request.user.id,
      name,
      pickupLocation,
      pickupTime,
      now,
    })

    response.set('Cache-Control', 'no-store')
    return response.status(201).json({
      traveller,
      group: await buildGroupPayload(store, request.user.id, trip),
    })
  })

  router.patch('/travellers/:travellerId', requireAuth, requireTrustedOriginAndCsrf, async (request, response) => {
    const trip = await ensureOwnTrip(request, response, store)
    if (!trip) return undefined
    const { travellerId } = request.params
    if (!UUID_PATTERN.test(travellerId)) {
      return response.status(400).json({ error: 'Traveller ID is invalid.' })
    }
    if (!isObjectBody(request.body)) {
      return response.status(400).json({ error: 'Invalid traveller update payload.' })
    }

    const existing = await store.group.findTraveller(trip.id, request.user.id, travellerId)
    if (!existing) {
      return response.status(404).json({ error: 'Traveller was not found.' })
    }

    const name = request.body.name !== undefined ? cleanText(request.body.name, 80) : existing.name
    const pickupLocation = request.body.pickupLocation !== undefined
      ? cleanText(request.body.pickupLocation, 140)
      : existing.pickupLocation
    const pickupTime = request.body.pickupTime !== undefined
      ? cleanText(request.body.pickupTime, 40)
      : existing.pickupTime
    const isActive = typeof request.body.isActive === 'boolean'
      ? request.body.isActive
      : existing.isActive

    if (!name) {
      return response.status(400).json({ error: 'Traveller name cannot be empty.' })
    }

    const traveller = await store.group.updateTraveller({
      id: travellerId,
      tripId: trip.id,
      userId: request.user.id,
      name,
      pickupLocation,
      pickupTime,
      isActive,
      now: new Date().toISOString(),
    })

    response.set('Cache-Control', 'no-store')
    return response.json({
      traveller,
      group: await buildGroupPayload(store, request.user.id, trip),
    })
  })

  router.delete('/travellers/:travellerId', requireAuth, requireTrustedOriginAndCsrf, async (request, response) => {
    const trip = await ensureOwnTrip(request, response, store)
    if (!trip) return undefined
    const { travellerId } = request.params
    if (!UUID_PATTERN.test(travellerId)) {
      return response.status(400).json({ error: 'Traveller ID is invalid.' })
    }

    const result = await store.group.removeTraveller({
      id: travellerId,
      tripId: trip.id,
      userId: request.user.id,
      now: new Date().toISOString(),
    })

    if (!result) {
      return response.status(404).json({ error: 'Traveller was not found.' })
    }

    response.set('Cache-Control', 'no-store')
    return response.json({
      ...result,
      group: await buildGroupPayload(store, request.user.id, trip),
    })
  })

  // --- EXPENSES ---
  router.post('/expenses/import-estimates', requireAuth, requireTrustedOriginAndCsrf, async (request, response) => {
    const trip = await ensureOwnTrip(request, response, store)
    if (!trip) return undefined

    const estimatedItems = buildEstimatedExpensesFromItinerary(trip.itinerary)
    const now = new Date().toISOString()
    const result = await store.group.importEstimatedExpenses({
      tripId: trip.id,
      userId: request.user.id,
      items: estimatedItems,
      now,
    })

    response.set('Cache-Control', 'no-store')
    return response.json({
      ...result,
      group: await buildGroupPayload(store, request.user.id, trip),
    })
  })

  router.post('/expenses', requireAuth, requireTrustedOriginAndCsrf, async (request, response) => {
    const trip = await ensureOwnTrip(request, response, store)
    if (!trip) return undefined
    if (!isObjectBody(request.body)) {
      return response.status(400).json({ error: 'Invalid expense payload.' })
    }

    const idempotencyKey = getIdempotencyKey(request)
    if (idempotencyKey === null) {
      return response.status(400).json({ error: 'Invalid idempotency key.' })
    }

    if (idempotencyKey) {
      const existing = await store.group.findExpenseByIdempotencyKey(request.user.id, idempotencyKey)
      if (existing) {
        if (existing.tripId !== trip.id) {
          return response.status(409).json({ error: 'This request key was already used for another trip.' })
        }
        return response.json({
          expense: { ...existing, amountINR: paiseToRupees(existing.amountPaise) },
          duplicate: true,
          group: await buildGroupPayload(store, request.user.id, trip),
        })
      }
    }

    const title = cleanText(request.body.title, 120)
    const category = cleanText(request.body.category, 60)
    const description = cleanText(request.body.description, 400)
    const amountPaise = rupeesToPaise(request.body.amountINR)
    const splitType = request.body.splitType || 'equal'

    if (!title) {
      return response.status(400).json({ error: 'Enter an expense title.' })
    }
    if (!isSafeCategoryName(category)) {
      return response.status(400).json({ error: 'Select or enter a valid expense category.' })
    }
    if (!Number.isSafeInteger(amountPaise) || amountPaise <= 0 || amountPaise > TRIP_LIMITS.MAX_EXPENSE_INR * 100) {
      return response.status(400).json({
        error: `Expense amount must be between ₹0.01 and ₹${TRIP_LIMITS.MAX_EXPENSE_INR.toLocaleString('en-IN')}.`,
      })
    }
    if (
      typeof store.group.countExpenses === 'function'
      && await store.group.countExpenses(trip.id, request.user.id) >= TRIP_LIMITS.MAX_GROUP_EXPENSES
    ) {
      return response.status(400).json({
        error: `A trip can have at most ${TRIP_LIMITS.MAX_GROUP_EXPENSES} expenses.`,
      })
    }

    const travellers = await store.group.listTravellers(trip.id, request.user.id)
    const activeTravellerIds = travellers.filter((t) => t.isActive).map((t) => t.id)
    const validTravellerIds = travellers.map((t) => t.id)

    const computed = computeExpenseShares({
      amountPaise,
      splitType,
      activeTravellerIds,
      validTravellerIds,
      selectedTravellerIds: Array.isArray(request.body.selectedTravellerIds)
        ? request.body.selectedTravellerIds
        : [],
      customShares: Array.isArray(request.body.customShares)
        ? request.body.customShares
        : [],
    })

    if (computed.error) {
      return response.status(400).json({ error: computed.error })
    }

    const now = new Date().toISOString()
    const expense = await store.group.createExpense({
      id: randomUUID(),
      tripId: trip.id,
      userId: request.user.id,
      title,
      category,
      description,
      amountPaise,
      splitType,
      source: 'manual',
      sourceKey: null,
      idempotencyKey: idempotencyKey ?? null,
      shares: computed.shares,
      now,
    })

    response.set('Cache-Control', 'no-store')
    return response.status(201).json({
      expense: { ...expense, amountINR: paiseToRupees(expense.amountPaise) },
      group: await buildGroupPayload(store, request.user.id, trip),
    })
  })

  router.patch('/expenses/:expenseId', requireAuth, requireTrustedOriginAndCsrf, async (request, response) => {
    const trip = await ensureOwnTrip(request, response, store)
    if (!trip) return undefined
    const { expenseId } = request.params
    if (!UUID_PATTERN.test(expenseId)) {
      return response.status(400).json({ error: 'Expense ID is invalid.' })
    }
    if (!isObjectBody(request.body)) {
      return response.status(400).json({ error: 'Invalid expense update payload.' })
    }

    const existing = await store.group.findExpense(trip.id, request.user.id, expenseId)
    if (!existing) {
      return response.status(404).json({ error: 'Expense was not found.' })
    }

    const title = request.body.title !== undefined ? cleanText(request.body.title, 120) : existing.title
    const category = request.body.category !== undefined ? cleanText(request.body.category, 60) : existing.category
    const description = request.body.description !== undefined
      ? cleanText(request.body.description, 400)
      : existing.description
    const amountPaise = request.body.amountINR !== undefined
      ? rupeesToPaise(request.body.amountINR)
      : existing.amountPaise
    const splitType = request.body.splitType !== undefined ? request.body.splitType : existing.splitType

    if (!title) {
      return response.status(400).json({ error: 'Expense title cannot be empty.' })
    }
    if (!isSafeCategoryName(category)) {
      return response.status(400).json({ error: 'Enter a valid expense category.' })
    }
    if (!Number.isSafeInteger(amountPaise) || amountPaise <= 0 || amountPaise > TRIP_LIMITS.MAX_EXPENSE_INR * 100) {
      return response.status(400).json({
        error: `Expense amount must be between ₹0.01 and ₹${TRIP_LIMITS.MAX_EXPENSE_INR.toLocaleString('en-IN')}.`,
      })
    }

    const travellers = await store.group.listTravellers(trip.id, request.user.id)
    const activeTravellerIds = travellers.filter((t) => t.isActive).map((t) => t.id)
    const validTravellerIds = travellers.map((t) => t.id)

    const fallbackSelectedIds = existing.shares.map((s) => s.travellerId)
    const computed = computeExpenseShares({
      amountPaise,
      splitType,
      activeTravellerIds,
      validTravellerIds,
      selectedTravellerIds: Array.isArray(request.body.selectedTravellerIds)
        ? request.body.selectedTravellerIds
        : fallbackSelectedIds,
      customShares: Array.isArray(request.body.customShares)
        ? request.body.customShares
        : existing.shares.map((s) => ({ travellerId: s.travellerId, sharePaise: s.sharePaise })),
    })

    if (computed.error) {
      return response.status(400).json({ error: computed.error })
    }

    const expense = await store.group.updateExpense({
      id: expenseId,
      tripId: trip.id,
      userId: request.user.id,
      title,
      category,
      description,
      amountPaise,
      splitType,
      shares: computed.shares,
      now: new Date().toISOString(),
    })

    response.set('Cache-Control', 'no-store')
    return response.json({
      expense: { ...expense, amountINR: paiseToRupees(expense.amountPaise) },
      group: await buildGroupPayload(store, request.user.id, trip),
    })
  })

  router.delete('/expenses/:expenseId', requireAuth, requireTrustedOriginAndCsrf, async (request, response) => {
    const trip = await ensureOwnTrip(request, response, store)
    if (!trip) return undefined
    const { expenseId } = request.params
    if (!UUID_PATTERN.test(expenseId)) {
      return response.status(400).json({ error: 'Expense ID is invalid.' })
    }

    if (!(await store.group.deleteExpense(trip.id, request.user.id, expenseId))) {
      return response.status(404).json({ error: 'Expense was not found.' })
    }

    response.set('Cache-Control', 'no-store')
    return response.json({
      deleted: true,
      group: await buildGroupPayload(store, request.user.id, trip),
    })
  })

  // --- PAYMENTS ---
  router.post('/payments', requireAuth, requireTrustedOriginAndCsrf, async (request, response) => {
    const trip = await ensureOwnTrip(request, response, store)
    if (!trip) return undefined
    if (!isObjectBody(request.body)) {
      return response.status(400).json({ error: 'Invalid payment payload.' })
    }

    const idempotencyKey = getIdempotencyKey(request)
    if (idempotencyKey === null) {
      return response.status(400).json({ error: 'Invalid idempotency key.' })
    }

    if (idempotencyKey) {
      const existing = await store.group.findPaymentByIdempotencyKey(request.user.id, idempotencyKey)
      if (existing) {
        if (existing.tripId !== trip.id) {
          return response.status(409).json({ error: 'This payment key was already used for another trip.' })
        }
        return response.json({
          payment: { ...existing, amountINR: paiseToRupees(existing.amountPaise) },
          duplicate: true,
          group: await buildGroupPayload(store, request.user.id, trip),
        })
      }
    }

    const travellerId = request.body.travellerId
    if (typeof travellerId !== 'string' || !UUID_PATTERN.test(travellerId)) {
      return response.status(400).json({ error: 'Select a valid traveller.' })
    }
    if (!(await store.group.findTraveller(trip.id, request.user.id, travellerId))) {
      return response.status(404).json({ error: 'Traveller was not found on this trip.' })
    }

    const amountPaise = rupeesToPaise(request.body.amountINR)
    if (!Number.isSafeInteger(amountPaise) || amountPaise <= 0 || amountPaise > TRIP_LIMITS.MAX_PAYMENT_INR * 100) {
      return response.status(400).json({
        error: `Payment amount must be between ₹0.01 and ₹${TRIP_LIMITS.MAX_PAYMENT_INR.toLocaleString('en-IN')}.`,
      })
    }
    if (
      typeof store.group.countPayments === 'function'
      && await store.group.countPayments(trip.id, request.user.id) >= TRIP_LIMITS.MAX_GROUP_PAYMENTS
    ) {
      return response.status(400).json({
        error: `A trip can have at most ${TRIP_LIMITS.MAX_GROUP_PAYMENTS} payments.`,
      })
    }

    const paymentDate = request.body.paymentDate || new Date().toISOString().slice(0, 10)
    if (!isValidDate(paymentDate)) {
      return response.status(400).json({ error: 'Enter a valid payment date (YYYY-MM-DD).' })
    }

    const paymentMethod = cleanText(request.body.paymentMethod, 40) || 'UPI'
    const category = request.body.category ? cleanText(request.body.category, 60) || null : null
    if (category !== null && !isSafeCategoryName(category)) {
      return response.status(400).json({ error: 'Select or enter a valid payment category.' })
    }
    const notes = cleanText(request.body.notes, 300)

    const payment = await store.group.createPayment({
      id: randomUUID(),
      tripId: trip.id,
      userId: request.user.id,
      travellerId,
      category,
      amountPaise,
      paymentDate,
      paymentMethod,
      notes,
      idempotencyKey: idempotencyKey ?? null,
      now: new Date().toISOString(),
    })

    response.set('Cache-Control', 'no-store')
    return response.status(201).json({
      payment: { ...payment, amountINR: paiseToRupees(payment.amountPaise) },
      group: await buildGroupPayload(store, request.user.id, trip),
    })
  })

  router.patch('/payments/:paymentId', requireAuth, requireTrustedOriginAndCsrf, async (request, response) => {
    const trip = await ensureOwnTrip(request, response, store)
    if (!trip) return undefined
    const { paymentId } = request.params
    if (!UUID_PATTERN.test(paymentId)) {
      return response.status(400).json({ error: 'Payment ID is invalid.' })
    }
    if (!isObjectBody(request.body)) {
      return response.status(400).json({ error: 'Invalid payment update payload.' })
    }

    const existing = await store.group.findPayment(trip.id, request.user.id, paymentId)
    if (!existing) {
      return response.status(404).json({ error: 'Payment record was not found.' })
    }

    const travellerId = request.body.travellerId !== undefined
      ? request.body.travellerId
      : existing.travellerId
    if (typeof travellerId !== 'string' || !(await store.group.findTraveller(trip.id, request.user.id, travellerId))) {
      return response.status(400).json({ error: 'Select a valid traveller on this trip.' })
    }

    const amountPaise = request.body.amountINR !== undefined
      ? rupeesToPaise(request.body.amountINR)
      : existing.amountPaise
    if (!Number.isSafeInteger(amountPaise) || amountPaise <= 0 || amountPaise > TRIP_LIMITS.MAX_PAYMENT_INR * 100) {
      return response.status(400).json({
        error: `Payment amount must be between ₹0.01 and ₹${TRIP_LIMITS.MAX_PAYMENT_INR.toLocaleString('en-IN')}.`,
      })
    }

    const paymentDate = request.body.paymentDate !== undefined
      ? request.body.paymentDate
      : existing.paymentDate
    if (!isValidDate(paymentDate)) {
      return response.status(400).json({ error: 'Enter a valid payment date (YYYY-MM-DD).' })
    }

    const paymentMethod = request.body.paymentMethod !== undefined
      ? (cleanText(request.body.paymentMethod, 40) || existing.paymentMethod)
      : existing.paymentMethod
    const category = request.body.category !== undefined
      ? (request.body.category ? cleanText(request.body.category, 60) || null : null)
      : existing.category
    if (category !== null && !isSafeCategoryName(category)) {
      return response.status(400).json({ error: 'Select or enter a valid payment category.' })
    }
    const notes = request.body.notes !== undefined ? cleanText(request.body.notes, 300) : existing.notes

    const payment = await store.group.updatePayment({
      id: paymentId,
      tripId: trip.id,
      userId: request.user.id,
      travellerId,
      category,
      amountPaise,
      paymentDate,
      paymentMethod,
      notes,
      now: new Date().toISOString(),
    })

    response.set('Cache-Control', 'no-store')
    return response.json({
      payment: { ...payment, amountINR: paiseToRupees(payment.amountPaise) },
      group: await buildGroupPayload(store, request.user.id, trip),
    })
  })

  router.delete('/payments/:paymentId', requireAuth, requireTrustedOriginAndCsrf, async (request, response) => {
    const trip = await ensureOwnTrip(request, response, store)
    if (!trip) return undefined
    const { paymentId } = request.params
    if (!UUID_PATTERN.test(paymentId)) {
      return response.status(400).json({ error: 'Payment ID is invalid.' })
    }

    if (!(await store.group.deletePayment(trip.id, request.user.id, paymentId))) {
      return response.status(404).json({ error: 'Payment record was not found.' })
    }

    response.set('Cache-Control', 'no-store')
    return response.json({
      deleted: true,
      group: await buildGroupPayload(store, request.user.id, trip),
    })
  })

  return router
}
