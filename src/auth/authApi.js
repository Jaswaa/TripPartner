import { API_BASE_URL } from '../apiBase.js'

export class AuthApiError extends Error {
  constructor(message, { status, details } = {}) {
    super(message)
    this.name = 'AuthApiError'
    this.status = status
    this.details = details
  }
}

export const authRequest = async (path, {
  method = 'GET',
  body,
  csrfToken,
} = {}) => {
  const headers = {}
  if (body !== undefined) headers['Content-Type'] = 'application/json'
  if (csrfToken) headers['X-CSRF-Token'] = csrfToken

  let response
  try {
    response = await fetch(`${API_BASE_URL}/api/auth${path}`, {
      method,
      headers,
      credentials: 'include',
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    })
  } catch (error) {
    throw new AuthApiError(
      'Could not connect to TripPartner. Check that the backend is running.',
      { cause: error },
    )
  }

  let data
  try {
    data = await response.json()
  } catch {
    throw new AuthApiError('TripPartner returned an invalid response.', {
      status: response.status,
    })
  }

  if (!data || typeof data !== 'object') {
    throw new AuthApiError('TripPartner returned an invalid response.', {
      status: response.status,
    })
  }

  if (!response.ok) {
    throw new AuthApiError(
      typeof data.error === 'string' ? data.error : 'The request could not be completed.',
      { status: response.status, details: data.details },
    )
  }

  return data
}

let sessionBootstrapPromise

export const restoreAuthSession = () => {
  if (!sessionBootstrapPromise) {
    sessionBootstrapPromise = (async () => {
      const { csrfToken } = await authRequest('/csrf')
      try {
        const { user } = await authRequest('/me')
        return { user, csrfToken }
      } catch (error) {
        if (error.status !== 401) throw error
      }

      try {
        const refreshed = await authRequest('/refresh', {
          method: 'POST',
          csrfToken,
        })
        return { user: refreshed.user, csrfToken: refreshed.csrfToken }
      } catch (error) {
        if (error.status !== 401) throw error
        return { user: null, csrfToken }
      }
    })().finally(() => {
      sessionBootstrapPromise = null
    })
  }

  return sessionBootstrapPromise
}
