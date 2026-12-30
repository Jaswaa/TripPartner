import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'
import { createRemoteJWKSet, jwtVerify, SignJWT } from 'jose'

export const OAUTH_ONLY_PASSWORD_HASH = '!google_oauth_only'
export const OAUTH_STATE_COOKIE = 'trip_oauth'
export const OAUTH_COOKIE_PATH = '/api/auth/google'
export const OAUTH_STATE_TTL_SECONDS = 10 * 60

const OAUTH_ISSUER = 'trippartner-api'
const OAUTH_AUDIENCE = 'trippartner-oauth'
const GOOGLE_AUTH_ENDPOINT = 'https://accounts.google.com/o/oauth2/v2/auth'
const GOOGLE_TOKEN_ENDPOINT = 'https://oauth2.googleapis.com/token'
const GOOGLE_JWKS_URL = new URL('https://www.googleapis.com/oauth2/v3/certs')
const GOOGLE_ISSUERS = ['https://accounts.google.com', 'accounts.google.com']
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

let cachedGoogleJwks

const getDefaultGoogleJwks = () => {
  if (!cachedGoogleJwks) {
    cachedGoogleJwks = createRemoteJWKSet(GOOGLE_JWKS_URL)
  }
  return cachedGoogleJwks
}

const getSigningKey = (secret) => new TextEncoder().encode(secret)

export const isGoogleOAuthConfigured = (config = {}) => {
  const clientId = typeof config.clientId === 'string' ? config.clientId.trim() : ''
  const clientSecret = typeof config.clientSecret === 'string' ? config.clientSecret.trim() : ''
  const redirectUri = typeof config.redirectUri === 'string' ? config.redirectUri.trim() : ''
  return Boolean(clientId && clientSecret && redirectUri)
}

export const getGoogleOAuthConfig = (overrides = {}) => {
  const clientId = (overrides.clientId ?? process.env.GOOGLE_CLIENT_ID ?? '').trim()
  const clientSecret = (overrides.clientSecret ?? process.env.GOOGLE_CLIENT_SECRET ?? '').trim()
  const redirectUri = (overrides.redirectUri ?? process.env.GOOGLE_REDIRECT_URI ?? '').trim()
  return {
    clientId,
    clientSecret,
    redirectUri,
    enabled: Boolean(clientId && clientSecret && redirectUri),
    fetchImpl: overrides.fetchImpl ?? fetch,
    jwks: overrides.jwks,
  }
}

export const safeEqualString = (first, second) => {
  if (typeof first !== 'string' || typeof second !== 'string') return false
  const a = Buffer.from(first, 'utf8')
  const b = Buffer.from(second, 'utf8')
  if (a.length === 0 || a.length !== b.length) return false
  return timingSafeEqual(a, b)
}

export const sanitizeRelativePath = (candidate, fallback = '/profile') => {
  if (typeof candidate !== 'string') return fallback
  const trimmed = candidate.trim()
  if (!trimmed.startsWith('/') || trimmed.startsWith('//') || trimmed.includes('\\')) {
    return fallback
  }
  for (let i = 0; i < trimmed.length; i += 1) {
    const code = trimmed.charCodeAt(i)
    if (code <= 0x1F || code === 0x7F) return fallback
  }
  if (/^\/api(?:\/|$)/i.test(trimmed)) return fallback
  return trimmed
}

export const createPkcePair = () => {
  const codeVerifier = randomBytes(32).toString('base64url')
  const codeChallenge = createHash('sha256').update(codeVerifier).digest('base64url')
  return { codeVerifier, codeChallenge }
}

export const createOAuthStateAndNonce = () => ({
  state: randomBytes(32).toString('base64url'),
  nonce: randomBytes(32).toString('base64url'),
})

export const signOAuthStateToken = async ({
  state,
  nonce,
  codeVerifier,
  next,
  intent = 'signin',
  linkUserId = null,
}, jwtSecret) => {
  const nowSec = Math.floor(Date.now() / 1000)
  return new SignJWT({
    state,
    nonce,
    cv: codeVerifier,
    next: sanitizeRelativePath(next, intent === 'link' ? '/profile' : '/'),
    intent: intent === 'link' ? 'link' : 'signin',
    uid: intent === 'link' ? linkUserId : null,
  })
    .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
    .setIssuer(OAUTH_ISSUER)
    .setAudience(OAUTH_AUDIENCE)
    .setIssuedAt(nowSec)
    .setExpirationTime(nowSec + OAUTH_STATE_TTL_SECONDS)
    .sign(getSigningKey(jwtSecret))
}

