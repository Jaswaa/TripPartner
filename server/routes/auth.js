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
import {
  buildGoogleAuthorizeUrl,
  createOAuthStateAndNonce,
  createPkcePair,
  exchangeGoogleCode,
  getGoogleOAuthConfig,
  isDuplicateIdentityError,
  OAUTH_COOKIE_PATH,
  OAUTH_ONLY_PASSWORD_HASH,
  OAUTH_STATE_COOKIE,
  OAUTH_STATE_TTL_SECONDS,
  sanitizeRelativePath,
  safeEqualString,
  signOAuthStateToken,
  verifyGoogleIdToken,
  verifyOAuthStateToken,
} from '../auth/googleOAuth.js'
import {
  buildGoogleOnlyNoticeEmail,
  buildPasswordResetEmail,
  createPasswordResetToken,
  getPasswordResetEmailConfig,
  hashClientIp,
  hashPasswordResetToken,
  isPasswordBasedUser,
  isValidResetTokenFormat,
  PASSWORD_RESET_TTL_MS,
  sendBrevoEmail,
} from '../auth/passwordReset.js'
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
const OAUTH_RATE_LIMIT_MAX = 30
const REFRESH_RATE_LIMIT_MAX = 100
const LOGOUT_RATE_LIMIT_MAX = 60
const PROFILE_RATE_LIMIT_MAX = 20
const FORGOT_IP_RATE_LIMIT_MAX = 10
const FORGOT_EMAIL_RATE_LIMIT_MAX = 3
const RESET_IP_RATE_LIMIT_MAX = 15
const FORGOT_GENERIC_MESSAGE = 'If an account exists for that email, we have sent password reset or sign-in instructions.'
const RESET_INVALID_MESSAGE = 'This password reset link is invalid or has expired. Request a new link and try again.'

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
const publicUser = (user, identities = []) => ({
  id: user.id,
  name: user.name,
  email: user.email,
  createdAt: user.createdAt,
  updatedAt: user.updatedAt,
  hasPassword: typeof user.passwordHash === 'string' && user.passwordHash.startsWith('scrypt$'),
  linkedProviders: identities.map((entry) => entry.provider),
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
  googleOAuth,
  passwordResetEmail,
}) => {
  const router = Router()
  const googleConfig = getGoogleOAuthConfig(googleOAuth)
  const resetEmailConfig = getPasswordResetEmailConfig(passwordResetEmail)
  const checkAuthRateLimit = createAuthRateLimiter(authRateLimit)
  const checkOAuthRateLimit = createAuthRateLimiter({
    maxRequests: authRateLimit?.oauthMaxRequests ?? OAUTH_RATE_LIMIT_MAX,
    windowMs: authRateLimit?.windowMs ?? AUTH_RATE_LIMIT_WINDOW_MS,
  })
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
  const checkForgotIpRateLimit = createAuthRateLimiter({
    maxRequests: authRateLimit?.forgotIpMaxRequests ?? FORGOT_IP_RATE_LIMIT_MAX,
    windowMs: authRateLimit?.windowMs ?? AUTH_RATE_LIMIT_WINDOW_MS,
  })
  const checkForgotEmailRateLimit = createAuthRateLimiter({
    maxRequests: authRateLimit?.forgotEmailMaxRequests ?? FORGOT_EMAIL_RATE_LIMIT_MAX,
    windowMs: authRateLimit?.windowMs ?? AUTH_RATE_LIMIT_WINDOW_MS,
  })
  const checkResetIpRateLimit = createAuthRateLimiter({
    maxRequests: authRateLimit?.resetIpMaxRequests ?? RESET_IP_RATE_LIMIT_MAX,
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

  const getLinkedIdentities = async (userId) => (
    typeof store.identities?.listByUserId === 'function'
      ? await store.identities.listByUserId(userId)
      : []
  )

  const setOAuthCookie = (response, token) => {
    response.cookie(OAUTH_STATE_COOKIE, token, {
      httpOnly: true,
      secure: cookiePolicy.secure,
      sameSite: cookiePolicy.sameSite,
      path: OAUTH_COOKIE_PATH,
      maxAge: OAUTH_STATE_TTL_SECONDS * 1000,
    })
  }

  const clearOAuthCookie = (response) => {
    response.clearCookie(OAUTH_STATE_COOKIE, {
      httpOnly: true,
      secure: cookiePolicy.secure,
      sameSite: cookiePolicy.sameSite,
      path: OAUTH_COOKIE_PATH,
    })
  }

  const frontendRedirect = (response, path, params = {}) => {
    const safePath = sanitizeRelativePath(path, '/login')
    const url = new URL(safePath, frontendOrigin)
    for (const [key, value] of Object.entries(params)) {
      if (value) url.searchParams.set(key, value)
    }
    return response.redirect(302, url.toString())
  }

  router.get('/providers', (_request, response) => {
    response.set('Cache-Control', 'no-store')
    return response.json({
      google: { enabled: Boolean(authConfigured && googleConfig.enabled) },
      passwordReset: { enabled: Boolean(authConfigured && resetEmailConfig.enabled) },
    })
  })

  router.get(
    '/google/start',
    applyAuthRateLimit('google-start', checkOAuthRateLimit),
    async (request, response) => {
      if (!authConfigured || !googleConfig.enabled) {
        return frontendRedirect(response, '/login', { auth_error: 'google_unavailable' })
      }
      const next = sanitizeRelativePath(request.query.next, '/profile')
      const { state, nonce } = createOAuthStateAndNonce()
      const { codeVerifier, codeChallenge } = createPkcePair()
      const stateToken = await signOAuthStateToken({
        state,
        nonce,
        codeVerifier,
        next,
        intent: 'signin',
      }, jwtSecret)
      setOAuthCookie(response, stateToken)
      const authorizeUrl = buildGoogleAuthorizeUrl({
        clientId: googleConfig.clientId,
        redirectUri: googleConfig.redirectUri,
        state,
        nonce,
        codeChallenge,
      })
      response.set('Cache-Control', 'no-store')
      return response.redirect(302, authorizeUrl)
    },
  )

  router.post(
    '/google/link/prepare',
    requireConfiguration,
    requireAuth,
    requireTrustedOriginAndCsrf,
    async (request, response) => {
      const retryAfter = checkProfileRateLimit(`glink:${request.user.id}`)
      if (retryAfter) return sendRateLimited(response, retryAfter)

      if (!googleConfig.enabled) {
        return response.status(503).json({
          error: 'Google Sign-In is not configured on this server.',
        })
      }

      if (!isObjectBody(request.body)) {
        return response.status(400).json({ error: 'Confirm your current password to link Google.' })
      }

      const currentUser = await store.users.findById(request.user.id)
      const hasPassword = typeof currentUser?.passwordHash === 'string' && currentUser.passwordHash.startsWith('scrypt$')
      if (!hasPassword) {
        return response.status(400).json({
          error: 'This account already uses passwordless Google Sign-In.',
        })
      }

      const currentPassword = typeof request.body.currentPassword === 'string'
        ? request.body.currentPassword
        : ''
      if (!currentPassword) {
        return response.status(400).json({ error: 'Enter your current password to link Google.' })
      }

      const passwordMatches = await verifyPassword(currentPassword, currentUser.passwordHash)
      if (!passwordMatches) {
        return response.status(401).json({ error: 'Current password is incorrect.' })
      }

      const existing = await getLinkedIdentities(currentUser.id)
      if (existing.some((entry) => entry.provider === 'google')) {
        return response.status(409).json({ error: 'A Google account is already linked to this profile.' })
      }

      const { state, nonce } = createOAuthStateAndNonce()
      const { codeVerifier, codeChallenge } = createPkcePair()
      const stateToken = await signOAuthStateToken({
        state,
        nonce,
        codeVerifier,
        next: '/profile',
        intent: 'link',
        linkUserId: currentUser.id,
      }, jwtSecret)
      setOAuthCookie(response, stateToken)
      const authorizeUrl = buildGoogleAuthorizeUrl({
        clientId: googleConfig.clientId,
        redirectUri: googleConfig.redirectUri,
        state,
        nonce,
        codeChallenge,
      })
      response.set('Cache-Control', 'no-store')
      return response.json({ authorizeUrl })
    },
  )

  router.delete(
    '/google/link',
    requireConfiguration,
    requireAuth,
    requireTrustedOriginAndCsrf,
    async (request, response) => {
      const retryAfter = checkProfileRateLimit(`gunlink:${request.user.id}`)
      if (retryAfter) return sendRateLimited(response, retryAfter)

      const currentUser = await store.users.findById(request.user.id)
      const hasPassword = typeof currentUser?.passwordHash === 'string' && currentUser.passwordHash.startsWith('scrypt$')
      if (!hasPassword) {
        return response.status(400).json({
          error: 'Cannot unlink Google from an account that has no password set.',
        })
      }
      const deleted = await store.identities.deleteForUser(currentUser.id, 'google')
      if (!deleted) {
        return response.status(404).json({ error: 'No linked Google account found.' })
      }
      const identities = await getLinkedIdentities(currentUser.id)
      response.set('Cache-Control', 'no-store')
      return response.json({
        message: 'Google account unlinked.',
        user: publicUser(currentUser, identities),
      })
    },
  )

  router.get(
    '/google/callback',
    applyAuthRateLimit('google-callback', checkOAuthRateLimit),
    async (request, response) => {
      const oauthCookie = request.cookies?.[OAUTH_STATE_COOKIE]
      clearOAuthCookie(response)
      response.set('Cache-Control', 'no-store')

      if (!authConfigured || !googleConfig.enabled) {
        return frontendRedirect(response, '/login', { auth_error: 'google_unavailable' })
      }

      let oauthState
      try {
        oauthState = await verifyOAuthStateToken(oauthCookie, jwtSecret)
      } catch {
        return frontendRedirect(response, '/login', { auth_error: 'google_state_invalid' })
      }

      const errorTarget = oauthState.intent === 'link' ? '/profile' : '/login'
      if (typeof request.query.error === 'string' && request.query.error) {
        const errorCode = request.query.error === 'access_denied'
          ? 'google_cancelled'
          : 'google_failed'
        return frontendRedirect(response, errorTarget, { auth_error: errorCode })
      }

      const returnedState = typeof request.query.state === 'string' ? request.query.state : ''
      const code = typeof request.query.code === 'string' ? request.query.code : ''
      if (!code || !safeEqualString(returnedState, oauthState.state)) {
        return frontendRedirect(response, errorTarget, { auth_error: 'google_state_invalid' })
      }

      let identity
      try {
        const { idToken } = await exchangeGoogleCode({
          code,
          codeVerifier: oauthState.codeVerifier,
          clientId: googleConfig.clientId,
          clientSecret: googleConfig.clientSecret,
          redirectUri: googleConfig.redirectUri,
          fetchImpl: googleConfig.fetchImpl,
        })
        identity = await verifyGoogleIdToken({
          idToken,
          clientId: googleConfig.clientId,
          expectedNonce: oauthState.nonce,
          jwks: googleConfig.jwks,
        })
      } catch (err) {
        console.warn('Google OAuth callback verification failed:', {
          reason: err instanceof Error ? err.message : 'Unknown error',
        })
        return frontendRedirect(response, errorTarget, { auth_error: 'google_verification_failed' })
      }

      if (oauthState.intent === 'link') {
        const accessToken = request.cookies?.[ACCESS_COOKIE]
        if (!accessToken || !oauthState.linkUserId) {
          return frontendRedirect(response, '/login', { auth_error: 'google_link_session_expired' })
        }
        let sessionUserId = null
        try {
          const claims = await verifyAccessToken(accessToken, jwtSecret)
          const activeSession = await store.sessions.findActiveById(claims.sessionId, new Date().toISOString())
          if (activeSession && activeSession.userId === claims.userId) {
            sessionUserId = claims.userId
          }
        } catch {
          sessionUserId = null
        }
        if (!sessionUserId || sessionUserId !== oauthState.linkUserId) {
          return frontendRedirect(response, '/login', { auth_error: 'google_link_session_expired' })
        }

        const existingIdentity = await store.identities.findByProviderUserId('google', identity.sub)
        if (existingIdentity) {
          if (existingIdentity.userId === sessionUserId) {
            return frontendRedirect(response, '/profile', { auth_notice: 'google_already_linked' })
          }
          return frontendRedirect(response, '/profile', { auth_error: 'google_already_in_use' })
        }

        const existingForUser = await getLinkedIdentities(sessionUserId)
        if (existingForUser.some((entry) => entry.provider === 'google')) {
          return frontendRedirect(response, '/profile', { auth_notice: 'google_already_linked' })
        }

        try {
          await store.identities.create({
            id: randomUUID(),
            userId: sessionUserId,
            provider: 'google',
            providerUserId: identity.sub,
            providerEmail: identity.email,
            emailVerified: identity.emailVerified,
            createdAt: new Date().toISOString(),
          })
        } catch (err) {
          if (isDuplicateIdentityError(err)) {
            return frontendRedirect(response, '/profile', { auth_error: 'google_already_in_use' })
          }
          throw err
        }

        return frontendRedirect(response, '/profile', { auth_notice: 'google_linked' })
      }

      // Sign-in / Sign-up flow
      const linkedIdentity = await store.identities.findByProviderUserId('google', identity.sub)
      if (linkedIdentity) {
        const user = await store.users.findById(linkedIdentity.userId)
        if (!user) {
          return frontendRedirect(response, '/login', { auth_error: 'google_failed' })
        }
        const { session, tokens } = await createSession({ user, jwtSecret })
        await store.sessions.create(session)
        writeAuthCookies(response, tokens)
        return frontendRedirect(response, oauthState.next)
      }

      // Never auto-link a Google identity to an existing password account without proof of ownership.
      const existingByEmail = await store.users.findByEmail(identity.email)
      if (existingByEmail) {
        return frontendRedirect(response, '/login', { auth_error: 'google_account_exists' })
      }

      const now = new Date().toISOString()
      const userRecord = {
        id: randomUUID(),
        name: identity.name,
        email: identity.email,
        passwordHash: OAUTH_ONLY_PASSWORD_HASH,
        createdAt: now,
        updatedAt: now,
      }
      const identityRecord = {
        id: randomUUID(),
        userId: userRecord.id,
        provider: 'google',
        providerUserId: identity.sub,
        providerEmail: identity.email,
        emailVerified: identity.emailVerified,
        createdAt: now,
      }
      const { session, tokens } = await createSession({ user: userRecord, jwtSecret })

      try {
        await store.users.createWithIdentityAndSession(userRecord, identityRecord, session)
      } catch (err) {
        if (isDuplicateEmailError(err)) {
          return frontendRedirect(response, '/login', { auth_error: 'google_account_exists' })
        }
        if (isDuplicateIdentityError(err)) {
          const retryIdentity = await store.identities.findByProviderUserId('google', identity.sub)
          const retryUser = retryIdentity && await store.users.findById(retryIdentity.userId)
          if (retryUser) {
            const retrySession = await createSession({ user: retryUser, jwtSecret })
            await store.sessions.create(retrySession.session)
            writeAuthCookies(response, retrySession.tokens)
            return frontendRedirect(response, oauthState.next)
          }
        }
        throw err
      }

      writeAuthCookies(response, tokens)
      return frontendRedirect(response, oauthState.next)
    },
  )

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
      const identities = await getLinkedIdentities(user.id)
      response.set('Cache-Control', 'no-store')
      return response.json({ user: publicUser(user, identities), csrfToken })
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
      const identities = await getLinkedIdentities(user.id)
      response.set('Cache-Control', 'no-store')
      return response.json({ user: publicUser(user, identities), csrfToken })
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
    '/forgot-password',
    requireConfiguration,
    requireTrustedOriginAndCsrf,
    applyAuthRateLimit('forgot-password', checkForgotIpRateLimit),
    async (request, response) => {
      response.set('Cache-Control', 'no-store')
      if (!resetEmailConfig.enabled) {
        return response.status(503).json({
          error: 'Password reset email is temporarily unavailable. Please try again later.',
        })
      }

      if (!isObjectBody(request.body)) {
        return response.status(400).json({ error: 'Enter a valid email address.' })
      }
      const email = typeof request.body.email === 'string' ? normalizeEmail(request.body.email) : ''
      if (!email || email.length > 254 || !EMAIL_PATTERN.test(email)) {
        return response.status(400).json({
          error: 'Enter a valid email address.',
          details: { email: 'Enter a valid email address.' },
        })
      }

      // Per-email limit silently returns the same 202 response so attackers cannot enumerate accounts.
      const emailLimited = checkForgotEmailRateLimit(`forgot-acct:${email}`)
      if (emailLimited) {
        return response.status(202).json({ message: FORGOT_GENERIC_MESSAGE })
      }

      const user = await store.users.findByEmail(email)
      if (!user) {
        return response.status(202).json({ message: FORGOT_GENERIC_MESSAGE })
      }

      const identities = await getLinkedIdentities(user.id)
      const hasPassword = isPasswordBasedUser(user)
      const hasGoogle = identities.some((entry) => entry.provider === 'google')

      if (!hasPassword) {
        if (hasGoogle) {
          const loginUrl = new URL('/login', frontendOrigin).toString()
          const emailPayload = buildGoogleOnlyNoticeEmail({ name: user.name, loginUrl })
          try {
            await sendBrevoEmail({
              config: resetEmailConfig,
              toEmail: user.email,
              toName: user.name,
              ...emailPayload,
            })
          } catch (err) {
            console.warn('Password reset notice email delivery failed:', {
              reason: err instanceof Error ? err.message : 'Unknown error',
            })
          }
        }
        return response.status(202).json({ message: FORGOT_GENERIC_MESSAGE })
      }

      const nowMs = Date.now()
      const nowIso = new Date(nowMs).toISOString()
      const expiresIso = new Date(nowMs + PASSWORD_RESET_TTL_MS).toISOString()
      const rawToken = createPasswordResetToken()
      const tokenHash = hashPasswordResetToken(rawToken)
      const requestedIpHash = hashClientIp(request.ip)

      await store.passwordResets.invalidateForUser(user.id, nowIso)
      await store.passwordResets.create({
        id: randomUUID(),
        userId: user.id,
        tokenHash,
        createdAt: nowIso,
        expiresAt: expiresIso,
        requestedIpHash,
      })

      const resetUrl = new URL('/reset-password', frontendOrigin)
      resetUrl.searchParams.set('token', rawToken)
      const emailPayload = buildPasswordResetEmail({
        name: user.name,
        resetUrl: resetUrl.toString(),
      })

      try {
        await sendBrevoEmail({
          config: resetEmailConfig,
          toEmail: user.email,
          toName: user.name,
          ...emailPayload,
        })
      } catch (err) {
        await store.passwordResets.invalidateForUser(user.id, new Date().toISOString())
        console.warn('Password reset email delivery failed:', {
          reason: err instanceof Error ? err.message : 'Unknown error',
        })
      }

      return response.status(202).json({ message: FORGOT_GENERIC_MESSAGE })
    },
  )

  router.post(
    '/reset-password',
    requireConfiguration,
    requireTrustedOriginAndCsrf,
    applyAuthRateLimit('reset-password', checkResetIpRateLimit),
    async (request, response) => {
      response.set('Cache-Control', 'no-store')
      if (!isObjectBody(request.body)) {
        return response.status(400).json({ error: RESET_INVALID_MESSAGE })
      }

      const token = typeof request.body.token === 'string' ? request.body.token.trim() : ''
      const password = typeof request.body.password === 'string' ? request.body.password : ''

      if (!isValidResetTokenFormat(token)) {
        return response.status(400).json({ error: RESET_INVALID_MESSAGE })
      }

      if (
        password.length < MIN_PASSWORD_LENGTH
        || Array.from(password).length > MAX_PASSWORD_LENGTH
      ) {
        return response.status(400).json({
          error: `Password must be between ${MIN_PASSWORD_LENGTH} and ${MAX_PASSWORD_LENGTH} characters.`,
          details: {
            password: `Password must be between ${MIN_PASSWORD_LENGTH} and ${MAX_PASSWORD_LENGTH} characters.`,
          },
        })
      }

      const tokenHash = hashPasswordResetToken(token)
      const newPasswordHash = await hashPassword(password)
      const nowIso = new Date().toISOString()

      const result = await store.passwordResets.consumeAndResetPassword({
        tokenHash,
        newPasswordHash,
        now: nowIso,
      })
      if (!result?.ok) {
        return response.status(400).json({ error: RESET_INVALID_MESSAGE })
      }

      clearSessionCookies(response, cookiePolicy)
      const csrfToken = createCsrfToken(jwtSecret)
      setCsrfCookie(response, csrfToken, cookiePolicy)
      return response.json({
        message: 'Your password has been reset. Please sign in with your new password.',
        csrfToken,
      })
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
      const hasPassword = typeof currentUser?.passwordHash === 'string' && currentUser.passwordHash.startsWith('scrypt$')
      if (!hasPassword) {
        return response.status(400).json({
          error: 'This account uses Google Sign-In and does not have a password to change.',
        })
      }
      const passwordMatches = await verifyPassword(currentPassword, currentUser.passwordHash)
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
    const identities = await getLinkedIdentities(user.id)
    response.set('Cache-Control', 'no-store')
    return response.json({ user: publicUser(user, identities) })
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

      const identities = await getLinkedIdentities(user.id)
      response.set('Cache-Control', 'no-store')
      return response.json({ user: publicUser(user, identities) })
    },
  )

  return router
}

export { ACCESS_COOKIE, REFRESH_COOKIE, CSRF_COOKIE }
