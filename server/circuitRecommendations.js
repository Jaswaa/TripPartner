import {
  canonicalDestinationKey,
  CURATED_CIRCUITS,
  dedupeDestinations,
  discoverStateDynamicCircuits,
  evaluateCircuitFeasibility,
  findNearbyDestinationNames,
  getCanonicalDestinationName,
  getDestinationGeo,
} from '../shared/circuitPlanner.js'
import { normalizeIndiaState } from '../shared/indianLocations.js'

const RATING_WEIGHT = {
  comfortable: 0,
  travel_intensive: 1,
  not_recommended: 2,
}

export const CIRCUIT_RANKING_SCHEMA = {
  type: 'object',
  properties: {
    circuits: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          name: { type: 'string' },
          suitabilityReason: { type: 'string' },
        },
        required: ['id', 'name', 'suitabilityReason'],
      },
    },
  },
  required: ['circuits'],
}

const dedupeCandidates = (candidates, { preserveOrder = false } = {}) => {
  const seen = new Set()
  return candidates.filter((candidate) => {
    const keys = candidate.destinations.map(canonicalDestinationKey)
    const sig = preserveOrder ? keys.join('|') : [...keys].sort().join('|')
    if (!sig || seen.has(sig)) return false
    seen.add(sig)
    return true
  })
}

export const buildCandidateCircuits = ({
  approach = 'ai_suggested',
  departureLocation = '',
  selectedState = '',
  allowInterstate = false,
  primaryDestination = '',
  customDestinations = [],
  travellers = 2,
  days = 3,
  budgetPerPersonINR = 0,
  durationBasis = 'total_including_travel',
}) => {
  const normalizedState = normalizeIndiaState(selectedState)
  const primaryCanonical = getCanonicalDestinationName(primaryDestination)
  const primaryKey = canonicalDestinationKey(primaryCanonical)
  const primaryGeo = primaryCanonical ? getDestinationGeo(primaryCanonical) : null
  const effectiveState = normalizedState || primaryGeo?.state || ''

  let rawCandidates = []

  if (approach === 'custom') {
    const { unique, duplicates } = dedupeDestinations(customDestinations)
    if (unique.length === 0) return []
    const states = [...new Set(unique.map((name) => getDestinationGeo(name)?.state).filter(Boolean))]
    rawCandidates = [{
      id: 'custom-circuit',
      name: `${unique[0]}–${unique[unique.length - 1]} Custom Circuit`,
      destinations: unique,
      states,
      summary: `Your custom ${unique.length}-destination sequence${duplicates.length ? ` (duplicate ${duplicates.join(', ')} removed)` : ''}.`,
      isCustom: true,
    }]

    const customEval = evaluateCircuitFeasibility({
      destinations: unique,
      departureLocation,
      days,
      travellers,
      budgetPerPersonINR,
      durationBasis,
    })
    if (customEval.rating === 'not_recommended' && unique.length >= 3) {
      const trimmed = unique.slice(0, unique.length - 1)
      rawCandidates.push({
        id: 'custom-trimmed-alternative',
        name: `Shorter Alternative (${trimmed[0]} & ${trimmed[trimmed.length - 1]})`,
        destinations: trimmed,
        states: [...new Set(trimmed.map((n) => getDestinationGeo(n)?.state).filter(Boolean))],
        summary: `Removing ${unique[unique.length - 1]} keeps travel lighter for ${days} ${days === 1 ? 'day' : 'days'}.`,
        isAlternative: true,
      })
    }
  } else if (approach === 'primary_destination' && primaryCanonical) {
    const matchingCurated = CURATED_CIRCUITS.filter((circuit) => {
      const containsPrimary = circuit.destinations.some(
        (d) => canonicalDestinationKey(d) === primaryKey,
      )
      if (!containsPrimary) return false
      if (allowInterstate) return true
      const allowedState = effectiveState || primaryGeo?.state
      return !allowedState || circuit.states.every((s) => s === allowedState)
    })

    const nearby = findNearbyDestinationNames(primaryCanonical, { allowInterstate, maxKmLimit: 240, limit: 6 })
    const dynamicPairs = nearby.map((item, idx) => ({
      id: `dyn-${primaryKey.replace(/[^a-z0-9]/g, '')}-${idx}`,
      name: `${primaryCanonical} & ${item.name}`,
      destinations: [primaryCanonical, item.name],
      states: [...new Set([primaryGeo?.state, item.state].filter(Boolean))],
      summary: (item.leg.approxDistanceKm?.max ?? 999) <= 70
        ? `Stay in ${primaryCanonical} and explore nearby ${item.name} as a relaxed excursion.`
        : `Combine ${primaryCanonical} with nearby ${item.name}.`,
      isDynamic: true,
    }))

    rawCandidates = dedupeCandidates([...matchingCurated, ...dynamicPairs])
  } else {
    // AI-suggested circuits: combine curated circuits + dynamically discovered nearby pairs
    const curatedMatches = CURATED_CIRCUITS.filter((circuit) => {
      if (!effectiveState) return true
      if (allowInterstate) return circuit.states.includes(effectiveState)
      return circuit.states.length === 1 && circuit.states[0] === effectiveState
    })

    const dynamicPairs = effectiveState
      ? discoverStateDynamicCircuits(effectiveState, { allowInterstate, limit: 6 })
      : []

    rawCandidates = dedupeCandidates([...curatedMatches, ...dynamicPairs])
    if (rawCandidates.length === 0) {
      rawCandidates = CURATED_CIRCUITS.filter((circuit) => allowInterstate || !effectiveState || circuit.states.includes(effectiveState))
    }
  }

  return rawCandidates
    .map((candidate) => {
      const feasibility = evaluateCircuitFeasibility({
        destinations: candidate.destinations,
        departureLocation,
        days,
        travellers,
        budgetPerPersonINR,
        durationBasis,
      })
      return {
        id: candidate.id,
        name: candidate.name,
        destinations: feasibility.destinations,
        states: candidate.states,
        destinationCount: feasibility.destinations.length,
        recommendedDurationDays: feasibility.recommendedDaysRange,
        totalTripDaysIncludingTravel: feasibility.totalTripDaysIncludingTravel,
        estimatedBudgetPerPersonINR: feasibility.estimatedBudgetPerPersonINR,
        estimatedTotalBudgetINR: feasibility.estimatedTotalBudgetINR,
        budgetBreakdown: feasibility.budgetBreakdown,
        travelIntensity: feasibility.label,
        feasibilityRating: feasibility.rating,
        isBaseStay: feasibility.isBaseStay,
        overnightTravelAssumed: feasibility.overnightTravelAssumed,
        summary: candidate.summary,
        feasibility,
        isCustom: Boolean(candidate.isCustom),
        isAlternative: Boolean(candidate.isAlternative),
        isDynamic: Boolean(candidate.isDynamic),
      }
    })
    .sort((a, b) => {
      if (a.isCustom !== b.isCustom) return a.isCustom ? -1 : 1
      const ratingDiff = RATING_WEIGHT[a.feasibilityRating] - RATING_WEIGHT[b.feasibilityRating]
      if (ratingDiff !== 0) return ratingDiff
      const budgetGapA = budgetPerPersonINR > 0 ? Math.max(0, a.estimatedBudgetPerPersonINR - budgetPerPersonINR) : 0
      const budgetGapB = budgetPerPersonINR > 0 ? Math.max(0, b.estimatedBudgetPerPersonINR - budgetPerPersonINR) : 0
      if (budgetGapA !== budgetGapB) return budgetGapA - budgetGapB
      if (a.isBaseStay !== b.isBaseStay) return a.isBaseStay ? -1 : 1
      const dayGapA = Math.abs(a.recommendedDurationDays.min - days)
      const dayGapB = Math.abs(b.recommendedDurationDays.min - days)
      if (dayGapA !== dayGapB) return dayGapA - dayGapB
      return a.feasibility.estimatedDaytimeTravelHours - b.feasibility.estimatedDaytimeTravelHours
    })
    .slice(0, 12)
}

