import cookieParser from 'cookie-parser'
import cors from 'cors'
import express from 'express'
import { existsSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createRequireAuth } from './authMiddleware.js'
import { createAuthRouter, createRequireTrustedOriginAndCsrf } from './routes/auth.js'
import { createAssistantRouter } from './routes/assistant.js'
import { createItineraryRouter } from './routes/itinerary.js'
import { createGroupRouter } from './routes/group.js'
import { createTripsRouter } from './routes/trips.js'

const __dirname = dirname(fileURLToPath(import.meta.url))
export const defaultDistDir = resolve(__dirname, '..', 'dist')

export const createApp = ({
  store,
  jwtSecret = process.env.JWT_SECRET,
  frontendOrigin = process.env.FRONTEND_ORIGIN || 'http://localhost:5173',
  nodeEnvironment = process.env.NODE_ENV || 'development',
  cookieSameSite = process.env.COOKIE_SAME_SITE || 'lax',
  geminiClient,
  geminiApiKey = process.env.GEMINI_API_KEY,
  geminiModel,
  geminiRecommendationFallbackModel,
  geminiItineraryModel,
  geminiItineraryFallbackModel,
  assistantGeminiClient,
  assistantGeminiApiKey = geminiApiKey,
  assistantGeminiModel,
  assistantGeminiFallbackModel,
  assistantRateLimit,
  assistantGeminiRetrySleep,
  assistantGeminiRetryRandom,
  staticDistDir = defaultDistDir,
  serveStatic = nodeEnvironment === 'production',
}) => {
  if (!['lax', 'strict', 'none'].includes(cookieSameSite)) {
    throw new Error('COOKIE_SAME_SITE must be lax, strict, or none.')
  }

  const secureCookies = nodeEnvironment === 'production'
  if (cookieSameSite === 'none' && !secureCookies) {
    throw new Error('SameSite=None cookies require HTTPS in production.')
  }

  const cookiePolicy = {
    secure: secureCookies,
    sameSite: cookieSameSite,
  }
  const authConfigured = typeof jwtSecret === 'string'
    && Buffer.byteLength(jwtSecret, 'utf8') >= 32
    && Boolean(store)
  const requireAuth = createRequireAuth({ store, jwtSecret })
  const requireTrustedOriginAndCsrf = createRequireTrustedOriginAndCsrf({
    frontendOrigin,
    jwtSecret,
  })
  const app = express()
  const itineraryRouter = createItineraryRouter({
    store,
    geminiClient,
    geminiApiKey,
    geminiModel,
    geminiRecommendationFallbackModel,
    geminiItineraryModel,
    geminiItineraryFallbackModel,
  })
  const assistantRouter = createAssistantRouter({
    store,
    geminiClient: assistantGeminiClient,
    geminiApiKey: assistantGeminiApiKey,
    geminiModel: assistantGeminiModel,
    geminiFallbackModel: assistantGeminiFallbackModel,
    rateLimit: assistantRateLimit,
    sleepGeminiRetry: assistantGeminiRetrySleep,
    randomGeminiRetry: assistantGeminiRetryRandom,
  })
  const tripsRouter = createTripsRouter({
    store,
    requireAuth,
    requireTrustedOriginAndCsrf,
  })
  const groupRouter = createGroupRouter({
    store,
    requireAuth,
    requireTrustedOriginAndCsrf,
  })

  app.disable('x-powered-by')
  if (nodeEnvironment === 'production') {
    app.set('trust proxy', 1)
  }
  app.use((_request, response, next) => {
    response.setHeader('X-Content-Type-Options', 'nosniff')
    response.setHeader('X-Frame-Options', 'DENY')
    response.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin')
    next()
  })
  app.use(cors({
    origin: frontendOrigin,
    credentials: true,
    allowedHeaders: ['Content-Type', 'X-CSRF-Token', 'Idempotency-Key'],
    methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
  }))
  app.use(cookieParser())
  app.use(express.json({ limit: '32kb' }))

  app.get('/api/health', (_request, response) => {
    response.json({ status: 'ok', database: store?.dialect || 'sqlite' })
  })

  app.use('/api/auth', createAuthRouter({
    store,
    jwtSecret,
    frontendOrigin,
    cookiePolicy,
  }))

  app.use('/api/assistant', (_request, response, next) => {
    if (!authConfigured) {
      return response.status(503).json({
        error: 'Authentication is not configured. Set a strong JWT_SECRET in the server environment.',
      })
    }
    return next()
  }, requireAuth, requireTrustedOriginAndCsrf, assistantRouter)

  app.use('/api/trips/:tripId/group', (_request, response, next) => {
    if (!authConfigured) {
      return response.status(503).json({
        error: 'Authentication is not configured. Set a strong JWT_SECRET in the server environment.',
      })
    }
    return next()
  }, groupRouter)

  app.use('/api/trips', (_request, response, next) => {
    if (!authConfigured) {
      return response.status(503).json({
        error: 'Authentication is not configured. Set a strong JWT_SECRET in the server environment.',
      })
    }
    return next()
  }, tripsRouter)

  const itineraryRateBuckets = new Map()
  const ITINERARY_RATE_LIMIT = 30
  const ITINERARY_RATE_WINDOW_MS = 60_000
  const checkItineraryRateLimit = (request, response, next) => {
    if (request.method !== 'POST') return next()
    const key = request.user?.id ? `u:${request.user.id}` : `ip:${request.ip || 'unknown'}`
    const now = Date.now()
    const recent = (itineraryRateBuckets.get(key) ?? []).filter((ts) => now - ts < ITINERARY_RATE_WINDOW_MS)
    if (recent.length >= ITINERARY_RATE_LIMIT) {
      const retryAfterSec = Math.max(1, Math.ceil((ITINERARY_RATE_WINDOW_MS - (now - recent[0])) / 1000))
      response.setHeader('Retry-After', String(retryAfterSec))
      return response.status(429).json({
        error: 'Too many planning requests. Please wait a moment and try again.',
      })
    }
    recent.push(now)
    itineraryRateBuckets.set(key, recent)
    return next()
  }

  app.use('/api/itinerary', (request, response, next) => {
    const startedAt = Date.now()

    response.once('finish', () => {
      console.info(
        `API ${request.method} ${request.baseUrl}${request.path} ${response.statusCode} response_time_ms=${Date.now() - startedAt}`,
      )
    })

    next()
  }, checkItineraryRateLimit, (request, response, next) => {
    const mode = request.body?.mode ?? 'itinerary'
    if (request.method !== 'POST' || mode !== 'itinerary') {
      return next()
    }

    if (!authConfigured) {
      return response.status(503).json({
        error: 'Authentication is not configured. Set a strong JWT_SECRET in the server environment.',
      })
    }

    return requireAuth(request, response, () => (
      requireTrustedOriginAndCsrf(request, response, next)
    ))
  }, itineraryRouter)

  // Preserve JSON 404 responses for unknown /api routes regardless of static hosting state
  app.use('/api', (_request, response) => {
    response.status(404).json({ error: 'API endpoint not found.' })
  })

  // Unified production hosting: serve compiled React app & SPA fallback without touching /api/*
  if (serveStatic && staticDistDir) {
    const resolvedDist = resolve(staticDistDir)
    const indexHtml = resolve(resolvedDist, 'index.html')
    if (existsSync(indexHtml)) {
      app.use(express.static(resolvedDist, { index: false }))
      app.get(/^(?!\/api(?:\/|$)).*/, (_request, response) => {
        response.sendFile(indexHtml)
      })
    } else {
      console.warn(`Static frontend build not found at ${indexHtml}; SPA fallback disabled.`)
    }
  }

  app.use((error, _request, response, _next) => {
    if (error.type === 'entity.parse.failed') {
      return response.status(400).json({ error: 'Request body must contain valid JSON.' })
    }

    if (error.type === 'entity.too.large') {
      return response.status(413).json({ error: 'Request body is too large.' })
    }

    console.error(
      'Unhandled server error:',
      error instanceof Error ? error.message : 'Unknown error',
    )
    return response.status(500).json({ error: 'An unexpected server error occurred.' })
  })

  return app
}
