import assert from 'node:assert/strict'
import { once } from 'node:events'
import test from 'node:test'
import { createApp } from './app.js'
import {
  DESTINATION_CATALOGUE,
  getDestinationsForState,
  getRouteEstimate,
} from './destinationCatalogue.js'
import {
  buildDestinationRecommendationPrompt,
  isKnownDestinationCategory,
  rankDestinationCandidates,
} from './destinationRecommendations.js'
import { createSqliteStore } from './db/sqlite.js'
import { INDIAN_STATES } from '../shared/indianLocations.js'

const FRONTEND_ORIGIN = 'http://localhost:5173'
const JWT_SECRET = 'test-secret-with-at-least-thirty-two-bytes'

const startServer = async (context, {
  geminiClient,
  geminiApiKey = 'test-api-key',
  geminiModel = 'gemini-helium',
  geminiRecommendationFallbackModel = 'gemini-3.5-flash-lite',
} = {}) => {
  const store = createSqliteStore({ databasePath: ':memory:' })
  const app = createApp({
    store,
    jwtSecret: JWT_SECRET,
    frontendOrigin: FRONTEND_ORIGIN,
    nodeEnvironment: 'test',
    cookieSameSite: 'lax',
    geminiClient,
    geminiApiKey,
    geminiModel,
    geminiRecommendationFallbackModel,
  })
  const server = app.listen(0)
  await once(server, 'listening')
  const { port } = server.address()

  context.after(async () => {
    await new Promise((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve())
    })
    store.close()
  })

  return `http://127.0.0.1:${port}`
}

const getAuthHeaders = async (url, { authenticated = true } = {}) => {
  const csrfRes = await fetch(`${url}/api/auth/csrf`, {
    headers: { Origin: FRONTEND_ORIGIN },
  })
  const csrfJson = await csrfRes.json()
  let cookie = csrfRes.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ')
  let csrfToken = csrfJson.csrfToken

  if (authenticated) {
    const regRes = await fetch(`${url}/api/auth/register`, {
      method: 'POST',
      headers: {
        Origin: FRONTEND_ORIGIN,
        Cookie: cookie,
        'X-CSRF-Token': csrfToken,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        name: 'Discovery User',
        email: `discovery-${Math.random().toString(36).slice(2, 10)}@example.invalid`,
        password: 'StrongPassword#2026',
      }),
    })
    assert.equal(regRes.status, 201)
    const regJson = await regRes.json()
    cookie = regRes.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ') || cookie
    csrfToken = regJson.csrfToken || csrfToken
  }

  return {
    Origin: FRONTEND_ORIGIN,
    Cookie: cookie,
    'X-CSRF-Token': csrfToken,
    'Content-Type': 'application/json',
  }
}

const requestRecommendations = async (url, overrides = {}, { authenticated = true } = {}) => {
  const headers = await getAuthHeaders(url, { authenticated })
  return fetch(`${url}/api/itinerary`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      mode: 'recommendations',
      departureLocation: 'Chennai',
      selectedState: 'Tamil Nadu',
      travellers: 5,
      days: 3,
      budget: 60_000,
      budgetType: 'person',
      ...overrides,
    }),
  })
}

test('curated catalogue includes recognized destinations for every Indian state and union territory', () => {
  for (const state of INDIAN_STATES) {
    const candidates = getDestinationsForState(state)
    assert.ok(candidates.length > 0, `${state} should have curated destinations`)
    assert.ok(candidates.every((candidate) => candidate.state === state))
    assert.ok(candidates.every((candidate) => isKnownDestinationCategory(candidate.category)))
    assert.equal(new Set(candidates.map((candidate) => candidate.name)).size, candidates.length)
  }

  assert.equal(DESTINATION_CATALOGUE.length > 200, true)
})

test('Tamil Nadu and Karnataka include important destinations and duration data', () => {
  const tamilNaduNames = new Set(getDestinationsForState('Tamil Nadu').map(({ name }) => name))
  for (const name of [
    'Ooty',
    'Kodaikanal',
    'Yercaud',
    'Coonoor',
    'Kanyakumari',
    'Rameswaram',
    'Madurai',
    'Thanjavur',
    'Mahabalipuram',
    'Valparai',
    'Yelagiri',
  ]) {
    assert.ok(tamilNaduNames.has(name), `${name} should be catalogued`)
  }

  const karnatakaNames = new Set(getDestinationsForState('Karnataka').map(({ name }) => name))
  for (const name of ['Coorg', 'Chikmagalur', 'Hampi', 'Gokarna', 'Mysuru', 'Udupi', 'Sakleshpur', 'Dandeli']) {
    assert.ok(karnatakaNames.has(name), `${name} should be catalogued`)
  }

  const ooty = getDestinationsForState('Tamil Nadu').find(({ name }) => name === 'Ooty')
  assert.deepEqual(ooty.recommendedDurationDays, { min: 2, max: 3 })
  assert.ok(ooty.highlights.length > 0)
})

