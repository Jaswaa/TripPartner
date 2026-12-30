import assert from 'node:assert/strict'
import { createHash, randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import test from 'node:test'
import { createApp } from './app.js'
import { hashPassword } from './auth/crypto.js'
import { OAUTH_ONLY_PASSWORD_HASH } from './auth/googleOAuth.js'
import {
  buildPasswordResetEmail,
  createPasswordResetToken,
  hashPasswordResetToken,
  PASSWORD_RESET_TTL_MS,
  sendBrevoEmail,
} from './auth/passwordReset.js'
import { createStore } from './db/index.js'
import { createSqliteStore } from './db/sqlite.js'

const ORIGIN = 'https://trippartner.example.com'
const JWT_SECRET = 'password-reset-test-secret-with-at-least-32-bytes'
const BREVO_KEY = 'test-brevo-api-key-never-real'
const FROM_EMAIL = 'noreply@example.invalid'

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

const startServer = async (t, { passwordResetEmail, authRateLimit } = {}) => {
  const store = createSqliteStore({ databasePath: ':memory:' })
  const app = createApp({
    store,
    jwtSecret: JWT_SECRET,
    frontendOrigin: ORIGIN,
    nodeEnvironment: 'production',
    cookieSameSite: 'lax',
    authRateLimit,
    passwordResetEmail,
  })
  const server = app.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(async () => {
    await new Promise((resolve, reject) => server.close((err) => err ? reject(err) : resolve()))
    await store.close()
  })
  return { store, baseUrl: `http://127.0.0.1:${server.address().port}` }
}

const getCsrf = async (baseUrl, jar) => {
  const res = await fetch(`${baseUrl}/api/auth/csrf`, { headers: { Cookie: jar.header() } })
  jar.apply(res)
  const data = await res.json()
  return data.csrfToken
}

const registerUser = async (baseUrl, jar, { name, email, password }) => {
  const csrf = await getCsrf(baseUrl, jar)
  const res = await fetch(`${baseUrl}/api/auth/register`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Origin: ORIGIN,
      Cookie: jar.header(),
      'X-CSRF-Token': csrf,
    },
    body: JSON.stringify({ name, email, password }),
  })
  jar.apply(res)
  assert.equal(res.status, 201)
  return res.json()
}

const loginUser = async (baseUrl, jar, { email, password }) => {
  const csrf = await getCsrf(baseUrl, jar)
  const res = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Origin: ORIGIN,
      Cookie: jar.header(),
      'X-CSRF-Token': csrf,
    },
    body: JSON.stringify({ email, password }),
  })
  jar.apply(res)
  return res
}

test('buildPasswordResetEmail escapes HTML in user names and states 15-minute expiry', () => {
  const email = buildPasswordResetEmail({
    name: '<script>alert(1)</script> Explorer',
    resetUrl: 'https://trippartner.example.com/reset-password?token=abc',
  })
  assert.equal(email.subject, 'Reset your TripPartner password')
  assert.ok(email.htmlContent.includes('&lt;script&gt;alert(1)&lt;/script&gt;'))
  assert.ok(!email.htmlContent.includes('<script>'))
  assert.match(email.htmlContent, /15 minutes/i)
  assert.match(email.textContent, /15 minutes/i)
})

test('sendBrevoEmail posts to Brevo HTTPS API with api-key header and handles errors safely', async () => {
  const captured = []
  const fakeFetch = async (url, init) => {
    captured.push({ url, init })
    return new Response(JSON.stringify({ messageId: 'msg-1' }), { status: 201 })
  }

  await sendBrevoEmail({
    config: {
      apiKey: BREVO_KEY,
      fromEmail: FROM_EMAIL,
      fromName: 'TripPartner',
      enabled: true,
      fetchImpl: fakeFetch,
    },
    toEmail: 'user@example.invalid',
    toName: 'Alice',
    subject: 'Test Subject',
    htmlContent: '<p>Hi</p>',
    textContent: 'Hi',
  })

  assert.equal(captured.length, 1)
  assert.equal(captured[0].url, 'https://api.brevo.com/v3/smtp/email')
  assert.equal(captured[0].init.method, 'POST')
  assert.equal(captured[0].init.headers['api-key'], BREVO_KEY)
  const payload = JSON.parse(captured[0].init.body)
  assert.equal(payload.sender.email, FROM_EMAIL)
  assert.equal(payload.to[0].email, 'user@example.invalid')
})

