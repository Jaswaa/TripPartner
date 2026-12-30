import assert from 'node:assert/strict'
import { once } from 'node:events'
import test from 'node:test'
import { createApp } from './app.js'
import { createSqliteStore } from './db/sqlite.js'
import { issueAccessToken } from './auth/tokens.js'

const FRONTEND_ORIGIN = 'http://localhost:5173'
const JWT_SECRET = 'test-secret-with-at-least-thirty-two-bytes'

const createCookieJar = () => {
  const cookies = new Map()

  return {
    apply(response) {
      for (const header of response.headers.getSetCookie()) {
        const [cookie] = header.split(';', 1)
        const separator = cookie.indexOf('=')
        if (separator < 0) continue

        const name = cookie.slice(0, separator)
        const value = cookie.slice(separator + 1)
        if (value) cookies.set(name, value)
        else cookies.delete(name)
      }
    },
    header() {
      return [...cookies.entries()]
        .map(([name, value]) => `${name}=${value}`)
        .join('; ')
    },
    get(name) {
      return cookies.get(name)
    },
    set(name, value) {
      cookies.set(name, value)
    },
    delete(name) {
      cookies.delete(name)
    },
  }
}

const startTestServer = async (testContext, {
  nodeEnvironment = 'test',
} = {}) => {
  const store = createSqliteStore({ databasePath: ':memory:' })
  const app = createApp({
    store,
    jwtSecret: JWT_SECRET,
    frontendOrigin: FRONTEND_ORIGIN,
    nodeEnvironment,
    cookieSameSite: 'lax',
  })
  const server = app.listen(0)
  await once(server, 'listening')
  const { port } = server.address()

  testContext.after(async () => {
    await new Promise((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve())
    })
    store.close()
  })

  return {
    store,
    url: `http://127.0.0.1:${port}`,
  }
}

const send = async (url, jar, path, {
  method = 'GET',
  body,
  csrfToken,
} = {}) => {
  const headers = { Origin: FRONTEND_ORIGIN }
  if (jar.header()) headers.Cookie = jar.header()
  if (csrfToken) headers['X-CSRF-Token'] = csrfToken
  if (body !== undefined) headers['Content-Type'] = 'application/json'

  const response = await fetch(`${url}/api/auth${path}`, {
    method,
    headers,
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  })
  jar.apply(response)
  return response
}

const sendTripRequest = async (url, jar, body, csrfToken) => {
  const headers = {
    'Content-Type': 'application/json',
    Origin: FRONTEND_ORIGIN,
  }
  if (jar?.header()) headers.Cookie = jar.header()
  if (csrfToken) headers['X-CSRF-Token'] = csrfToken
  return fetch(`${url}/api/itinerary`, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
  })
}

const getCsrfToken = async (url, jar) => {
  const response = await send(url, jar, '/csrf')
  assert.equal(response.status, 200)
  return (await response.json()).csrfToken
}

const register = async (url, jar, csrfToken, {
  name = 'Trip Partner User',
  email = 'traveller@example.com',
  password = 'correct horse battery staple',
} = {}) => send(url, jar, '/register', {
  method: 'POST',
  csrfToken,
  body: { name, email, password },
})

test('registration normalizes email, stores a scrypt hash, and sets HttpOnly cookies', async (context) => {
  const { store, url } = await startTestServer(context)
  const jar = createCookieJar()
  const csrfToken = await getCsrfToken(url, jar)

  const response = await register(url, jar, csrfToken, { email: '  TRAVELLER@Example.com ' })
  assert.equal(response.status, 201)
  const data = await response.json()

  assert.equal(data.user.email, 'traveller@example.com')
  assert.equal(Object.hasOwn(data.user, 'passwordHash'), false)
  assert.equal(data.csrfToken.length > 0, true)
  assert.match(store.users.findByEmail('traveller@example.com').passwordHash, /^scrypt\$/)

  const cookies = response.headers.getSetCookie().map((header) => header.toLowerCase())
  assert.ok(cookies.some((cookie) => cookie.startsWith('trip_access=') && cookie.includes('httponly')))
  assert.ok(cookies.some((cookie) => cookie.startsWith('trip_refresh=') && cookie.includes('httponly')))
  assert.ok(cookies.some((cookie) => cookie.startsWith('trip_csrf=') && !cookie.includes('httponly')))
  assert.equal(response.headers.get('access-control-allow-credentials'), 'true')

  const duplicateResponse = await register(url, jar, data.csrfToken)
  assert.equal(duplicateResponse.status, 409)
})

