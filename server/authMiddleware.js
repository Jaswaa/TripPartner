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