export const verifyOAuthStateToken = async (token, jwtSecret) => {
  if (typeof token !== 'string' || !token) {
    throw new Error('Missing OAuth state cookie.')
  }
  const { payload } = await jwtVerify(token, getSigningKey(jwtSecret), {
    issuer: OAUTH_ISSUER,
    audience: OAUTH_AUDIENCE,
    algorithms: ['HS256'],
  })
  if (
    typeof payload.state !== 'string'
    || typeof payload.nonce !== 'string'
    || typeof payload.cv !== 'string'
    || !['signin', 'link'].includes(payload.intent)
  ) {
    throw new Error('Invalid OAuth state payload.')
  }
  return {
    state: payload.state,
    nonce: payload.nonce,
    codeVerifier: payload.cv,
    next: sanitizeRelativePath(payload.next, payload.intent === 'link' ? '/profile' : '/'),
    intent: payload.intent,
    linkUserId: typeof payload.uid === 'string' ? payload.uid : null,
  }
}

export const buildGoogleAuthorizeUrl = ({
  clientId,
  redirectUri,
  state,
  nonce,
  codeChallenge,
}) => {
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: 'openid email profile',
    state,
    nonce,
    code_challenge: codeChallenge,
    code_challenge_method: 'S256',
    prompt: 'select_account',
  })
  return `${GOOGLE_AUTH_ENDPOINT}?${params.toString()}`
}

export const exchangeGoogleCode = async ({
  code,
  codeVerifier,
  clientId,
  clientSecret,
  redirectUri,
  fetchImpl = fetch,
}) => {
  const body = new URLSearchParams({
    code,
    client_id: clientId,
    client_secret: clientSecret,
    redirect_uri: redirectUri,
    grant_type: 'authorization_code',
    code_verifier: codeVerifier,
  })

  const controller = new AbortController()
  const timer = globalThis.setTimeout(() => controller.abort(), 10_000)
  let response
  try {
    response = await fetchImpl(GOOGLE_TOKEN_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
      signal: controller.signal,
    })
  } catch {
    throw new Error('Could not reach Google token service.')
  } finally {
    globalThis.clearTimeout(timer)
  }

  let data
  try {
    data = await response.json()
  } catch {
    throw new Error('Google token response was invalid.')
  }

  if (!response.ok || typeof data?.id_token !== 'string' || !data.id_token) {
    throw new Error('Google authorization code exchange failed.')
  }

  return { idToken: data.id_token }
}

export const verifyGoogleIdToken = async ({
  idToken,
  clientId,
  expectedNonce,
  jwks,
}) => {
  const { payload } = await jwtVerify(idToken, jwks ?? getDefaultGoogleJwks(), {
    issuer: GOOGLE_ISSUERS,
    audience: clientId,
    algorithms: ['RS256'],
  })

  if (typeof payload.nonce !== 'string' || !safeEqualString(payload.nonce, expectedNonce)) {
    throw new Error('Google ID token nonce mismatch.')
  }
  if (typeof payload.sub !== 'string' || !payload.sub.trim()) {
    throw new Error('Google ID token missing subject.')
  }
  if (typeof payload.email !== 'string') {
    throw new Error('Google ID token missing email.')
  }
  const normalizedEmail = payload.email.trim().toLocaleLowerCase('en-US')
  if (!normalizedEmail || normalizedEmail.length > 254 || !EMAIL_PATTERN.test(normalizedEmail)) {
    throw new Error('Google ID token email is invalid.')
  }
  if (payload.email_verified !== true) {
    throw new Error('Google email address is not verified.')
  }

  const rawName = typeof payload.name === 'string' && payload.name.trim()
    ? payload.name.trim()
    : normalizedEmail.split('@')[0]
  const name = Array.from(rawName).slice(0, 80).join('')

  return {
    sub: payload.sub.trim(),
    email: normalizedEmail,
    name: name || 'TripPartner Explorer',
    emailVerified: true,
  }
}

export const isDuplicateIdentityError = (error) => (
  error?.code === 'SQLITE_CONSTRAINT_UNIQUE'
  || /UNIQUE constraint failed: auth_identities\./i.test(error?.message ?? '')
)
