import { randomUUID } from 'node:crypto'
import { Router } from 'express'
import {
  createCsrfToken,
  createRefreshToken,
  hashPassword,
  hashRefreshToken,
  verifyCsrfToken,
  verifyPassword,
} from '../auth/crypto.js'
import {
  issueAccessToken,
  verifyAccessToken,
  ACCESS_TOKEN_TTL_MS,
  REFRESH_TOKEN_TTL_MS,
} from '../auth/tokens.js'
import { createRequireAuth } from '../authMiddleware.js'

const ACCESS_COOKIE = 'trip_access'
const REFRESH_COOKIE = 'trip_refresh'
const CSRF_COOKIE = 'trip_csrf'
const ACCESS_COOKIE_PATH = '/api'
const REFRESH_COOKIE_PATH = '/api/auth'
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const MIN_PASSWORD_LENGTH = 12
const MAX_PASSWORD_LENGTH = 128
const MAX_NAME_LENGTH = 80
const AUTH_RATE_LIMIT_MAX = 25
const AUTH_RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000

const createAuthRateLimiter = ({
  maxRequests = AUTH_RATE_LIMIT_MAX,
  windowMs = AUTH_RATE_LIMIT_WINDOW_MS,
} = {}) => {
  const buckets = new Map()
  let lastCleanup = 0
  return (key, now = Date.now()) => {
    if (now - lastCleanup >= windowMs) {
      for (const [k, timestamps] of buckets) {
        if (timestamps.every((ts) => now - ts >= windowMs)) buckets.delete(k)
      }
      lastCleanup = now
    }
    const recent = (buckets.get(key) ?? []).filter((ts) => now - ts < windowMs)
    if (recent.length >= maxRequests) {
      return Math.max(1, Math.ceil((windowMs - (now - recent[0])) / 1000))
    }
    recent.push(now)
    buckets.set(key, recent)
    return 0
  }
}

export const createRequireTrustedOriginAndCsrf = ({ frontendOrigin, jwtSecret }) => (
  (request, response, next) => {
    if (request.get('origin') !== frontendOrigin) {
      return response.status(403).json({
        error: 'This request origin is not allowed.',
      })
    }

    const cookieToken = request.cookies?.[CSRF_COOKIE]
    const headerToken = request.get('x-csrf-token')
    if (
      typeof cookieToken !== 'string'
      || cookieToken !== headerToken
      || !verifyCsrfToken(cookieToken, jwtSecret)
    ) {
      return response.status(403).json({
        error: 'Your security token is missing or expired. Refresh the page and try again.',
      })
    }

    return next()
  }
)

let dummyPasswordHashPromise

const normalizeEmail = (email) => email.trim().toLocaleLowerCase('en-US')
const publicUser = (user) => ({
  id: user.id,
  name: user.name,
  email: user.email,
  createdAt: user.createdAt,
  updatedAt: user.updatedAt,
})

const isObjectBody = (body) => (
  body && typeof body === 'object' && !Array.isArray(body)
)

const validateCredentials = (body, { includeName = false } = {}) => {
  const errors = {}
  const email = typeof body.email === 'string' ? normalizeEmail(body.email) : ''
  const password = typeof body.password === 'string' ? body.password : ''
  const name = typeof body.name === 'string' ? body.name.trim() : ''

  if (!email || email.length > 254 || !EMAIL_PATTERN.test(email)) {
    errors.email = 'Enter a valid email address.'
  }

  if (
    password.length < MIN_PASSWORD_LENGTH
    || Array.from(password).length > MAX_PASSWORD_LENGTH
  ) {
    errors.password = `Password must be between ${MIN_PASSWORD_LENGTH} and ${MAX_PASSWORD_LENGTH} characters.`
  }

  if (includeName && (!name || Array.from(name).length > MAX_NAME_LENGTH)) {
    errors.name = `Enter a name of 1 to ${MAX_NAME_LENGTH} characters.`
  }

  return { errors, email, password, name }
}

const setCsrfCookie = (response, token, cookiePolicy) => {
  response.cookie(CSRF_COOKIE, token, {
    httpOnly: false,
    secure: cookiePolicy.secure,
    sameSite: cookiePolicy.sameSite,
    path: ACCESS_COOKIE_PATH,
  })
}

