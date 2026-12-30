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
import { createSlidingWindowRateLimiter } from '../rateLimit.js'

const ACCESS_COOKIE = 'trip_access'
const REFRESH_COOKIE = 'trip_refresh'
const CSRF_COOKIE = 'trip_csrf'
const ACCESS_COOKIE_PATH = '/api'
const REFRESH_COOKIE_PATH = '/api/auth'
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const MIN_PASSWORD_LENGTH = 12
const MAX_PASSWORD_LENGTH = 128
const MAX_NAME_LENGTH = 80
const AUTH_RATE_LIMIT_MAX = 40
const AUTH_RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000
const LOGIN_ACCOUNT_RATE_LIMIT_MAX = 10
const REGISTER_RATE_LIMIT_MAX = 20
const REFRESH_RATE_LIMIT_MAX = 100
const LOGOUT_RATE_LIMIT_MAX = 60
const PROFILE_RATE_LIMIT_MAX = 20

const createAuthRateLimiter = ({
  maxRequests = AUTH_RATE_LIMIT_MAX,
  windowMs = AUTH_RATE_LIMIT_WINDOW_MS,
  maxEntries = 10_000,
} = {}) => createSlidingWindowRateLimiter({ maxRequests, windowMs, maxEntries })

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
  const checkRegisterRateLimit = createAuthRateLimiter({
    maxRequests: authRateLimit?.registerMaxRequests ?? REGISTER_RATE_LIMIT_MAX,
    windowMs: authRateLimit?.windowMs ?? AUTH_RATE_LIMIT_WINDOW_MS,
  })
  const checkLoginAccountRateLimit = createAuthRateLimiter({
    maxRequests: authRateLimit?.loginAccountMaxRequests ?? LOGIN_ACCOUNT_RATE_LIMIT_MAX,
    windowMs: authRateLimit?.windowMs ?? AUTH_RATE_LIMIT_WINDOW_MS,
  })
  const checkRefreshRateLimit = createAuthRateLimiter({
    maxRequests: authRateLimit?.refreshMaxRequests ?? REFRESH_RATE_LIMIT_MAX,
    windowMs: authRateLimit?.windowMs ?? AUTH_RATE_LIMIT_WINDOW_MS,
  })
  const checkLogoutRateLimit = createAuthRateLimiter({
    maxRequests: authRateLimit?.logoutMaxRequests ?? LOGOUT_RATE_LIMIT_MAX,
    windowMs: authRateLimit?.windowMs ?? AUTH_RATE_LIMIT_WINDOW_MS,
  })
  const checkProfileRateLimit = createAuthRateLimiter({
    maxRequests: authRateLimit?.profileMaxRequests ?? PROFILE_RATE_LIMIT_MAX,
    windowMs: authRateLimit?.windowMs ?? AUTH_RATE_LIMIT_WINDOW_MS,
  })
  const sendRateLimited = (response, retryAfter) => {
    response.set('Retry-After', String(retryAfter))
    return response.status(429).json({
      error: 'Too many authentication attempts. Please wait a moment and try again.',
    })
  }
  const applyAuthRateLimit = (scope, limiter = checkAuthRateLimit) => (request, response, next) => {
    const retryAfter = limiter(`${scope}:${request.ip || 'unknown'}`)
    if (retryAfter) return sendRateLimited(response, retryAfter)
    return next()
  }
  const authConfigured = typeof jwtSecret === 'string'
    && Buffer.byteLength(jwtSecret, 'utf8') >= 32
  const requireAuth = createRequireAuth({ store, jwtSecret })

  const requireConfiguration = (_request, response, next) => {
    if (!authConfigured) {
      return response.status(503).json({
        error: 'Authentication service is temporarily unavailable.',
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
    applyAuthRateLimit('register', checkRegisterRateLimit),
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
          error: 'Unable to create an account with these details. If you already have an account, sign in instead.',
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
            error: 'Unable to create an account with these details. If you already have an account, sign in instead.',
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

      const accountRetryAfter = checkLoginAccountRateLimit(`acct:${email}`)
      if (accountRetryAfter) {
        return sendRateLimited(response, accountRetryAfter)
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
    applyAuthRateLimit('refresh', checkRefreshRateLimit),
    async (request, response) => {
      const refreshToken = request.cookies?.[REFRESH_COOKIE]
      if (typeof refreshToken !== 'string') {
        clearSessionCookies(response, cookiePolicy)
        return response.status(401).json({ error: 'Your session has expired. Please sign in again.' })
      }

      const oldHash = hashRefreshToken(refreshToken)
      const session = await store.sessions.findByRefreshTokenHash(oldHash)
      const now = new Date()
      if (!session) {
        const reusedSessionId = typeof store.sessions.findRefreshHistorySessionId === 'function'
          ? await store.sessions.findRefreshHistorySessionId(oldHash)
          : null
        if (reusedSessionId) {
          await store.sessions.revoke(reusedSessionId, now.toISOString())
          console.warn('Refresh token reuse detected; revoked session.', { sessionId: reusedSessionId })
        }
        clearSessionCookies(response, cookiePolicy)
        return response.status(401).json({ error: 'Your session has expired. Please sign in again.' })
      }
      if (
        session.revokedAt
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
    applyAuthRateLimit('logout', checkLogoutRateLimit),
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

  router.post(
    '/logout-all',
    requireConfiguration,
    requireAuth,
    requireTrustedOriginAndCsrf,
    applyAuthRateLimit('logout-all', checkLogoutRateLimit),
    async (request, response) => {
      if (typeof store.sessions.revokeAllForUser === 'function') {
        await store.sessions.revokeAllForUser(request.user.id, new Date().toISOString())
      } else {
        await store.sessions.revoke(request.sessionId, new Date().toISOString())
      }
      clearSessionCookies(response, cookiePolicy)
      const csrfToken = createCsrfToken(jwtSecret)
      setCsrfCookie(response, csrfToken, cookiePolicy)
      response.set('Cache-Control', 'no-store')
      return response.json({ message: 'You have been signed out from all devices.', csrfToken })
    },
  )

  router.post(
    '/change-password',
    requireConfiguration,
    requireAuth,
    requireTrustedOriginAndCsrf,
    async (request, response) => {
      const retryAfter = checkProfileRateLimit(`pwd:${request.user.id}`)
      if (retryAfter) return sendRateLimited(response, retryAfter)

      if (!isObjectBody(request.body)) {
        return response.status(400).json({ error: 'Provide your current and new passwords.' })
      }
      const currentPassword = typeof request.body.currentPassword === 'string' ? request.body.currentPassword : ''
      const newPassword = typeof request.body.newPassword === 'string' ? request.body.newPassword : ''
      if (!currentPassword) {
        return response.status(400).json({ error: 'Enter your current password.' })
      }
      if (newPassword.length < MIN_PASSWORD_LENGTH || Array.from(newPassword).length > MAX_PASSWORD_LENGTH) {
        return response.status(400).json({
          error: `New password must be between ${MIN_PASSWORD_LENGTH} and ${MAX_PASSWORD_LENGTH} characters.`,
        })
      }

      const currentUser = await store.users.findById(request.user.id)
      const passwordMatches = currentUser && await verifyPassword(currentPassword, currentUser.passwordHash)
      if (!passwordMatches) {
        return response.status(401).json({ error: 'Current password is incorrect.' })
      }

      const now = new Date().toISOString()
      const newHash = await hashPassword(newPassword)
      await store.users.updatePassword({ id: currentUser.id, passwordHash: newHash, updatedAt: now })
      if (typeof store.sessions.revokeAllForUser === 'function') {
        await store.sessions.revokeAllForUser(currentUser.id, now)
      }
      const { session, tokens } = await createSession({ user: currentUser, jwtSecret })
      await store.sessions.create(session)
      const csrfToken = writeAuthCookies(response, tokens)
      response.set('Cache-Control', 'no-store')
      return response.json({ message: 'Your password has been updated.', csrfToken })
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
      const retryAfter = checkProfileRateLimit(`me:${request.user.id}`)
      if (retryAfter) return sendRateLimited(response, retryAfter)

      if (!isObjectBody(request.body)) {
        return response.status(400).json({ error: 'Enter valid profile details.' })
      }

      const inputKeys = Object.keys(request.body)
      if (
        inputKeys.length === 0
        || inputKeys.some((key) => !['name', 'email'].includes(key))
      ) {
        return response.status(400).json({
          error: 'Update only your name.',
        })
      }

      const currentUser = await store.users.findById(request.user.id)
      const name = Object.hasOwn(request.body, 'name')
        && typeof request.body.name === 'string'
        ? request.body.name.trim()
        : currentUser.name
      const requestedEmail = Object.hasOwn(request.body, 'email')
        && typeof request.body.email === 'string'
        ? normalizeEmail(request.body.email)
        : currentUser.email
      if (requestedEmail !== currentUser.email) {
        return response.status(403).json({
          error: 'Email changes are temporarily disabled until email verification is enabled.',
        })
      }
      const errors = {}

      if (!name || Array.from(name).length > MAX_NAME_LENGTH) {
        errors.name = `Enter a name of 1 to ${MAX_NAME_LENGTH} characters.`
      }
      if (Object.keys(errors).length > 0) {
        return response.status(400).json({
          error: 'Please correct the highlighted details.',
          details: errors,
        })
      }

      const user = await store.users.updateProfile({
        id: currentUser.id,
        name,
        email: currentUser.email,
        updatedAt: new Date().toISOString(),
      })

      response.set('Cache-Control', 'no-store')
      return response.json({ user: publicUser(user) })
    },
  )

  return router
}

export { ACCESS_COOKIE, REFRESH_COOKIE, CSRF_COOKIE }