export const groupCircuitSections = (circuits = []) => {
  const bestMatches = circuits.filter((c) => c.feasibilityRating === 'comfortable')
  const travelIntensive = circuits.filter((c) => c.feasibilityRating === 'travel_intensive')
  const alternatives = circuits.filter((c) => c.feasibilityRating === 'not_recommended')
  return {
    bestMatches,
    travelIntensive,
    alternatives,
    hasFeasibleMultiDestination: bestMatches.length > 0 || travelIntensive.length > 0,
  }
}

export const buildCircuitRankingPrompt = ({
  departureLocation,
  days,
  travellers,
  budgetPerPersonINR,
  allowInterstate,
  candidates,
}) => [
  'Rank and briefly describe these pre-evaluated multi-destination Indian travel circuits.',
  'Do NOT invent, remove, or rename destinations, or invent distances, fares, or travel times.',
  'Do NOT override the provided travelIntensity / feasibility rating.',
  'Keep each suitabilityReason concise (max 22 words), practical, and honest about travel pace.',
  `Trip: ${JSON.stringify({
    departureLocation,
    days,
    travellers,
    budgetPerPersonINR: Math.round(budgetPerPersonINR),
    allowInterstate,
  })}`,
  `Candidates: ${JSON.stringify(candidates.map((c) => ({
    id: c.id,
    name: c.name,
    destinations: c.destinations,
    travelIntensity: c.travelIntensity,
    isBaseStay: c.isBaseStay,
    recommendedDays: c.recommendedDurationDays,
    estimatedBudgetPerPersonINR: c.estimatedBudgetPerPersonINR,
  })))}`,
].join('\n\n')
