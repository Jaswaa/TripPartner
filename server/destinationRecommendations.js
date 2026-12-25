import { getRouteEstimate } from './destinationCatalogue.js'

const recommendationCategories = new Set([
  'hill_station',
  'beach',
  'nature',
  'wildlife',
  'heritage',
  'pilgrimage',
  'adventure',
  'major_tourist_city',
])

const recommendationSchema = {
  type: 'object',
  properties: {
    recommendations: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          name: { type: 'string' },
          description: { type: 'string' },
          whyRecommended: { type: 'string' },
          budgetFit: { type: 'string', enum: ['good', 'possible', 'stretch', 'unknown'] },
        },
        required: ['name', 'description', 'whyRecommended', 'budgetFit'],
      },
    },
  },
  required: ['recommendations'],
}

const normalizeName = (value) => String(value ?? '')
  .normalize('NFKC')
  .replace(/\s*\([^)]*\)/g, ' ')
  .toLocaleLowerCase('en-IN')
  .replace(/[^a-z0-9]+/g, ' ')
  .trim()

const validText = (value) => (
  typeof value === 'string' && value.trim()
    ? value.trim().slice(0, 240)
    : ''
)

const getDurationDifference = (candidate, days) => {
  const { min, max } = candidate.recommendedDurationDays
  if (days < min) return min - days
  if (days > max) return days - max
  return 0
}

const getFallbackReason = (candidate, days, routeEstimate) => {
  const { min, max } = candidate.recommendedDurationDays
  const typicalDuration = min === max ? `${min} day` : `${min}–${max} days`
  const highlights = candidate.highlights.slice(0, 2).join(' and ')
  const durationFit = getDurationDifference(candidate, days) === 0
    ? `It fits a ${days}-day trip well`
    : `It usually needs ${typicalDuration}, compared with your ${days}-day trip`
  const routeNote = routeEstimate
    ? `; the listed one-way road estimate is ${routeEstimate.travelTimeHours.min}–${routeEstimate.travelTimeHours.max} hours`
    : ''

  return `${durationFit}${routeNote}. Highlights include ${highlights}.`
}

const getRouteBurden = (candidate, departureLocation, days) => {
  const estimate = getRouteEstimate(candidate, departureLocation)
  return estimate
    ? estimate.travelTimeHours.max / Math.max(days, 1)
    : null
}

const cityAliasMap = new Map([
  ['bangalore', 'bengaluru'],
  ['bengaluru', 'bengaluru'],
  ['madras', 'chennai'],
  ['chennai', 'chennai'],
  ['bombay', 'mumbai'],
  ['mumbai', 'mumbai'],
  ['calcutta', 'kolkata'],
  ['kolkata', 'kolkata'],
  ['cochin', 'kochi'],
  ['kochi', 'kochi'],
  ['pondicherry', 'puducherry'],
  ['puducherry', 'puducherry'],
  ['mysore', 'mysuru'],
  ['mysuru', 'mysuru'],
  ['chikkamagaluru', 'chikmagalur'],
  ['chikmagalur', 'chikmagalur'],
  ['kodagu', 'coorg'],
  ['coorg', 'coorg'],
  ['udhagamandalam', 'ooty'],
  ['ooty', 'ooty'],
  ['alappuzha', 'alleppey'],
  ['alleppey', 'alleppey'],
  ['vizag', 'visakhapatnam'],
  ['visakhapatnam', 'visakhapatnam'],
  ['trivandrum', 'thiruvananthapuram'],
  ['thiruvananthapuram', 'thiruvananthapuram'],
  ['trichy', 'tiruchirappalli'],
  ['tiruchirappalli', 'tiruchirappalli'],
  ['gurgaon', 'gurugram'],
  ['gurugram', 'gurugram'],
])

const canonicalCityKey = (value) => {
  const primary = String(value ?? '').split(/[,;]/, 1)[0]
  const normalized = normalizeName(primary)
  return cityAliasMap.get(normalized) ?? normalized
}

export const excludeBoardingCityFromCandidates = (
  candidates,
  departureLocation,
  { includeBoardingCity = false } = {},
) => {
  if (includeBoardingCity || !departureLocation) {
    return candidates
  }

  const boardingKey = canonicalCityKey(departureLocation)
  if (!boardingKey) {
    return candidates
  }

  return candidates.filter((candidate) => canonicalCityKey(candidate.name) !== boardingKey)
}

