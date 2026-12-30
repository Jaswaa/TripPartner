export const EXPENSE_CATEGORIES = Object.freeze([
  'Transportation',
  'Accommodation',
  'Food',
  'Sightseeing and entry tickets',
  'Activities',
  'Miscellaneous',
])

export const PAYMENT_METHODS = Object.freeze([
  'UPI',
  'Cash',
  'Bank Transfer',
  'Card',
  'Other',
])

export const rupeesToPaise = (value) => {
  if (typeof value !== 'number' && typeof value !== 'string') {
    return Number.NaN
  }
  if (typeof value === 'string' && value.trim() === '') {
    return Number.NaN
  }
  const num = Number(value)
  if (!Number.isFinite(num) || num < 0) {
    return Number.NaN
  }
  return Math.round(num * 100)
}

export const paiseToRupees = (paise) => {
  const safe = Number(paise) || 0
  return Number((safe / 100).toFixed(2))
}

export const formatPaiseINR = (paise) => {
  const rupees = paiseToRupees(paise)
  const hasDecimals = Math.abs(paise % 100) !== 0
  return `₹${rupees.toLocaleString('en-IN', {
    minimumFractionDigits: hasDecimals ? 2 : 0,
    maximumFractionDigits: hasDecimals ? 2 : 0,
  })}`
}

/**
 * Distributes `totalPaise` evenly across `count` items using integer paise.
 * Any remainder (0..count-1 paise) is added +1 paise to the first entries so
 * the returned shares ALWAYS sum strictly to `totalPaise`.
 */
export const splitEqualPaise = (totalPaise, count) => {
  const total = Math.round(Number(totalPaise))
  if (!Number.isSafeInteger(total) || total < 0 || !Number.isInteger(count) || count < 1) {
    return []
  }

  const base = Math.floor(total / count)
  const remainder = total - (base * count)
  return Array.from({ length: count }, (_, index) => base + (index < remainder ? 1 : 0))
}

/**
 * Computes and validates allocated shares (in integer paise) for an expense.
 * Returns `{ shares: [{ travellerId, sharePaise }] }` or `{ error: string }`.
 */
export const computeExpenseShares = ({
  amountPaise,
  splitType,
  activeTravellerIds = [],
  validTravellerIds = [],
  selectedTravellerIds = [],
  customShares = [],
}) => {
  if (!Number.isSafeInteger(amountPaise) || amountPaise <= 0) {
    return { error: 'Expense amount must be greater than ₹0.' }
  }

  const validSet = new Set(validTravellerIds)

  if (splitType === 'equal') {
    const targets = [...new Set(activeTravellerIds.filter((id) => validSet.has(id)))]
    if (targets.length === 0) {
      return { error: 'Add at least one active traveller before splitting equally.' }
    }
    const amounts = splitEqualPaise(amountPaise, targets.length)
    return {
      shares: targets.map((travellerId, index) => ({
        travellerId,
        sharePaise: amounts[index],
      })),
    }
  }

  if (splitType === 'selected') {
    const targets = [...new Set(selectedTravellerIds)]
    if (targets.length === 0) {
      return { error: 'Select at least one traveller for this expense.' }
    }
    if (targets.some((id) => !validSet.has(id))) {
      return { error: 'One or more selected travellers do not belong to this trip.' }
    }
    const amounts = splitEqualPaise(amountPaise, targets.length)
    return {
      shares: targets.map((travellerId, index) => ({
        travellerId,
        sharePaise: amounts[index],
      })),
    }
  }

  if (splitType === 'custom') {
    if (!Array.isArray(customShares) || customShares.length === 0) {
      return { error: 'Provide custom share amounts for at least one traveller.' }
    }

    const seen = new Set()
    const shares = []
    let sum = 0

    for (const entry of customShares) {
      const travellerId = entry?.travellerId
      if (typeof travellerId !== 'string' || !validSet.has(travellerId)) {
        return { error: 'Custom split includes an invalid traveller.' }
      }
      if (seen.has(travellerId)) {
        return { error: 'Each traveller can only appear once in a custom split.' }
      }
      seen.add(travellerId)

      const sharePaise = Number.isInteger(entry.sharePaise)
        ? entry.sharePaise
        : rupeesToPaise(entry.amountINR)
      if (!Number.isSafeInteger(sharePaise) || sharePaise < 0) {
        return { error: 'Custom share amounts must be non-negative numbers.' }
      }

      sum += sharePaise
      shares.push({ travellerId, sharePaise })
    }

    if (sum !== amountPaise) {
      return {
        error: `Allocated shares (${formatPaiseINR(sum)}) must equal the total expense (${formatPaiseINR(amountPaise)}).`,
      }
    }

    return { shares }
  }

  return { error: 'Split type must be "equal", "selected", or "custom".' }
}