const setSessionCookies = (response, { accessToken, refreshToken }, cookiePolicy) => {
  response.cookie(ACCESS_COOKIE, accessToken, {
    httpOnly: true,
    secure: cookiePolicy.secure,
    sameSite: cookiePolicy.sameSite,
    path: ACCESS_COOKIE_PATH,
    maxAge: ACCESS_TOKEN_TTL_MS,
  })
  response.cookie(REFRESH_COOKIE, refreshToken, {
    httpOnly: true,
    secure: cookiePolicy.secure,
    sameSite: cookiePolicy.sameSite,
    path: REFRESH_COOKIE_PATH,
    maxAge: REFRESH_TOKEN_TTL_MS,
  })
}

const clearSessionCookies = (response, cookiePolicy) => {
  response.clearCookie(ACCESS_COOKIE, {
    httpOnly: true,
    secure: cookiePolicy.secure,
    sameSite: cookiePolicy.sameSite,
    path: ACCESS_COOKIE_PATH,
  })
  response.clearCookie(REFRESH_COOKIE, {
    httpOnly: true,
    secure: cookiePolicy.secure,
    sameSite: cookiePolicy.sameSite,
    path: REFRESH_COOKIE_PATH,
  })
}

const isDuplicateEmailError = (error) => (
  error?.code === 'SQLITE_CONSTRAINT_UNIQUE'
  || /UNIQUE constraint failed: users\.email_normalized/i.test(error?.message ?? '')
)

const createSession = async ({ user, jwtSecret }) => {
  const now = new Date()
  const sessionId = randomUUID()
  const refreshToken = createRefreshToken()
  const refreshExpiresAt = new Date(now.getTime() + REFRESH_TOKEN_TTL_MS)
  const accessToken = await issueAccessToken({
    userId: user.id,
    sessionId,
    secret: jwtSecret,
    now: now.getTime(),
  })

  return {
    session: {
      id: sessionId,
      userId: user.id,
      refreshTokenHash: hashRefreshToken(refreshToken),
      createdAt: now.toISOString(),
      expiresAt: refreshExpiresAt.toISOString(),
    },
    tokens: { accessToken, refreshToken },
  }
}

const getDummyPasswordHash = () => {
  if (!dummyPasswordHashPromise) {
    dummyPasswordHashPromise = hashPassword('TripPartner-invalid-account-check')
  }
  return dummyPasswordHashPromise
}