export const buildDestinationRecommendationPrompt = ({
  departureLocation,
  selectedState,
  travellers,
  days,
  budget,
  budgetType,
  budgetPerPerson,
  candidates,
}) => [
  'Rank the supplied curated destination candidates for this trip. Do not create, remove, rename, or duplicate candidates.',
  `Use the departure city (${departureLocation}) meaningfully: assess the practical journey burden and usable time at the destination. Do not recommend the boarding city (${departureLocation}) itself unless it is explicitly included in the candidates.`,
  `Prefer destinations whose typical visit duration fits the requested ${days} days, are practical to reach from ${departureLocation}, and fit the budget well. Keep shorter-trip destinations as alternatives when they are still worthwhile; do not reject a destination using a fixed duration rule.`,
  `Consider the group size (${travellers}), total budget (₹${budget}), budget type (${budgetType}), and available budget per person (₹${budgetPerPerson.toFixed(0)}). Estimate budget fit qualitatively; do not invent precise trip costs.`,
  'Use the supplied catalogue highlights and duration ranges as the factual basis for descriptions and reasons. Do not invent attractions, opening hours, exact costs, or exact route times.',
  'Use supplied route estimates only as approximate one-way road ranges, not live traffic or booking information. If no estimate is supplied, do not state a numeric travel time or distance.',
  'Return every supplied candidate exactly once, ordered from best overall fit to least suitable. Keep the description and whyRecommended concise and specific to the trip.',
  `Trip and candidates: ${JSON.stringify({
    departureLocation,
    selectedState,
    travellers,
    durationDays: days,
    budget: {
      amount: budget,
      currency: 'INR',
      type: budgetType,
      amountPerPerson: budgetPerPerson,
    },
    candidates: candidates.map((candidate) => ({
      name: candidate.name,
      state: candidate.state,
      category: candidate.category,
      recommendedDurationDays: candidate.recommendedDurationDays,
      highlights: candidate.highlights,
      routeEstimates: candidate.routeEstimates,
    })),
  })}`,
].join('\n\n')

export const rankDestinationCandidates = ({
  candidates,
  response,
  departureLocation,
  days,
}) => {
  const candidatesByName = new Map(
    candidates.map((candidate) => [normalizeName(candidate.name), candidate]),
  )
  const modelEntries = Array.isArray(response?.recommendations)
    ? response.recommendations
    : []
  const modelRankings = new Map()

  for (const entry of modelEntries) {
    if (!entry || typeof entry.name !== 'string') continue
    const key = normalizeName(entry.name)
    if (candidatesByName.has(key) && !modelRankings.has(key)) {
      modelRankings.set(key, {
        index: modelRankings.size,
        description: validText(entry.description),
        whyRecommended: validText(entry.whyRecommended),
        budgetFit: ['good', 'possible', 'stretch', 'unknown'].includes(entry.budgetFit)
          ? entry.budgetFit
          : 'unknown',
      })
    }
  }

  const recommendations = candidates
    .map((candidate, index) => {
      const modelRanking = modelRankings.get(normalizeName(candidate.name))
      const routeEstimate = getRouteEstimate(candidate, departureLocation)
      return {
        ...candidate,
        routeEstimate,
        description: modelRanking?.description
          || `Explore ${candidate.highlights.slice(0, 2).join(' and ')}.`,
        whyRecommended: modelRanking?.whyRecommended
          || getFallbackReason(candidate, days, routeEstimate),
        budgetFit: modelRanking?.budgetFit ?? 'unknown',
        modelRank: modelRanking?.index ?? Number.MAX_SAFE_INTEGER,
        durationDifference: getDurationDifference(candidate, days),
        routeBurden: getRouteBurden(candidate, departureLocation, days),
        catalogueOrder: index,
      }
    })
    .sort((first, second) => {
      if (first.durationDifference !== second.durationDifference) {
        return first.durationDifference - second.durationDifference
      }

      if (
        first.routeBurden !== null
        && second.routeBurden !== null
        && first.routeBurden !== second.routeBurden
      ) {
        return first.routeBurden - second.routeBurden
      }

      if (first.modelRank !== second.modelRank) {
        return first.modelRank - second.modelRank
      }

      if (first.cataloguePriority !== second.cataloguePriority) {
        return second.cataloguePriority - first.cataloguePriority
      }

      return first.catalogueOrder - second.catalogueOrder
    })
    .map(({
      cataloguePriority: _cataloguePriority,
      modelRank: _modelRank,
      durationDifference: _durationDifference,
      routeBurden: _routeBurden,
      catalogueOrder: _catalogueOrder,
      ...candidate
    }) => candidate)

  return {
    recommendations,
    modelRankingUsed: modelRankings.size > 0,
    modelRankingComplete: modelRankings.size === candidates.length,
  }
}

export const DESTINATION_RECOMMENDATION_SCHEMA = recommendationSchema
export const isKnownDestinationCategory = (category) => recommendationCategories.has(category)