export const getPaymentStatus = (owedPaise, paidPaise) => {
  const owed = Number(owedPaise) || 0
  const paid = Number(paidPaise) || 0
  if (owed === 0 && paid === 0) return 'no_dues'
  if (paid > owed) return 'overpaid'
  if (owed > 0 && paid === owed) return 'paid'
  if (paid > 0 && paid < owed) return 'partial'
  return 'pending'
}

export const categorizeItineraryActivity = (activity = {}) => {
  const text = `${activity.title ?? ''} ${activity.description ?? ''}`.toLocaleLowerCase('en-IN')
  if (/sleep|overnight|night stay|hotel|homestay|resort|hostel|lodge|check-in|check in|accommodation/.test(text)) {
    return 'Accommodation'
  }
  if (/breakfast|lunch|dinner|meal|food|cafe|restaurant|snacks|tea break|coffee|dining/.test(text)) {
    return 'Food'
  }
  if (/travel|transfer|drive|bus|train|flight|cab|taxi|journey|commute|pickup|drop|ferry|boat ride/.test(text)) {
    return 'Transportation'
  }
  if (/trek|raft|safari|zip|kayak|adventure|cycle|boating|activity|camp|show|workshop|ride|experience/.test(text)) {
    return 'Activities'
  }
  if (/temple|fort|palace|museum|park|garden|lake|falls|waterfall|peak|viewpoint|beach|ghat|church|monument|ruins|cave|sightseeing|entry|ticket|tour|explore|visit/.test(text)) {
    return 'Sightseeing and entry tickets'
  }
  return 'Miscellaneous'
}

/**
 * Extracts category-grouped estimated expenses from an AI-generated itinerary.
 * Never double-counts: sums activity-level estimatedCostGroupINR values cleanly.
 */
export const buildEstimatedExpensesFromItinerary = (itinerary) => {
  const totalsByCategory = new Map()
  const countsByCategory = new Map()
  const days = Array.isArray(itinerary?.days) ? itinerary.days : []

  for (const day of days) {
    for (const activity of Array.isArray(day?.schedule) ? day.schedule : []) {
      const amountPaise = rupeesToPaise(activity?.estimatedCostGroupINR)
      if (!Number.isSafeInteger(amountPaise) || amountPaise <= 0) continue
      const category = categorizeItineraryActivity(activity)
      totalsByCategory.set(category, (totalsByCategory.get(category) ?? 0) + amountPaise)
      countsByCategory.set(category, (countsByCategory.get(category) ?? 0) + 1)
    }
  }

  return [...totalsByCategory.entries()].map(([category, amountPaise]) => {
    const slug = category.toLocaleLowerCase('en-IN').replace(/[^a-z0-9]+/g, '_')
    const count = countsByCategory.get(category) ?? 0
    return {
      sourceKey: `ai_estimate:${slug}`,
      category,
      title: `Estimated ${category}`,
      description: `Imported from AI itinerary (${count} estimated ${count === 1 ? 'item' : 'items'}). Update with actual spend.`,
      amountPaise,
    }
  })
}

