import { SignJWT, jwtVerify } from 'jose'

const JWT_ISSUER = 'trippartner-api'
const JWT_AUDIENCE = 'trippartner-web'
const ACCESS_TOKEN_TTL_SECONDS = 15 * 60
const signingAlgorithm = 'HS256'

const getSigningKey = (secret) => new TextEncoder().encode(secret)

export const issueAccessToken = async ({ userId, sessionId, secret, now = Date.now() }) => {
  const issuedAt = Math.floor(now / 1000)

  return new SignJWT({ sid: sessionId })
    .setProtectedHeader({ alg: signingAlgorithm, typ: 'JWT' })
    .setSubject(userId)
    .setIssuer(JWT_ISSUER)
    .setAudience(JWT_AUDIENCE)
    .setIssuedAt(issuedAt)
    .setExpirationTime(issuedAt + ACCESS_TOKEN_TTL_SECONDS)
    .sign(getSigningKey(secret))
}

export const verifyAccessToken = async (token, secret) => {
  const { payload } = await jwtVerify(token, getSigningKey(secret), {
    issuer: JWT_ISSUER,
    audience: JWT_AUDIENCE,
    algorithms: [signingAlgorithm],
  })

  if (typeof payload.sub !== 'string' || typeof payload.sid !== 'string') {
    throw new Error('Access token is missing required claims.')
  }

  return { userId: payload.sub, sessionId: payload.sid }
}

export const ACCESS_TOKEN_TTL_MS = ACCESS_TOKEN_TTL_SECONDS * 1000
export const REFRESH_TOKEN_TTL_MS = 30 * 24 * 60 * 60 * 1000