test('ranking keeps curated destinations, favors duration fit, and rejects model-invented places', () => {
  const candidates = getDestinationsForState('Tamil Nadu')
  const result = rankDestinationCandidates({
    candidates,
    departureLocation: 'Chennai',
    days: 3,
    response: {
      recommendations: [
        {
          name: 'Mahabalipuram',
          description: 'A coastal heritage visit.',
          whyRecommended: 'It is an easy short break.',
          budgetFit: 'good',
        },
        {
          name: 'Ooty',
          description: 'Nilgiri hills and gardens.',
          whyRecommended: 'It offers enough variety for three days.',
          budgetFit: 'possible',
        },
        {
          name: 'Yercaud',
          description: 'A relaxed hill-country stay.',
          whyRecommended: 'Its typical stay fits the requested duration.',
          budgetFit: 'good',
        },
        {
          name: 'Invented Destination',
          description: 'Not from the catalogue.',
          whyRecommended: 'Must be ignored.',
          budgetFit: 'good',
        },
      ],
    },
  })
  const names = result.recommendations.map(({ name }) => name)

  assert.equal(result.recommendations.length, candidates.length)
  assert.equal(new Set(names).size, candidates.length)
  assert.ok(names.includes('Ooty'))
  assert.ok(names.includes('Yercaud'))
  assert.ok(names.indexOf('Ooty') < names.indexOf('Mahabalipuram'))
  assert.ok(names.indexOf('Yercaud') < names.indexOf('Mahabalipuram'))
  assert.equal(names.includes('Invented Destination'), false)
  assert.equal(result.modelRankingComplete, false)
  assert.deepEqual(
    getRouteEstimate(candidates.find(({ name }) => name === 'Ooty'), 'Chennai, Tamil Nadu')
      .travelTimeHours,
    { min: 8, max: 11 },
  )
})

test('Gemini prompt receives departure, group, duration, budget, and complete state candidates', () => {
  const candidates = getDestinationsForState('Tamil Nadu')
  const prompt = buildDestinationRecommendationPrompt({
    departureLocation: 'Chennai',
    selectedState: 'Tamil Nadu',
    travellers: 5,
    days: 3,
    budget: 60_000,
    budgetType: 'person',
    budgetPerPerson: 60_000,
    candidates,
  })

  assert.match(prompt, /Chennai/)
  assert.match(prompt, /Tamil Nadu/)
  assert.match(prompt, /"travellers":5/)
  assert.match(prompt, /"durationDays":3/)
  assert.match(prompt, /"amountPerPerson":60000/)
  assert.match(prompt, /"name":"Ooty"/)
  assert.match(prompt, /"name":"Yercaud"/)
  assert.match(prompt, /do not state a numeric travel time or distance/i)
})

test('recommendation endpoint returns all curated candidates and uses Gemini ranking', async (context) => {
  let receivedPrompt = ''
  const geminiClient = {
    interactions: {
      create: async ({ input }) => {
        receivedPrompt = input
        return {
          output_text: JSON.stringify({
            recommendations: [
              {
                name: 'Yercaud',
                description: 'A compact hill retreat.',
                whyRecommended: 'Its typical duration matches three days.',
                budgetFit: 'good',
              },
              {
                name: 'Ooty',
                description: 'A Nilgiri hill destination.',
                whyRecommended: 'Its attractions can fill a relaxed three-day stay.',
                budgetFit: 'possible',
              },
            ],
          }),
        }
      },
    },
  }
  const url = await startServer(context, { geminiClient })
  const response = await requestRecommendations(url)
  const data = await response.json()
  const names = data.recommendations.map(({ name }) => name)

  assert.equal(response.status, 200)
  assert.match(receivedPrompt, /"name":"Ooty"/)
  assert.match(receivedPrompt, /"name":"Yercaud"/)
  assert.equal(data.recommendationSource, 'gemini_ranked_catalogue')
  assert.equal(data.warning, 'AI ranking was incomplete; the remaining curated destinations were added.')
  assert.equal(names.includes('Chennai'), false)
  assert.equal(names.length, getDestinationsForState('Tamil Nadu').length - 1)
  assert.ok(names.includes('Ooty'))
  assert.ok(names.includes('Yercaud'))
  assert.ok(names.indexOf('Yercaud') < names.indexOf('Mahabalipuram'))
  assert.ok(data.recommendations.every(({ description, whyRecommended }) => description && whyRecommended))
})