test('gracefully disables password reset when Brevo credentials are missing', async (t) => {
  const { baseUrl } = await startServer(t, {
    passwordResetEmail: { apiKey: '', fromEmail: '' },
  })
  const providersRes = await fetch(`${baseUrl}/api/auth/providers`)
  assert.equal(providersRes.status, 200)
  const providers = await providersRes.json()
  assert.equal(providers.passwordReset.enabled, false)

  const jar = createCookieJar()
  const csrf = await getCsrf(baseUrl, jar)
  const res = await fetch(`${baseUrl}/api/auth/forgot-password`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Origin: ORIGIN,
      Cookie: jar.header(),
      'X-CSRF-Token': csrf,
    },
    body: JSON.stringify({ email: 'missing@example.invalid' }),
  })
  assert.equal(res.status, 503)
})

test('full forgot/reset flow hashes tokens, enforces 15m expiry, revokes sessions, and preserves trips & Google link', async (t) => {
  const sentEmails = []
  const { store, baseUrl } = await startServer(t, {
    passwordResetEmail: {
      apiKey: BREVO_KEY,
      fromEmail: FROM_EMAIL,
      sendMail: async (msg) => { sentEmails.push(msg) },
    },
  })

  const jar1 = createCookieJar()
  const reg = await registerUser(baseUrl, jar1, {
    name: 'Traveler One',
    email: 'traveler@example.invalid',
    password: 'OldStrongPassword!1',
  })

  // Second device session + linked Google identity + saved trip
  const jar2 = createCookieJar()
  assert.equal((await loginUser(baseUrl, jar2, {
    email: 'traveler@example.invalid',
    password: 'OldStrongPassword!1',
  })).status, 200)

  store.identities.create({
    id: randomUUID(),
    userId: reg.user.id,
    provider: 'google',
    providerUserId: 'google-sub-keep',
    providerEmail: 'traveler@example.invalid',
    emailVerified: true,
    createdAt: new Date().toISOString(),
  })
  const trip = store.trips.create({
    id: randomUUID(),
    userId: reg.user.id,
    departureLocation: 'Chennai',
    destination: 'Munnar',
    travellers: 2,
    days: 3,
    budget: 15000,
    budgetType: 'total',
    itinerary: { days: [] },
    model: 'test-model',
    createdAt: new Date().toISOString(),
  })

  // Request reset
  const reqJar = createCookieJar()
  const csrf = await getCsrf(baseUrl, reqJar)
  const forgotRes = await fetch(`${baseUrl}/api/auth/forgot-password`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Origin: ORIGIN,
      Cookie: reqJar.header(),
      'X-CSRF-Token': csrf,
    },
    body: JSON.stringify({ email: 'TRAVELER@example.invalid' }),
  })
  assert.equal(forgotRes.status, 202)
  const forgotBody = await forgotRes.json()
  assert.equal(sentEmails.length, 1)

  const match = sentEmails[0].textContent.match(/token=([A-Za-z0-9_-]{43})/)
  assert.ok(match, 'Reset email must include a 43-char base64url token')
  const rawToken = match[1]
  const expectedHash = createHash('sha256').update(rawToken).digest('hex')

  // Verify DB stores ONLY hashed token and expires in 15 minutes
  assert.equal(store.passwordResets.findByTokenHash(rawToken), null)
  const dbRecord = store.passwordResets.findByTokenHash(expectedHash)
  assert.ok(dbRecord)
  const ttlMs = new Date(dbRecord.expiresAt).getTime() - new Date(dbRecord.createdAt).getTime()
  assert.equal(ttlMs, PASSWORD_RESET_TTL_MS)

  // Non-existent email returns exact same 202 body (no enumeration)
  const unknownRes = await fetch(`${baseUrl}/api/auth/forgot-password`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Origin: ORIGIN,
      Cookie: reqJar.header(),
      'X-CSRF-Token': csrf,
    },
    body: JSON.stringify({ email: 'nobody@example.invalid' }),
  })
  assert.equal(unknownRes.status, 202)
  assert.deepEqual(await unknownRes.json(), forgotBody)
  assert.equal(sentEmails.length, 1)

  // Reset password
  const resetRes = await fetch(`${baseUrl}/api/auth/reset-password`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Origin: ORIGIN,
      Cookie: reqJar.header(),
      'X-CSRF-Token': csrf,
    },
    body: JSON.stringify({ token: rawToken, password: 'BrandNewPassword!234' }),
  })
  assert.equal(resetRes.status, 200)

  // Reusing the same token must fail (single-use)
  const resetCsrf = (await resetRes.json()).csrfToken
  reqJar.apply(resetRes)
  const replayRes = await fetch(`${baseUrl}/api/auth/reset-password`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Origin: ORIGIN,
      Cookie: reqJar.header(),
      'X-CSRF-Token': resetCsrf,
    },
    body: JSON.stringify({ token: rawToken, password: 'AnotherPassword!567' }),
  })
  assert.equal(replayRes.status, 400)

  // Both existing sessions must be revoked
  const me1 = await fetch(`${baseUrl}/api/auth/me`, { headers: { Cookie: jar1.header() } })
  const me2 = await fetch(`${baseUrl}/api/auth/me`, { headers: { Cookie: jar2.header() } })
  assert.equal(me1.status, 401)
  assert.equal(me2.status, 401)

  // Old password rejected; new password works
  const badLogin = await loginUser(baseUrl, createCookieJar(), {
    email: 'traveler@example.invalid',
    password: 'OldStrongPassword!1',
  })
  assert.equal(badLogin.status, 401)

  const goodLogin = await loginUser(baseUrl, createCookieJar(), {
    email: 'traveler@example.invalid',
    password: 'BrandNewPassword!234',
  })
  assert.equal(goodLogin.status, 200)

  // Google link and saved trips remain intact
  assert.equal(store.identities.listByUserId(reg.user.id)[0].provider, 'google')
  assert.equal(store.trips.findByIdForUser(reg.user.id, trip.id).destination, 'Munnar')
})

