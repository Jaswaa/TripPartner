import { verifyAccessToken } from './auth/tokens.js'

export const createRequireAuth = ({ store, jwtSecret }) => async (request, response, next) => {
  const accessToken = request.cookies?.trip_access
  if (!accessToken) {
    return response.status(401).json({ error: 'Please sign in to continue.' })
  }

  let claims
  try {
    claims = await verifyAccessToken(accessToken, jwtSecret)
  } catch {
    return response.status(401).json({ error: 'Your session has expired. Please sign in again.' })
  }

  const now = new Date().toISOString()
  const session = await store.sessions.findActiveById(claims.sessionId, now)
  if (!session || session.userId !== claims.userId) {
    return response.status(401).json({ error: 'Your session is no longer active. Please sign in again.' })
  }

  const user = await store.users.findById(claims.userId)
  if (!user) {
    return response.status(401).json({ error: 'Your account could not be found. Please sign in again.' })
  }

  request.user = {
    id: user.id,
    name: user.name,
    email: user.email,
  }
  request.sessionId = session.id
  return next()
}

export const createOptionalAuth = ({ store, jwtSecret }) => async (request, _response, next) => {
  request.user = undefined
  request.sessionId = undefined

  const accessToken = request.cookies?.trip_access
  if (!accessToken || typeof jwtSecret !== 'string' || Buffer.byteLength(jwtSecret, 'utf8') < 32 || !store) {
    return next()
  }

  let claims
  try {
    claims = await verifyAccessToken(accessToken, jwtSecret)
  } catch {
    return next()
  }

  try {
    const now = new Date().toISOString()
    const session = await store.sessions.findActiveById(claims.sessionId, now)
    if (!session || session.userId !== claims.userId) return next()

    const user = await store.users.findById(claims.userId)
    if (!user) return next()

    request.user = {
      id: user.id,
      name: user.name,
      email: user.email,
    }
    request.sessionId = session.id
  } catch {
    // Treat transient optional-auth lookup failures as unauthenticated (safe fallback).
  }

  return next()
}
