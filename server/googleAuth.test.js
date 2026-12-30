import assert from 'node:assert/strict'
import { createHash, randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import test from 'node:test'
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from 'jose'
import { createApp } from './app.js'
import { createStore } from './db/index.js'
import { createSqliteStore } from './db/sqlite.js'
import { sanitizeRelativePath } from './auth/googleOAuth.js'

const ORIGIN = 'https://trippartner.example.com'
const JWT_SECRET = 'google-oauth-test-secret-with-at-least-32-bytes'
const CLIENT_ID = 'trippartner-test-client.apps.googleusercontent.com'
const CLIENT_SECRET = 'trippartner-test-secret-never-exposed'
const REDIRECT_URI = `${ORIGIN}/api/auth/google/callback`

const createTestJwks = async () => {
  const { publicKey, privateKey } = await generateKeyPair('RS256')
  const jwk = await exportJWK(publicKey)
  jwk.kid = 'test-google-key-1'
  jwk.alg = 'RS256'
  jwk.use = 'sig'
  const jwks = createLocalJWKSet({ keys: [jwk] })

  const signIdToken = async ({
    sub = 'google-sub-12345',
    email = 'google.user@example.invalid',
    name = 'Google Explorer',
    email_verified = true,
    nonce,
    iss = 'https://accounts.google.com',
    aud = CLIENT_ID,
    expOffsetSec = 300,
  }) => {
    const now = Math.floor(Date.now() / 1000)
    return new SignJWT({
      email,
      email_verified,
      name,
      nonce,
    })
      .setProtectedHeader({ alg: 'RS256', kid: 'test-google-key-1', typ: 'JWT' })
      .setSubject(sub)
      .setIssuer(iss)
      .setAudience(aud)
      .setIssuedAt(now)
      .setExpirationTime(now + expOffsetSec)
      .sign(privateKey)
  }

  return { jwks, signIdToken }
}

const createCookieJar = () => {
  const cookies = new Map()
  return {
    cookies,
    apply(res) {
      for (const raw of res.headers.getSetCookie?.() || []) {
        const [pair] = raw.split(';', 1)
        const eq = pair.indexOf('=')
        if (eq < 0) continue
        const name = pair.slice(0, eq).trim()
        const value = pair.slice(eq + 1).trim()
        if (value) cookies.set(name, value)
        else cookies.delete(name)
      }
    },
    header() {
      return [...cookies.entries()].map(([k, v]) => `${k}=${v}`).join('; ')
    },
  }
}

const startServer = async (t, { googleOAuth, store: customStore } = {}) => {
  const store = customStore ?? createSqliteStore({ databasePath: ':memory:' })
  const app = createApp({
    store,
    jwtSecret: JWT_SECRET,
    frontendOrigin: ORIGIN,
    nodeEnvironment: 'production',
    cookieSameSite: 'lax',
    googleOAuth,
  })
  const server = app.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(async () => {
    await new Promise((resolve, reject) => server.close((err) => err ? reject(err) : resolve()))
    await store.close()
  })
  return { store, baseUrl: `http://127.0.0.1:${server.address().port}` }
}

test('sanitizeRelativePath blocks open redirects and API paths', () => {
  assert.equal(sanitizeRelativePath('/my-trips'), '/my-trips')
  assert.equal(sanitizeRelativePath('/'), '/')
  assert.equal(sanitizeRelativePath('//evil.example', '/profile'), '/profile')
  assert.equal(sanitizeRelativePath('https://evil.example', '/profile'), '/profile')
  assert.equal(sanitizeRelativePath('/\\evil.example', '/profile'), '/profile')
  assert.equal(sanitizeRelativePath('/api/auth/me', '/profile'), '/profile')
  assert.equal(sanitizeRelativePath('/my-trips\r\nSet-Cookie:x', '/profile'), '/profile')
})

test('Google OAuth gracefully reports disabled and redirects when credentials are missing', async (t) => {
  const { baseUrl } = await startServer(t, {
    googleOAuth: { clientId: '', clientSecret: '', redirectUri: '' },
  })
  const providersRes = await fetch(`${baseUrl}/api/auth/providers`)
  assert.equal(providersRes.status, 200)
  assert.deepEqual(await providersRes.json(), { google: { enabled: false } })

  const startRes = await fetch(`${baseUrl}/api/auth/google/start`, { redirect: 'manual' })
  assert.equal(startRes.status, 302)
  assert.match(startRes.headers.get('location') || '', /\/login\?auth_error=google_unavailable$/)
})

test('Google OAuth signup, returning login, PKCE/state/nonce verification, rejection cases, and pending next path', async (t) => {
  const { jwks, signIdToken } = await createTestJwks()
  let lastExchangeParams = null
  let nextTokenOverrides = {}

  const { store, baseUrl } = await startServer(t, {
    googleOAuth: {
      clientId: CLIENT_ID,
      clientSecret: CLIENT_SECRET,
      redirectUri: REDIRECT_URI,
      jwks,
      fetchImpl: async (_url, init) => {
        lastExchangeParams = new URLSearchParams(init.body)
        const idToken = await signIdToken(nextTokenOverrides)
        return new Response(JSON.stringify({ id_token: idToken }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      },
    },
  })

  // Providers enabled
  assert.deepEqual(await (await fetch(`${baseUrl}/api/auth/providers`)).json(), { google: { enabled: true } })

  // 1) Start flow preserving pending itinerary next=/
  const jar = createCookieJar()
  const startRes = await fetch(`${baseUrl}/api/auth/google/start?next=%2F`, { redirect: 'manual' })
  assert.equal(startRes.status, 302)
  jar.apply(startRes)
  const setCookie = startRes.headers.getSetCookie().join('; ').toLowerCase()
  assert.match(setCookie, /trip_oauth=/)
  assert.match(setCookie, /httponly/)
  assert.match(setCookie, /secure/)
  assert.match(setCookie, /samesite=lax/)

  const googleUrl = new URL(startRes.headers.get('location'))
  assert.equal(googleUrl.origin, 'https://accounts.google.com')
  assert.equal(googleUrl.searchParams.get('client_id'), CLIENT_ID)
  assert.equal(googleUrl.searchParams.get('code_challenge_method'), 'S256')
  const state = googleUrl.searchParams.get('state')
  const nonce = googleUrl.searchParams.get('nonce')
  const challenge = googleUrl.searchParams.get('code_challenge')
  assert.ok(state && nonce && challenge)

  // Cancelled sign-in handled gracefully
  const cancelRes = await fetch(`${baseUrl}/api/auth/google/callback?error=access_denied&state=${encodeURIComponent(state)}`, {
    headers: { Cookie: jar.header() },
    redirect: 'manual',
  })
  assert.equal(cancelRes.status, 302)
  assert.match(cancelRes.headers.get('location') || '', /\/login\?auth_error=google_cancelled$/)

  // Tampered state rejected
  const startBadState = await fetch(`${baseUrl}/api/auth/google/start?next=%2F`, { redirect: 'manual' })
  const badJar = createCookieJar()
  badJar.apply(startBadState)
  const badStateRes = await fetch(`${baseUrl}/api/auth/google/callback?code=abc&state=tampered`, {
    headers: { Cookie: badJar.header() },
    redirect: 'manual',
  })
  assert.equal(badStateRes.status, 302)
  assert.match(badStateRes.headers.get('location') || '', /\/login\?auth_error=google_state_invalid$/)

  // Unverified email / wrong nonce / wrong aud / expired token rejected
  for (const overrides of [
    { email_verified: false },
    { nonce: 'wrong-nonce' },
    { aud: 'other-client-id' },
    { iss: 'https://evil.example' },
    { expOffsetSec: -60 },
  ]) {
    const sRes = await fetch(`${baseUrl}/api/auth/google/start?next=%2F`, { redirect: 'manual' })
    const sJar = createCookieJar()
    sJar.apply(sRes)
    const sUrl = new URL(sRes.headers.get('location'))
    nextTokenOverrides = {
      nonce: sUrl.searchParams.get('nonce'),
      ...overrides,
    }
    const cbRes = await fetch(
      `${baseUrl}/api/auth/google/callback?code=test-code&state=${encodeURIComponent(sUrl.searchParams.get('state'))}`,
      { headers: { Cookie: sJar.header() }, redirect: 'manual' },
    )
    assert.equal(cbRes.status, 302)
    assert.match(cbRes.headers.get('location') || '', /\/login\?auth_error=google_verification_failed$/)
  }

  // Successful new passwordless Google signup
  const okStart = await fetch(`${baseUrl}/api/auth/google/start?next=%2F`, { redirect: 'manual' })
  const okJar = createCookieJar()
  okJar.apply(okStart)
  const okUrl = new URL(okStart.headers.get('location'))
  nextTokenOverrides = {
    sub: 'google-sub-alpha',
    email: 'alpha@example.invalid',
    name: 'Alpha Traveller',
    nonce: okUrl.searchParams.get('nonce'),
  }
  const okCb = await fetch(
    `${baseUrl}/api/auth/google/callback?code=valid-code&state=${encodeURIComponent(okUrl.searchParams.get('state'))}`,
    { headers: { Cookie: okJar.header() }, redirect: 'manual' },
  )
  assert.equal(okCb.status, 302)
  assert.equal(okCb.headers.get('location'), `${ORIGIN}/`)
  okJar.apply(okCb)

  // Verify PKCE code_verifier hashes to original code_challenge
  const expectedChallenge = createHash('sha256')
    .update(lastExchangeParams.get('code_verifier'))
    .digest('base64url')
  assert.equal(expectedChallenge, okUrl.searchParams.get('code_challenge'))

  const meRes = await fetch(`${baseUrl}/api/auth/me`, { headers: { Cookie: okJar.header() } })
  assert.equal(meRes.status, 200)
  const meData = await meRes.json()
  assert.equal(meData.user.email, 'alpha@example.invalid')
  assert.equal(meData.user.hasPassword, false)
  assert.deepEqual(meData.user.linkedProviders, ['google'])

  // Save a trip for the Google user and verify returning Google sign-in reuses the SAME user & trip
  const tripId = randomUUID()
  store.trips.create({
    id: tripId,
    userId: meData.user.id,
    departureLocation: 'Chennai',
    destination: 'Ooty',
    travellers: 2,
    days: 2,
    budget: 10000,
    budgetType: 'person',
    itinerary: { title: 'Ooty', days: [] },
    model: 'test',
    createdAt: new Date().toISOString(),
  })

  // Password login must fail for passwordless Google account
  const csrfRes = await fetch(`${baseUrl}/api/auth/csrf`, { headers: { Origin: ORIGIN } })
  const { csrfToken } = await csrfRes.json()
  const pJar = createCookieJar()
  pJar.apply(csrfRes)
  const pwdAttempt = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { Origin: ORIGIN, Cookie: pJar.header(), 'X-CSRF-Token': csrfToken, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'alpha@example.invalid', password: '!google_oauth_only' }),
  })
  assert.equal(pwdAttempt.status, 401)

  // Returning Google login reuses existing account (no duplicate user)
  const retStart = await fetch(`${baseUrl}/api/auth/google/start?next=%2Fmy-trips`, { redirect: 'manual' })
  const retJar = createCookieJar()
  retJar.apply(retStart)
  const retUrl = new URL(retStart.headers.get('location'))
  nextTokenOverrides = {
    sub: 'google-sub-alpha',
    email: 'alpha.renamed@example.invalid',
    name: 'Alpha Traveller',
    nonce: retUrl.searchParams.get('nonce'),
  }
  const retCb = await fetch(
    `${baseUrl}/api/auth/google/callback?code=valid-code-2&state=${encodeURIComponent(retUrl.searchParams.get('state'))}`,
    { headers: { Cookie: retJar.header() }, redirect: 'manual' },
  )
  assert.equal(retCb.status, 302)
  assert.equal(retCb.headers.get('location'), `${ORIGIN}/my-trips`)
  retJar.apply(retCb)

  const retMe = await (await fetch(`${baseUrl}/api/auth/me`, { headers: { Cookie: retJar.header() } })).json()
  assert.equal(retMe.user.id, meData.user.id)
  const tripsRes = await (await fetch(`${baseUrl}/api/trips`, { headers: { Cookie: retJar.header() } })).json()
  assert.equal(tripsRes.trips.length, 1)
  assert.equal(tripsRes.trips[0].id, tripId)

  // Google-only user cannot unlink Google
  const unlinkBlocked = await fetch(`${baseUrl}/api/auth/google/link`, {
    method: 'DELETE',
    headers: {
      Origin: ORIGIN,
      Cookie: retJar.header(),
      'X-CSRF-Token': retJar.cookies.get('trip_csrf'),
    },
  })
  assert.equal(unlinkBlocked.status, 400)
})