test('previous reset tokens are invalidated when a new link is issued, and expired tokens fail', async (t) => {
  const sentEmails = []
  const { store, baseUrl } = await startServer(t, {
    passwordResetEmail: {
      apiKey: BREVO_KEY,
      fromEmail: FROM_EMAIL,
      sendMail: async (msg) => { sentEmails.push(msg) },
    },
  })

  const jar = createCookieJar()
  const reg = await registerUser(baseUrl, jar, {
    name: 'Repeat Requester',
    email: 'repeat@example.invalid',
    password: 'InitialPassword!123',
  })
  const csrf = await getCsrf(baseUrl, jar)

  // Issue 2 tokens
  for (let i = 0; i < 2; i += 1) {
    const r = await fetch(`${baseUrl}/api/auth/forgot-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: jar.header(), 'X-CSRF-Token': csrf },
      body: JSON.stringify({ email: 'repeat@example.invalid' }),
    })
    assert.equal(r.status, 202)
  }
  const firstToken = sentEmails[0].textContent.match(/token=([A-Za-z0-9_-]{43})/)[1]
  const secondToken = sentEmails[1].textContent.match(/token=([A-Za-z0-9_-]{43})/)[1]
  assert.notEqual(firstToken, secondToken)

  // First token is invalidated
  const firstReset = await fetch(`${baseUrl}/api/auth/reset-password`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: jar.header(), 'X-CSRF-Token': csrf },
    body: JSON.stringify({ token: firstToken, password: 'UpdatedPassword!456' }),
  })
  assert.equal(firstReset.status, 400)

  // Manually insert an expired token and ensure rejection
  const expiredRaw = createPasswordResetToken()
  const past = new Date(Date.now() - 60_000).toISOString()
  store.passwordResets.create({
    id: randomUUID(),
    userId: reg.user.id,
    tokenHash: hashPasswordResetToken(expiredRaw),
    createdAt: new Date(Date.now() - 16 * 60_000).toISOString(),
    expiresAt: past,
    requestedIpHash: 'test',
  })
  const expiredRes = await fetch(`${baseUrl}/api/auth/reset-password`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: jar.header(), 'X-CSRF-Token': csrf },
    body: JSON.stringify({ token: expiredRaw, password: 'UpdatedPassword!456' }),
  })
  assert.equal(expiredRes.status, 400)

  // Latest valid token succeeds
  const secondReset = await fetch(`${baseUrl}/api/auth/reset-password`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: jar.header(), 'X-CSRF-Token': csrf },
    body: JSON.stringify({ token: secondToken, password: 'UpdatedPassword!456' }),
  })
  assert.equal(secondReset.status, 200)
})

test('Google-only accounts receive sign-in reminder with no reset token and cannot have password set via reset', async (t) => {
  const sentEmails = []
  const { store, baseUrl } = await startServer(t, {
    passwordResetEmail: {
      apiKey: BREVO_KEY,
      fromEmail: FROM_EMAIL,
      sendMail: async (msg) => { sentEmails.push(msg) },
    },
  })

  const uid = randomUUID()
  const now = new Date().toISOString()
  store.users.createWithIdentityAndSession(
    {
      id: uid,
      name: 'Google Only User',
      email: 'googleonly@example.invalid',
      passwordHash: OAUTH_ONLY_PASSWORD_HASH,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: randomUUID(),
      userId: uid,
      provider: 'google',
      providerUserId: 'google-only-sub',
      providerEmail: 'googleonly@example.invalid',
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

  const jar = createCookieJar()
  const csrf = await getCsrf(baseUrl, jar)
  const res = await fetch(`${baseUrl}/api/auth/forgot-password`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: jar.header(), 'X-CSRF-Token': csrf },
    body: JSON.stringify({ email: 'googleonly@example.invalid' }),
  })
  assert.equal(res.status, 202)
  assert.equal(sentEmails.length, 1)
  assert.equal(sentEmails[0].subject, 'Sign in to TripPartner with Google')
  assert.ok(!sentEmails[0].textContent.includes('token='))

  // Even if a reset token row were inserted directly, reset must refuse and preserve OAUTH_ONLY_PASSWORD_HASH
  const rogueRaw = createPasswordResetToken()
  store.passwordResets.create({
    id: randomUUID(),
    userId: uid,
    tokenHash: hashPasswordResetToken(rogueRaw),
    createdAt: now,
    expiresAt: new Date(Date.now() + PASSWORD_RESET_TTL_MS).toISOString(),
    requestedIpHash: 'test',
  })
  const rogueRes = await fetch(`${baseUrl}/api/auth/reset-password`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: jar.header(), 'X-CSRF-Token': csrf },
    body: JSON.stringify({ token: rogueRaw, password: 'AttackerPassword!999' }),
  })
  assert.equal(rogueRes.status, 400)
  assert.equal(store.users.findById(uid).passwordHash, OAUTH_ONLY_PASSWORD_HASH)
})

test('blocks CSRF/Origin bypass, enforces per-email silent limit and per-IP 429, and invalidates token on mail failure', async (t) => {
  let failMail = false
  const sentEmails = []
  const { store, baseUrl } = await startServer(t, {
    passwordResetEmail: {
      apiKey: BREVO_KEY,
      fromEmail: FROM_EMAIL,
      sendMail: async (msg) => {
        if (failMail) throw new Error('Brevo unavailable')
        sentEmails.push(msg)
      },
    },
    authRateLimit: { forgotIpMaxRequests: 5, forgotEmailMaxRequests: 2 },
  })

  const jar = createCookieJar()
  const reg = await registerUser(baseUrl, jar, {
    name: 'Abuse Test',
    email: 'abuse@example.invalid',
    password: 'SafePassword!1234',
  })
  const csrf = await getCsrf(baseUrl, jar)

  // Missing Origin rejected
  const badOrigin = await fetch(`${baseUrl}/api/auth/forgot-password`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: jar.header(), 'X-CSRF-Token': csrf },
    body: JSON.stringify({ email: 'abuse@example.invalid' }),
  })
  assert.equal(badOrigin.status, 403)

  // Delivery failure invalidates newly created token while returning 202
  failMail = true
  const failRes = await fetch(`${baseUrl}/api/auth/forgot-password`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: jar.header(), 'X-CSRF-Token': csrf },
    body: JSON.stringify({ email: 'abuse@example.invalid' }),
  })
  assert.equal(failRes.status, 202)
  assert.equal(store.passwordResets.invalidateForUser(reg.user.id, new Date().toISOString()), 0)

  // Per-email silent throttle suppresses extra sends without leaking 429
  failMail = false
  const send2 = await fetch(`${baseUrl}/api/auth/forgot-password`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: jar.header(), 'X-CSRF-Token': csrf },
    body: JSON.stringify({ email: 'abuse@example.invalid' }),
  })
  assert.equal(send2.status, 202)
  assert.equal(sentEmails.length, 1)

  const send3 = await fetch(`${baseUrl}/api/auth/forgot-password`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: jar.header(), 'X-CSRF-Token': csrf },
    body: JSON.stringify({ email: 'abuse@example.invalid' }),
  })
  assert.equal(send3.status, 202)
  assert.equal(sentEmails.length, 1)

  // Per-IP hard limit returns 429 after 5 requests
  await fetch(`${baseUrl}/api/auth/forgot-password`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: jar.header(), 'X-CSRF-Token': csrf },
    body: JSON.stringify({ email: 'other1@example.invalid' }),
  })
  await fetch(`${baseUrl}/api/auth/forgot-password`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: jar.header(), 'X-CSRF-Token': csrf },
    body: JSON.stringify({ email: 'other2@example.invalid' }),
  })
  const limited = await fetch(`${baseUrl}/api/auth/forgot-password`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: jar.header(), 'X-CSRF-Token': csrf },
    body: JSON.stringify({ email: 'other3@example.invalid' }),
  })
  assert.equal(limited.status, 429)
})

test('libSQL adapter runs migration 007_password_resets.sql idempotently and resets passwords atomically', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'tp-reset-libsql-'))
  const url = pathToFileURL(join(dir, 'test.db')).href
  try {
    const first = await createStore({ tursoDatabaseUrl: url, nodeEnvironment: 'production' })
    await first.close()
    const store = await createStore({ tursoDatabaseUrl: url, nodeEnvironment: 'production' })
    const uid = randomUUID()
    const sid = randomUUID()
    const now = new Date().toISOString()
    const oldHash = await hashPassword('OldLibsqlPassword!1')
    const newHash = await hashPassword('NewLibsqlPassword!2')
    await store.users.createWithSession(
      { id: uid, name: 'LibSQL Reset', email: 'libsqlreset@example.invalid', passwordHash: oldHash, createdAt: now, updatedAt: now },
      { id: sid, userId: uid, refreshTokenHash: 'rh-' + randomUUID(), createdAt: now, expiresAt: new Date(Date.now() + 60_000).toISOString() },
    )

    const raw = createPasswordResetToken()
    const tokenHash = hashPasswordResetToken(raw)
    await store.passwordResets.create({
      id: randomUUID(),
      userId: uid,
      tokenHash,
      createdAt: now,
      expiresAt: new Date(Date.now() + PASSWORD_RESET_TTL_MS).toISOString(),
      requestedIpHash: 'iphash',
    })

    const res = await store.passwordResets.consumeAndResetPassword({ tokenHash, newPasswordHash: newHash, now })
    assert.equal(res.ok, true)
    assert.equal((await store.users.findById(uid)).passwordHash, newHash)
    assert.ok((await store.sessions.findById(sid)).revokedAt)

    const replay = await store.passwordResets.consumeAndResetPassword({ tokenHash, newPasswordHash: oldHash, now })
    assert.equal(replay.ok, false)
    await store.close()
  } finally {
    try { rmSync(dir, { recursive: true, force: true }) } catch {}
  }
})