test('login, refresh, profile updates, and logout protect the current user session', async (context) => {
  const { store, url } = await startTestServer(context)
  const accountJar = createCookieJar()
  const registrationCsrf = await getCsrfToken(url, accountJar)
  const registration = await register(url, accountJar, registrationCsrf)
  assert.equal(registration.status, 201)

  const jar = createCookieJar()
  const csrfToken = await getCsrfToken(url, jar)
  const invalidLogin = await send(url, jar, '/login', {
    method: 'POST',
    csrfToken,
    body: { email: 'traveller@example.com', password: 'incorrect password' },
  })
  assert.equal(invalidLogin.status, 401)

  const login = await send(url, jar, '/login', {
    method: 'POST',
    csrfToken,
    body: { email: ' TRAVELLER@example.com ', password: 'correct horse battery staple' },
  })
  assert.equal(login.status, 200)
  const loginData = await login.json()
  const originalRefreshToken = jar.get('trip_refresh')

  const protectedProfile = await send(url, jar, '/me')
  assert.equal(protectedProfile.status, 200)
  assert.equal((await protectedProfile.json()).user.id, loginData.user.id)

  const profileUpdate = await send(url, jar, '/me', {
    method: 'PATCH',
    csrfToken: loginData.csrfToken,
    body: { name: 'Updated Traveller' },
  })
  assert.equal(profileUpdate.status, 200)
  assert.equal((await profileUpdate.json()).user.name, 'Updated Traveller')

  jar.delete('trip_access')
  const refresh = await send(url, jar, '/refresh', {
    method: 'POST',
    csrfToken: loginData.csrfToken,
  })
  assert.equal(refresh.status, 200)
  assert.notEqual(jar.get('trip_refresh'), originalRefreshToken)
  assert.equal((await send(url, jar, '/me')).status, 200)

  const logoutCsrf = (await refresh.json()).csrfToken
  const stillValidAccess = jar.get('trip_access')
  const logout = await send(url, jar, '/logout', {
    method: 'POST',
    csrfToken: logoutCsrf,
  })
  assert.equal(logout.status, 200)
  assert.equal(jar.get('trip_access'), undefined)

  const revokedAccess = createCookieJar()
  revokedAccess.set('trip_access', stillValidAccess)
  assert.equal((await send(url, revokedAccess, '/me')).status, 401)

  const storedUser = store.users.findByEmail('traveller@example.com')
  assert.equal(storedUser.name, 'Updated Traveller')
})

test('rejects protected requests without a session and blocks CSRF or origin failures', async (context) => {
  const { url } = await startTestServer(context)
  const jar = createCookieJar()
  const csrfToken = await getCsrfToken(url, jar)

  assert.equal((await send(url, jar, '/me')).status, 401)

  const missingCsrf = await send(url, jar, '/register', {
    method: 'POST',
    body: {
      name: 'No Token User',
      email: 'no-token@example.com',
      password: 'correct horse battery staple',
    },
  })
  assert.equal(missingCsrf.status, 403)

  const invalidOrigin = await fetch(`${url}/api/auth/register`, {
    method: 'POST',
    headers: {
      Origin: 'https://untrusted.example',
      Cookie: jar.header(),
      'X-CSRF-Token': csrfToken,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      name: 'Wrong Origin',
      email: 'wrong-origin@example.com',
      password: 'correct horse battery staple',
    }),
  })
  assert.equal(invalidOrigin.status, 403)
})

test('requires HTTPS for production auth cookies', async (context) => {
  const { url } = await startTestServer(context, { nodeEnvironment: 'production' })
  const jar = createCookieJar()
  const csrfToken = await getCsrfToken(url, jar)
  const response = await register(url, jar, csrfToken)

  assert.equal(response.status, 201)
  const cookies = response.headers.getSetCookie().map((header) => header.toLowerCase())
  assert.ok(cookies.every((cookie) => cookie.includes('secure')))
  assert.ok(cookies.every((cookie) => cookie.includes('samesite=lax')))
})

test('profile updates cannot select a different user ID', async (context) => {
  const { url } = await startTestServer(context)
  const jar = createCookieJar()
  const csrfToken = await getCsrfToken(url, jar)
  const response = await register(url, jar, csrfToken)
  const data = await response.json()

  const update = await send(url, jar, '/me', {
    method: 'PATCH',
    csrfToken: data.csrfToken,
    body: { userId: 'another-user', name: 'Changed' },
  })

  assert.equal(update.status, 400)
  assert.equal((await update.json()).user, undefined)
})