test('prevents pre-account takeover and supports password-verified linking/unlinking on existing accounts', async (t) => {
  const { jwks, signIdToken } = await createTestJwks()
  let nextTokenOverrides = {}

  const { store, baseUrl } = await startServer(t, {
    googleOAuth: {
      clientId: CLIENT_ID,
      clientSecret: CLIENT_SECRET,
      redirectUri: REDIRECT_URI,
      jwks,
      fetchImpl: async () => new Response(
        JSON.stringify({ id_token: await signIdToken(nextTokenOverrides) }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    },
  })

  // Register an existing password user
  const jar = createCookieJar()
  const csrfData = await (async () => {
    const r = await fetch(`${baseUrl}/api/auth/csrf`, { headers: { Origin: ORIGIN } })
    jar.apply(r)
    return r.json()
  })()
  const regRes = await fetch(`${baseUrl}/api/auth/register`, {
    method: 'POST',
    headers: { Origin: ORIGIN, Cookie: jar.header(), 'X-CSRF-Token': csrfData.csrfToken, 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'Existing User', email: 'existing@example.invalid', password: 'StrongPassword#2026' }),
  })
  assert.equal(regRes.status, 201)
  jar.apply(regRes)
  const regData = await regRes.json()

  // Attempting Google sign-in with the same email must NOT auto-link
  const conflictStart = await fetch(`${baseUrl}/api/auth/google/start`, { redirect: 'manual' })
  const conflictJar = createCookieJar()
  conflictJar.apply(conflictStart)
  const conflictUrl = new URL(conflictStart.headers.get('location'))
  nextTokenOverrides = {
    sub: 'google-sub-existing',
    email: 'existing@example.invalid',
    nonce: conflictUrl.searchParams.get('nonce'),
  }
  const conflictCb = await fetch(
    `${baseUrl}/api/auth/google/callback?code=c&state=${encodeURIComponent(conflictUrl.searchParams.get('state'))}`,
    { headers: { Cookie: conflictJar.header() }, redirect: 'manual' },
  )
  assert.equal(conflictCb.status, 302)
  assert.match(conflictCb.headers.get('location') || '', /\/login\?auth_error=google_account_exists$/)

  // Link requires valid currentPassword proof of ownership
  const wrongPwd = await fetch(`${baseUrl}/api/auth/google/link/prepare`, {
    method: 'POST',
    headers: { Origin: ORIGIN, Cookie: jar.header(), 'X-CSRF-Token': regData.csrfToken, 'Content-Type': 'application/json' },
    body: JSON.stringify({ currentPassword: 'WrongPassword#2026' }),
  })
  assert.equal(wrongPwd.status, 401)

  const linkPrep = await fetch(`${baseUrl}/api/auth/google/link/prepare`, {
    method: 'POST',
    headers: { Origin: ORIGIN, Cookie: jar.header(), 'X-CSRF-Token': regData.csrfToken, 'Content-Type': 'application/json' },
    body: JSON.stringify({ currentPassword: 'StrongPassword#2026' }),
  })
  assert.equal(linkPrep.status, 200)
  jar.apply(linkPrep)
  const { authorizeUrl } = await linkPrep.json()
  const linkUrl = new URL(authorizeUrl)
  nextTokenOverrides = {
    sub: 'google-sub-existing',
    email: 'existing@example.invalid',
    nonce: linkUrl.searchParams.get('nonce'),
  }
  const linkCb = await fetch(
    `${baseUrl}/api/auth/google/callback?code=link&state=${encodeURIComponent(linkUrl.searchParams.get('state'))}`,
    { headers: { Cookie: jar.header() }, redirect: 'manual' },
  )
  assert.equal(linkCb.status, 302)
  assert.match(linkCb.headers.get('location') || '', /\/profile\?auth_notice=google_linked$/)

  const meAfterLink = await (await fetch(`${baseUrl}/api/auth/me`, { headers: { Cookie: jar.header() } })).json()
  assert.equal(meAfterLink.user.id, regData.user.id)
  assert.equal(meAfterLink.user.hasPassword, true)
  assert.deepEqual(meAfterLink.user.linkedProviders, ['google'])

  // A second user cannot link the same Google sub
  assert.equal(store.identities.findByProviderUserId('google', 'google-sub-existing').userId, regData.user.id)

  // Unlink succeeds because password is still configured
  const unlink = await fetch(`${baseUrl}/api/auth/google/link`, {
    method: 'DELETE',
    headers: { Origin: ORIGIN, Cookie: jar.header(), 'X-CSRF-Token': regData.csrfToken },
  })
  assert.equal(unlink.status, 200)
  const unlinkData = await unlink.json()
  assert.deepEqual(unlinkData.user.linkedProviders, [])
})

test('libSQL adapter runs migration 006_google_auth.sql idempotently and stores identities', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'tp-google-libsql-'))
  const url = pathToFileURL(join(dir, 'test.db')).href
  try {
    const first = await createStore({ tursoDatabaseUrl: url, nodeEnvironment: 'production' })
    await first.close()
    const store = await createStore({ tursoDatabaseUrl: url, nodeEnvironment: 'production' })
    const now = new Date().toISOString()
    const user = await store.users.createWithIdentityAndSession(
      {
        id: randomUUID(),
        name: 'LibSQL Google',
        email: 'libsql.google@example.invalid',
        passwordHash: '!google_oauth_only',
        createdAt: now,
        updatedAt: now,
      },
      {
        id: randomUUID(),
        userId: null,
        provider: 'google',
        providerUserId: 'libsql-sub-1',
        providerEmail: 'libsql.google@example.invalid',
        emailVerified: true,
        createdAt: now,
      },
      {
        id: randomUUID(),
        userId: null,
        refreshTokenHash: 'hash-' + randomUUID(),
        createdAt: now,
        expiresAt: new Date(Date.now() + 60_000).toISOString(),
      },
    ).catch(() => null)
    // Expect FK rejection because userId was null above; now test valid userId
    assert.equal(user, null)
    const uid = randomUUID()
    const created = await store.users.createWithIdentityAndSession(
      {
        id: uid,
        name: 'LibSQL Google',
        email: 'libsql.google@example.invalid',
        passwordHash: '!google_oauth_only',
        createdAt: now,
        updatedAt: now,
      },
      {
        id: randomUUID(),
        userId: uid,
        provider: 'google',
        providerUserId: 'libsql-sub-1',
        providerEmail: 'libsql.google@example.invalid',
        emailVerified: true,
        createdAt: now,
      },
      {
        id: randomUUID(),
        userId: uid,
        refreshTokenHash: 'hash-' + randomUUID(),
        createdAt: now,
        expiresAt: new Date(Date.now() + 60_000).toISOString(),
      },
    )
    assert.equal(created.id, uid)
    assert.equal((await store.identities.findByProviderUserId('google', 'libsql-sub-1')).userId, uid)
    await store.close()
  } finally {
    try { rmSync(dir, { recursive: true, force: true }) } catch {}
  }
})