test('recommendations exclude the boarding city unless explicitly requested', async (context) => {
  const geminiClient = {
    interactions: {
      create: async () => ({
        output_text: JSON.stringify({
          recommendations: [{
            name: 'Chennai',
            description: 'Boarding city.',
            whyRecommended: 'Should be excluded by default.',
            budgetFit: 'good',
          }],
        }),
      }),
    },
  }
  const url = await startServer(context, { geminiClient })

  const defaultRes = await requestRecommendations(url, {
    departureLocation: 'Chennai',
    selectedState: 'Tamil Nadu',
  })
  const defaultData = await defaultRes.json()
  assert.equal(defaultData.recommendations.some(({ name }) => name === 'Chennai'), false)

  const includedRes = await requestRecommendations(url, {
    departureLocation: 'Chennai',
    selectedState: 'Tamil Nadu',
    includeBoardingCity: true,
  })
  const includedData = await includedRes.json()
  assert.equal(includedData.recommendations.some(({ name }) => name === 'Chennai'), true)
})

test('recommendations remain available from the catalogue without a Gemini API key', async (context) => {
  let generationCalls = 0
  const url = await startServer(context, {
    geminiApiKey: '',
    geminiClient: {
      interactions: {
        create: async () => {
          generationCalls += 1
          throw new Error('Gemini must not be called without a key.')
        },
      },
    },
  })
  const response = await requestRecommendations(url, {
    departureLocation: 'Bengaluru',
    selectedState: 'Karnataka',
    days: 3,
  })
  const data = await response.json()
  const names = data.recommendations.map(({ name }) => name)

  assert.equal(response.status, 200)
  assert.equal(generationCalls, 0)
  assert.equal(data.recommendationSource, 'curated_catalogue')
  assert.ok(data.warning)
  assert.ok(names.includes('Coorg'))
  assert.ok(names.includes('Chikmagalur'))
  assert.ok(names.includes('Mysuru'))
})

test('all recommendation model attempts failing still returns the curated catalogue', async (context) => {
  let generationCalls = 0
  const url = await startServer(context, {
    geminiClient: {
      interactions: {
        create: async () => {
          generationCalls += 1
          throw Object.assign(
            new Error('Temporary recommendation service failure.'),
            { status: 503 },
          )
        },
      },
    },
  })
  const response = await requestRecommendations(url)
  const data = await response.json()
  const names = data.recommendations.map(({ name }) => name)

  assert.equal(response.status, 200)
  assert.equal(generationCalls, 3)
  assert.equal(data.recommendationSource, 'curated_catalogue')
  assert.ok(data.warning)
  assert.ok(names.includes('Ooty'))
  assert.ok(names.includes('Yercaud'))
})

test('recommendation 503 retries then uses a supported fallback model', async (context) => {
  const models = []
  const geminiClient = {
    interactions: {
      create: async ({ model }) => {
        models.push(model)
        if (model === 'primary-model') {
          throw Object.assign(new Error('Temporary overload.'), { status: 503 })
        }
        return {
          output_text: JSON.stringify({
            recommendations: [{
              name: 'Ooty',
              description: 'A Nilgiri hill destination.',
              whyRecommended: 'Its typical stay suits this duration.',
              budgetFit: 'possible',
            }],
          }),
        }
      },
    },
  }
  const url = await startServer(context, {
    geminiClient,
    geminiModel: 'primary-model',
    geminiRecommendationFallbackModel: 'fallback-model',
  })
  const response = await requestRecommendations(url)
  const data = await response.json()

  assert.equal(response.status, 200)
  assert.deepEqual(models, ['primary-model', 'primary-model', 'fallback-model'])
  assert.equal(data.recommendationSource, 'gemini_ranked_catalogue')
  assert.equal(data.model, 'fallback-model')
})

test('recommendation 429 retries the primary model and returns the AI ranking', async (context) => {
  const models = []
  const geminiClient = {
    interactions: {
      create: async ({ model }) => {
        models.push(model)
        if (models.length === 1) {
          throw Object.assign(new Error('Rate limited.'), { status: 429 })
        }
        return {
          output_text: JSON.stringify({
            recommendations: [{
              name: 'Ooty',
              description: 'A Nilgiri hill destination.',
              whyRecommended: 'Its typical stay suits this duration.',
              budgetFit: 'possible',
            }],
          }),
        }
      },
    },
  }
  const url = await startServer(context, {
    geminiClient,
    geminiModel: 'primary-model',
    geminiRecommendationFallbackModel: 'fallback-model',
  })
  const response = await requestRecommendations(url)
  const data = await response.json()

  assert.equal(response.status, 200)
  assert.deepEqual(models, ['primary-model', 'primary-model'])
  assert.equal(data.recommendationSource, 'gemini_ranked_catalogue')
  assert.equal(data.model, 'primary-model')
})