export const createAuthRouter = ({
  store,
  jwtSecret,
  frontendOrigin,
  cookiePolicy,
  authRateLimit,
}) => {
  const router = Router()
  const checkAuthRateLimit = createAuthRateLimiter(authRateLimit)
  const applyAuthRateLimit = (scope) => (request, response, next) => {
    const retryAfter = checkAuthRateLimit(`${scope}:${request.ip || 'unknown'}`)
    if (retryAfter) {
      response.set('Retry-After', String(retryAfter))
      return response.status(429).json({
        error: 'Too many authentication attempts. Please wait a moment and try again.',
      })
    }
    return next()
  }
  const authConfigured = typeof jwtSecret === 'string'
    && Buffer.byteLength(jwtSecret, 'utf8') >= 32
  const requireAuth = createRequireAuth({ store, jwtSecret })

  const requireConfiguration = (_request, response, next) => {
    if (!authConfigured) {
      return response.status(503).json({
        error: 'Authentication is not configured. Set a strong JWT_SECRET in the server environment.',
      })
    }
    return next()
  }

  const requireTrustedOriginAndCsrf = createRequireTrustedOriginAndCsrf({
    frontendOrigin,
    jwtSecret,
  })

  const writeAuthCookies = (response, tokens) => {
    setSessionCookies(response, tokens, cookiePolicy)
    const csrfToken = createCsrfToken(jwtSecret)
    setCsrfCookie(response, csrfToken, cookiePolicy)
    return csrfToken
  }

  router.get('/csrf', requireConfiguration, (_request, response) => {
    const csrfToken = createCsrfToken(jwtSecret)
    setCsrfCookie(response, csrfToken, cookiePolicy)
    response.set('Cache-Control', 'no-store')
    return response.json({ csrfToken })
  })

  router.post(
    '/register',
    requireConfiguration,
    requireTrustedOriginAndCsrf,
    applyAuthRateLimit('register'),
    async (request, response) => {
      if (!isObjectBody(request.body)) {
        return response.status(400).json({ error: 'Enter your name, email, and password.' })
      }

      const { errors, email, password, name } = validateCredentials(
        request.body,
        { includeName: true },
      )
      if (Object.keys(errors).length > 0) {
        return response.status(400).json({
          error: 'Please correct the highlighted details.',
          details: errors,
        })
      }

      if (await store.users.findByEmail(email)) {
        return response.status(409).json({
          error: 'An account with this email already exists. Sign in instead.',
          details: { email: 'This email is already registered.' },
        })
      }

      const passwordHash = await hashPassword(password)
      const now = new Date().toISOString()
      const userRecord = {
        id: randomUUID(),
        name,
        email,
        passwordHash,
        createdAt: now,
        updatedAt: now,
      }
      const { session, tokens } = await createSession({
        user: userRecord,
        jwtSecret,
      })

      let user
      try {
        user = await store.users.createWithSession(userRecord, session)
      } catch (error) {
        if (isDuplicateEmailError(error)) {
          return response.status(409).json({
            error: 'An account with this email already exists. Sign in instead.',
            details: { email: 'This email is already registered.' },
          })
        }
        throw error
      }

      const csrfToken = writeAuthCookies(response, tokens)
      response.set('Cache-Control', 'no-store')
      return response.status(201).json({ user: publicUser(user), csrfToken })
    },
  )

  router.post(
    '/login',
    requireConfiguration,
    requireTrustedOriginAndCsrf,
    applyAuthRateLimit('login'),
    async (request, response) => {
      if (!isObjectBody(request.body)) {
        return response.status(400).json({ error: 'Enter your email and password.' })
      }

      const { errors, email, password } = validateCredentials(request.body)
      if (Object.keys(errors).length > 0) {
        return response.status(400).json({
          error: 'Enter a valid email and password.',
          details: errors,
        })
      }

      const user = await store.users.findByEmail(email)
      const passwordHash = user?.passwordHash ?? await getDummyPasswordHash()
      const passwordMatches = await verifyPassword(password, passwordHash)
      if (!user || !passwordMatches) {
        return response.status(401).json({ error: 'Invalid email or password.' })
      }

      const { session, tokens } = await createSession({ user, jwtSecret })
      await store.sessions.create(session)
      const csrfToken = writeAuthCookies(response, tokens)
      response.set('Cache-Control', 'no-store')
      return response.json({ user: publicUser(user), csrfToken })
    },
  )

  router.post(
    '/refresh',
    requireConfiguration,
    requireTrustedOriginAndCsrf,
    async (request, response) => {
      const refreshToken = request.cookies?.[REFRESH_COOKIE]
      if (typeof refreshToken !== 'string') {
        clearSessionCookies(response, cookiePolicy)
        return response.status(401).json({ error: 'Your session has expired. Please sign in again.' })
      }

      const oldHash = hashRefreshToken(refreshToken)
      const session = await store.sessions.findByRefreshTokenHash(oldHash)
      const now = new Date()
      if (
        !session
        || session.revokedAt
        || session.expiresAt <= now.toISOString()
      ) {
        clearSessionCookies(response, cookiePolicy)
        return response.status(401).json({ error: 'Your session has expired. Please sign in again.' })
      }

      const user = await store.users.findById(session.userId)
      if (!user) {
        await store.sessions.revoke(session.id, now.toISOString())
        clearSessionCookies(response, cookiePolicy)
        return response.status(401).json({ error: 'Your account could not be found. Please sign in again.' })
      }

      const nextRefreshToken = createRefreshToken()
      const expiresAt = new Date(now.getTime() + REFRESH_TOKEN_TTL_MS).toISOString()
      const accessToken = await issueAccessToken({
        userId: user.id,
        sessionId: session.id,
        secret: jwtSecret,
        now: now.getTime(),
      })
      const rotated = await store.sessions.rotateRefreshToken({
        id: session.id,
        oldHash,
        newHash: hashRefreshToken(nextRefreshToken),
        expiresAt,
        now: now.toISOString(),
      })
      if (!rotated) {
        clearSessionCookies(response, cookiePolicy)
        return response.status(401).json({ error: 'Your session has expired. Please sign in again.' })
      }

      const csrfToken = writeAuthCookies(response, {
        accessToken,
        refreshToken: nextRefreshToken,
      })
      response.set('Cache-Control', 'no-store')
      return response.json({ user: publicUser(user), csrfToken })
    },
  )

  router.post(
    '/logout',
    requireConfiguration,
    requireTrustedOriginAndCsrf,
    async (request, response) => {
      const refreshToken = request.cookies?.[REFRESH_COOKIE]
      let session = typeof refreshToken === 'string'
        ? await store.sessions.findByRefreshTokenHash(hashRefreshToken(refreshToken))
        : null

      if (!session) {
        const accessToken = request.cookies?.[ACCESS_COOKIE]
        if (typeof accessToken === 'string') {
          try {
            const claims = await verifyAccessToken(accessToken, jwtSecret)
            session = await store.sessions.findById(claims.sessionId)
          } catch {
            session = null
          }
        }
      }

      if (session && !session.revokedAt) {
        await store.sessions.revoke(session.id, new Date().toISOString())
      }

      clearSessionCookies(response, cookiePolicy)
      const csrfToken = createCsrfToken(jwtSecret)
      setCsrfCookie(response, csrfToken, cookiePolicy)
      response.set('Cache-Control', 'no-store')
      return response.json({ message: 'You have been signed out.', csrfToken })
    },
  )

  router.get('/me', requireConfiguration, requireAuth, async (request, response) => {
    const user = await store.users.findById(request.user.id)
    response.set('Cache-Control', 'no-store')
    return response.json({ user: publicUser(user) })
  })

  router.patch(
    '/me',
    requireConfiguration,
    requireAuth,
    requireTrustedOriginAndCsrf,
    async (request, response) => {
      if (!isObjectBody(request.body)) {
        return response.status(400).json({ error: 'Enter valid profile details.' })
      }

      const inputKeys = Object.keys(request.body)
      if (
        inputKeys.length === 0
        || inputKeys.some((key) => !['name', 'email'].includes(key))
      ) {
        return response.status(400).json({
          error: 'Update only your name or email address.',
        })
      }

      const currentUser = await store.users.findById(request.user.id)
      const name = Object.hasOwn(request.body, 'name')
        && typeof request.body.name === 'string'
        ? request.body.name.trim()
        : currentUser.name
      const email = Object.hasOwn(request.body, 'email')
        && typeof request.body.email === 'string'
        ? normalizeEmail(request.body.email)
        : currentUser.email
      const errors = {}

      if (!name || Array.from(name).length > MAX_NAME_LENGTH) {
        errors.name = `Enter a name of 1 to ${MAX_NAME_LENGTH} characters.`
      }
      if (!email || email.length > 254 || !EMAIL_PATTERN.test(email)) {
        errors.email = 'Enter a valid email address.'
      }
      if (Object.keys(errors).length > 0) {
        return response.status(400).json({
          error: 'Please correct the highlighted details.',
          details: errors,
        })
      }

      const existingUser = await store.users.findByEmail(email)
      if (existingUser && existingUser.id !== currentUser.id) {
        return response.status(409).json({
          error: 'An account with this email already exists.',
          details: { email: 'This email is already registered.' },
        })
      }

      let user
      try {
        user = await store.users.updateProfile({
          id: currentUser.id,
          name,
          email,
          updatedAt: new Date().toISOString(),
        })
      } catch (error) {
        if (isDuplicateEmailError(error)) {
          return response.status(409).json({
            error: 'An account with this email already exists.',
            details: { email: 'This email is already registered.' },
          })
        }
        throw error
      }

      return response.json({ user: publicUser(user) })
    },
  )

  return router
}

export { ACCESS_COOKIE, REFRESH_COOKIE, CSRF_COOKIE }