test('itinerary generation requires a valid session and CSRF token', async (context) => {
  const { url } = await startTestServer(context)

  const anonymousGeneration = await sendTripRequest(url, null, { mode: 'itinerary' })
  assert.equal(anonymousGeneration.status, 401)
  assert.equal((await sendTripRequest(url, null, {})).status, 401)

  const publicRecommendations = await sendTripRequest(url, null, { mode: 'recommendations' })
  assert.equal(publicRecommendations.status, 403)

  const jar = createCookieJar()
  const csrfToken = await getCsrfToken(url, jar)
  const publicWithCsrf = await sendTripRequest(url, jar, { mode: 'recommendations' }, csrfToken)
  assert.equal(publicWithCsrf.status, 400)

  const registration = await register(url, jar, csrfToken)
  assert.equal(registration.status, 201)
  const { csrfToken: authenticatedCsrf } = await registration.json()

  const missingCsrf = await sendTripRequest(url, jar, { mode: 'itinerary' })
  assert.equal(missingCsrf.status, 403)

  const authenticatedRequest = await sendTripRequest(
    url,
    jar,
    { mode: 'itinerary' },
    authenticatedCsrf,
  )
  assert.equal(authenticatedRequest.status, 400)
})

test('an expired access token cannot generate an itinerary', async (context) => {
  const { url } = await startTestServer(context)
  const expiredToken = await issueAccessToken({
    userId: 'expired-user',
    sessionId: 'expired-session',
    secret: JWT_SECRET,
    now: Date.now() - (16 * 60 * 1000),
  })
  const jar = createCookieJar()
  jar.set('trip_access', expiredToken)

  const response = await sendTripRequest(url, jar, { mode: 'itinerary' })

  assert.equal(response.status, 401)
  assert.match((await response.json()).error, /session|authenticated/i)
})

test('generated trip storage is scoped to its owning user', async (context) => {
  const { store, url } = await startTestServer(context)
  const jar = createCookieJar()
  const csrfToken = await getCsrfToken(url, jar)
  const registration = await register(url, jar, csrfToken)
  const { user } = await registration.json()
  const trip = {
    id: 'trip-1',
    userId: user.id,
    departureLocation: 'Bengaluru',
    destination: 'Mysuru',
    travellers: 2,
    days: 2,
    budget: 12000,
    budgetType: 'person',
    itinerary: { title: 'Weekend trip', days: [] },
    model: 'test-model',
    createdAt: new Date().toISOString(),
  }

  store.trips.create(trip)

  assert.deepEqual(store.trips.listByUser(user.id).map((savedTrip) => savedTrip.id), ['trip-1'])
  assert.deepEqual(store.trips.listByUser('another-user'), [])
})

test('rate limits repeated authentication attempts per account and per IP with Retry-After header', async (context) => {
  const { url } = await startTestServer(context)
  const jar = createCookieJar()
  const csrfToken = await getCsrfToken(url, jar)

  // Account-level limit triggers after 10 attempts for the same email
  for (let i = 0; i < 10; i += 1) {
    const res = await send(url, jar, '/login', {
      method: 'POST',
      csrfToken,
      body: { email: 'target@example.com', password: 'wrong password value' },
    })
    assert.equal(res.status, 401)
  }
  const accountLimited = await send(url, jar, '/login', {
    method: 'POST',
    csrfToken,
    body: { email: 'target@example.com', password: 'wrong password value' },
  })
  assert.equal(accountLimited.status, 429)
  assert.ok(Number(accountLimited.headers.get('retry-after')) >= 1)

  // IP-level limit triggers after 40 total attempts across distinct emails (11 already consumed above)
  for (let i = 0; i < 29; i += 1) {
    const res = await send(url, jar, '/login', {
      method: 'POST',
      csrfToken,
      body: { email: `missing-${i}@example.com`, password: 'wrong password value' },
    })
    assert.equal(res.status, 401)
  }

  const ipLimited = await send(url, jar, '/login', {
    method: 'POST',
    csrfToken,
    body: { email: 'missing-final@example.com', password: 'wrong password value' },
  })
  assert.equal(ipLimited.status, 429)
  assert.ok(Number(ipLimited.headers.get('retry-after')) >= 1)
})