export const buildGroupDashboard = ({
  travellers = [],
  expenses = [],
  payments = [],
}) => {
  const activeTravellers = travellers.filter((t) => t.isActive)
  const archivedTravellersCount = travellers.length - activeTravellers.length

  const travellerMap = new Map()
  for (const traveller of travellers) {
    travellerMap.set(traveller.id, {
      travellerId: traveller.id,
      name: traveller.name,
      pickupLocation: traveller.pickupLocation || '',
      pickupTime: traveller.pickupTime || '',
      isActive: Boolean(traveller.isActive),
      owedPaise: 0,
      paidPaise: 0,
      byCategory: Object.create(null),
    })
  }

  const categoryMap = new Map()
  const ensureCategory = (categoryName) => {
    const key = String(categoryName || 'Miscellaneous').trim() || 'Miscellaneous'
    if (!categoryMap.has(key)) {
      categoryMap.set(key, {
        category: key,
        totalExpensePaise: 0,
        totalPaidPaise: 0,
        expenseCount: 0,
        paymentCount: 0,
      })
    }
    return categoryMap.get(key)
  }

  let totalExpensePaise = 0
  for (const expense of expenses) {
    const expPaise = Number(expense.amountPaise) || 0
    totalExpensePaise += expPaise
    const cat = ensureCategory(expense.category)
    cat.totalExpensePaise += expPaise
    cat.expenseCount += 1

    for (const share of Array.isArray(expense.shares) ? expense.shares : []) {
      const sharePaise = Number(share.sharePaise) || 0
      const summary = travellerMap.get(share.travellerId)
      if (!summary) continue
      summary.owedPaise += sharePaise
      if (!Object.hasOwn(summary.byCategory, cat.category)) {
        summary.byCategory[cat.category] = { owedPaise: 0, paidPaise: 0 }
      }
      summary.byCategory[cat.category].owedPaise += sharePaise
    }
  }

  let totalCollectedPaise = 0
  let unallocatedPaidPaise = 0
  for (const payment of payments) {
    const payPaise = Number(payment.amountPaise) || 0
    totalCollectedPaise += payPaise
    const summary = travellerMap.get(payment.travellerId)
    if (summary) {
      summary.paidPaise += payPaise
    }

    if (payment.category) {
      const cat = ensureCategory(payment.category)
      cat.totalPaidPaise += payPaise
      cat.paymentCount += 1
      if (summary) {
        if (!Object.hasOwn(summary.byCategory, cat.category)) {
          summary.byCategory[cat.category] = { owedPaise: 0, paidPaise: 0 }
        }
        summary.byCategory[cat.category].paidPaise += payPaise
      }
    } else {
      unallocatedPaidPaise += payPaise
    }
  }

  let totalPendingPaise = 0
  let totalOverpaidPaise = 0

  const travellerSummaries = [...travellerMap.values()].map((entry) => {
    const remainingPaise = Math.max(0, entry.owedPaise - entry.paidPaise)
    const overpaidPaise = Math.max(0, entry.paidPaise - entry.owedPaise)
    totalPendingPaise += remainingPaise
    totalOverpaidPaise += overpaidPaise

    const byCategory = Object.fromEntries(
      Object.entries(entry.byCategory).map(([category, vals]) => [
        category,
        {
          owedPaise: vals.owedPaise,
          owedINR: paiseToRupees(vals.owedPaise),
          paidPaise: vals.paidPaise,
          paidINR: paiseToRupees(vals.paidPaise),
          remainingPaise: Math.max(0, vals.owedPaise - vals.paidPaise),
          overpaidPaise: Math.max(0, vals.paidPaise - vals.owedPaise),
          status: getPaymentStatus(vals.owedPaise, vals.paidPaise),
        },
      ]),
    )

    return {
      travellerId: entry.travellerId,
      name: entry.name,
      pickupLocation: entry.pickupLocation,
      pickupTime: entry.pickupTime,
      isActive: entry.isActive,
      owedPaise: entry.owedPaise,
      owedINR: paiseToRupees(entry.owedPaise),
      paidPaise: entry.paidPaise,
      paidINR: paiseToRupees(entry.paidPaise),
      remainingPaise,
      remainingINR: paiseToRupees(remainingPaise),
      overpaidPaise,
      overpaidINR: paiseToRupees(overpaidPaise),
      status: getPaymentStatus(entry.owedPaise, entry.paidPaise),
      byCategory,
    }
  })

  const categoryBreakdown = [...categoryMap.values()]
    .sort((a, b) => b.totalExpensePaise - a.totalExpensePaise)
    .map((cat) => {
      const remainingPaise = Math.max(0, cat.totalExpensePaise - cat.totalPaidPaise)
      const overpaidPaise = Math.max(0, cat.totalPaidPaise - cat.totalExpensePaise)
      return {
        ...cat,
        totalExpenseINR: paiseToRupees(cat.totalExpensePaise),
        totalPaidINR: paiseToRupees(cat.totalPaidPaise),
        remainingPaise,
        remainingINR: paiseToRupees(remainingPaise),
        overpaidPaise,
        overpaidINR: paiseToRupees(overpaidPaise),
        status: getPaymentStatus(cat.totalExpensePaise, cat.totalPaidPaise),
      }
    })

  const equalSplitPerPersonPaise = activeTravellers.length > 0
    ? Math.round(totalExpensePaise / activeTravellers.length)
    : 0
  const netBalanceRemainingPaise = Math.max(0, totalExpensePaise - totalCollectedPaise)
  const collectionPercent = totalExpensePaise > 0
    ? Math.min(100, Math.round((totalCollectedPaise / totalExpensePaise) * 100))
    : (totalCollectedPaise > 0 ? 100 : 0)

  return {
    totalTravellers: activeTravellers.length,
    archivedTravellersCount,
    totalExpensePaise,
    totalExpenseINR: paiseToRupees(totalExpensePaise),
    equalSplitPerPersonPaise,
    equalSplitPerPersonINR: paiseToRupees(equalSplitPerPersonPaise),
    totalCollectedPaise,
    totalCollectedINR: paiseToRupees(totalCollectedPaise),
    unallocatedPaidPaise,
    unallocatedPaidINR: paiseToRupees(unallocatedPaidPaise),
    totalPendingPaise: Math.max(totalPendingPaise, netBalanceRemainingPaise),
    totalPendingINR: paiseToRupees(Math.max(totalPendingPaise, netBalanceRemainingPaise)),
    totalOverpaidPaise,
    totalOverpaidINR: paiseToRupees(totalOverpaidPaise),
    collectionPercent,
    travellerSummaries,
    categoryBreakdown,
  }
}
