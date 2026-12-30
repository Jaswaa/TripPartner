import Database from 'better-sqlite3'
import { randomUUID } from 'node:crypto'
import { mkdirSync, readFileSync, readdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { splitEqualPaise } from '../../shared/groupFinance.js'
import { TRIP_LIMITS } from '../../shared/tripLimits.js'

const migrationsDirectory = fileURLToPath(new URL('./migrations/', import.meta.url))
const defaultDatabasePath = fileURLToPath(new URL('../data/trippartner.sqlite', import.meta.url))

const mapUser = (row) => row && ({
  id: row.id,
  name: row.name,
  email: row.email_normalized,
  passwordHash: row.password_hash,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
})

const mapIdentity = (row) => row && ({
  id: row.id,
  userId: row.user_id,
  provider: row.provider,
  providerUserId: row.provider_user_id,
  providerEmail: row.provider_email,
  emailVerified: Number(row.email_verified) === 1,
  createdAt: row.created_at,
})

const mapSession = (row) => row && ({
  id: row.id,
  userId: row.user_id,
  refreshTokenHash: row.refresh_token_hash,
  createdAt: row.created_at,
  expiresAt: row.expires_at,
  revokedAt: row.revoked_at,
})

const mapTrip = (row) => row && ({
  id: row.id,
  departureLocation: row.departure_location,
  destination: row.destination,
  travellers: row.travellers,
  days: row.days,
  budget: row.budget,
  budgetType: row.budget_type,
  itinerary: JSON.parse(row.itinerary_json),
  model: row.model,
  createdAt: row.created_at,
  updatedAt: row.updated_at ?? row.created_at,
})

const mapTripSummary = (row) => row && ({
  id: row.id,
  departureLocation: row.departure_location,
  destination: row.destination,
  travellers: row.travellers,
  days: row.days,
  budget: row.budget,
  budgetType: row.budget_type,
  model: row.model,
  createdAt: row.created_at,
  updatedAt: row.updated_at ?? row.created_at,
})

const mapTraveller = (row) => row && ({
  id: row.id,
  tripId: row.trip_id,
  name: row.name,
  pickupLocation: row.pickup_location,
  pickupTime: row.pickup_time,
  sortOrder: row.sort_order,
  isActive: row.is_active === 1,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
})

const mapExpense = (row, shares = []) => row && ({
  id: row.id,
  tripId: row.trip_id,
  title: row.title,
  category: row.category,
  description: row.description,
  amountPaise: row.amount_paise,
  splitType: row.split_type,
  source: row.source,
  sourceKey: row.source_key,
  shares,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
})

const mapPayment = (row) => row && ({
  id: row.id,
  tripId: row.trip_id,
  travellerId: row.traveller_id,
  category: row.category,
  amountPaise: row.amount_paise,
  paymentDate: row.payment_date,
  paymentMethod: row.payment_method,
  notes: row.notes,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
})

const runMigrations = (database) => {
  database.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      name TEXT PRIMARY KEY NOT NULL,
      applied_at TEXT NOT NULL
    )
  `)
  const isApplied = database.prepare(
    'SELECT 1 FROM schema_migrations WHERE name = ?',
  )
  const recordMigration = database.prepare(
    'INSERT INTO schema_migrations (name, applied_at) VALUES (?, ?)',
  )

  for (const name of readdirSync(migrationsDirectory).filter((file) => file.endsWith('.sql')).sort()) {
    if (isApplied.get(name)) continue

    const sql = readFileSync(resolve(migrationsDirectory, name), 'utf8')
    database.transaction(() => {
      database.exec(sql)
      recordMigration.run(name, new Date().toISOString())
    })()
  }
}

export const createSqliteStore = ({ databasePath = process.env.DATABASE_PATH || defaultDatabasePath } = {}) => {
  const resolvedPath = databasePath === ':memory:' ? databasePath : resolve(databasePath)
  if (resolvedPath !== ':memory:') {
    mkdirSync(dirname(resolvedPath), { recursive: true })
  }

  const database = new Database(resolvedPath)
  database.pragma('foreign_keys = ON')
  database.pragma('busy_timeout = 5000')
  if (resolvedPath !== ':memory:') database.pragma('journal_mode = WAL')
  runMigrations(database)

  const findUserByEmail = database.prepare(
    'SELECT * FROM users WHERE email_normalized = ?',
  )
  const findUserById = database.prepare('SELECT * FROM users WHERE id = ?')
  const insertUser = database.prepare(`
    INSERT INTO users (id, name, email_normalized, password_hash, created_at, updated_at)
    VALUES (@id, @name, @email, @passwordHash, @createdAt, @updatedAt)
  `)
  const updateUser = database.prepare(`
    UPDATE users
    SET name = @name, email_normalized = @email, updated_at = @updatedAt
    WHERE id = @id
  `)
  const insertIdentity = database.prepare(`
    INSERT INTO auth_identities (
      id, user_id, provider, provider_user_id, provider_email, email_verified, created_at
    )
    VALUES (
      @id, @userId, @provider, @providerUserId, @providerEmail, @emailVerified, @createdAt
    )
  `)
  const findIdentityByProviderUserId = database.prepare(`
    SELECT * FROM auth_identities WHERE provider = ? AND provider_user_id = ?
  `)
  const listIdentitiesByUserId = database.prepare(`
    SELECT * FROM auth_identities WHERE user_id = ? ORDER BY created_at ASC
  `)
  const deleteIdentityForUser = database.prepare(`
    DELETE FROM auth_identities WHERE user_id = ? AND provider = ?
  `)
  const insertSession = database.prepare(`
    INSERT INTO sessions (id, user_id, refresh_token_hash, created_at, expires_at)
    VALUES (@id, @userId, @refreshTokenHash, @createdAt, @expiresAt)
  `)
  const findSessionById = database.prepare('SELECT * FROM sessions WHERE id = ?')
  const findSessionByRefreshHash = database.prepare(
    'SELECT * FROM sessions WHERE refresh_token_hash = ?',
  )
  const findActiveSessionById = database.prepare(`
    SELECT * FROM sessions
    WHERE id = ? AND revoked_at IS NULL AND expires_at > ?
  `)
  const rotateSession = database.prepare(`
    UPDATE sessions
    SET refresh_token_hash = @newHash, expires_at = @expiresAt
    WHERE id = @id
      AND refresh_token_hash = @oldHash
      AND revoked_at IS NULL
      AND expires_at > @now
  `)
  const revokeSession = database.prepare(`
    UPDATE sessions SET revoked_at = ?
    WHERE id = ? AND revoked_at IS NULL
  `)
  const revokeAllSessionsForUser = database.prepare(`
    UPDATE sessions SET revoked_at = ?
    WHERE user_id = ? AND revoked_at IS NULL
  `)
  const deleteExpiredSessions = database.prepare(`
    DELETE FROM sessions
    WHERE expires_at <= ? OR (revoked_at IS NOT NULL AND revoked_at <= ?)
  `)
  const insertPasswordReset = database.prepare(`
    INSERT INTO password_reset_tokens (
      id, user_id, token_hash, created_at, expires_at, requested_ip_hash
    )
    VALUES (@id, @userId, @tokenHash, @createdAt, @expiresAt, @requestedIpHash)
  `)
  const findPasswordResetByHash = database.prepare(`
    SELECT * FROM password_reset_tokens WHERE token_hash = ?
  `)
  const consumePasswordReset = database.prepare(`
    UPDATE password_reset_tokens
    SET used_at = @now
    WHERE token_hash = @tokenHash
      AND used_at IS NULL
      AND expires_at > @now
  `)
  const invalidateOtherResetsForUser = database.prepare(`
    UPDATE password_reset_tokens
    SET used_at = ?
    WHERE user_id = ? AND used_at IS NULL
  `)
  const updateUserPasswordStmt = database.prepare(`
    UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?
  `)
  const deleteExpiredPasswordResets = database.prepare(`
    DELETE FROM password_reset_tokens
    WHERE expires_at <= ? OR (used_at IS NOT NULL AND used_at <= ?)
  `)
  const insertRefreshHistory = database.prepare(`
    INSERT OR IGNORE INTO session_refresh_history (token_hash, session_id, rotated_at)
    VALUES (@oldHash, @sessionId, @rotatedAt)
  `)
  const findRefreshHistory = database.prepare(`
    SELECT session_id FROM session_refresh_history WHERE token_hash = ?
  `)
  const insertTrip = database.prepare(`
    INSERT INTO trips (
      id, user_id, departure_location, destination, travellers, days,
      budget, budget_type, itinerary_json, model, created_at, updated_at,
      idempotency_key
    )
    VALUES (
      @id, @userId, @departureLocation, @destination, @travellers, @days,
      @budget, @budgetType, @itineraryJson, @model, @createdAt, @updatedAt,
      @idempotencyKey
    )
  `)
  const listTripsByUserId = database.prepare(`
    SELECT id, departure_location, destination, travellers, days, budget,
      budget_type, model, created_at, updated_at
    FROM trips
    WHERE user_id = @userId
    ORDER BY created_at DESC, id DESC
  `)
  const findTripById = database.prepare(`
    SELECT * FROM trips WHERE id = @id AND user_id = @userId
  `)
  const findGenerationRequest = database.prepare(`
    SELECT requests.request_hash, trips.*
    FROM trip_generation_requests AS requests
    JOIN trips ON trips.id = requests.trip_id
      AND trips.user_id = requests.user_id
    WHERE requests.user_id = @userId
      AND requests.idempotency_key = @idempotencyKey
  `)
  const insertGenerationRequest = database.prepare(`
    INSERT INTO trip_generation_requests (
      user_id, idempotency_key, request_hash, trip_id, created_at
    )
    VALUES (@userId, @idempotencyKey, @requestHash, @tripId, @createdAt)
  `)
  const updateTripInputs = database.prepare(`
    UPDATE trips
    SET departure_location = @departureLocation,
      destination = @destination,
      travellers = @travellers,
      days = @days,
      budget = @budget,
      budget_type = @budgetType,
      updated_at = @updatedAt
    WHERE id = @id AND user_id = @userId
  `)
  const updateGeneratedTrip = database.prepare(`
    UPDATE trips
    SET departure_location = @departureLocation,
      destination = @destination,
      travellers = @travellers,
      days = @days,
      budget = @budget,
      budget_type = @budgetType,
      itinerary_json = @itineraryJson,
      model = @model,
      updated_at = @updatedAt
    WHERE id = @id AND user_id = @userId
  `)
  const deleteTrip = database.prepare(`
    DELETE FROM trips WHERE id = @id AND user_id = @userId
  `)

  // Group Manager statements
  const listTravellersStmt = database.prepare(`
    SELECT * FROM trip_travellers
    WHERE trip_id = @tripId AND user_id = @userId
    ORDER BY is_active DESC, sort_order ASC, created_at ASC
  `)
  const listActiveTravellerIdsStmt = database.prepare(`
    SELECT id FROM trip_travellers
    WHERE trip_id = @tripId AND user_id = @userId AND is_active = 1
    ORDER BY sort_order ASC, created_at ASC
  `)
  const findTravellerStmt = database.prepare(`
    SELECT * FROM trip_travellers
    WHERE id = @id AND trip_id = @tripId AND user_id = @userId
  `)
  const maxTravellerOrderStmt = database.prepare(`
    SELECT COALESCE(MAX(sort_order), -1) AS max_order
    FROM trip_travellers
    WHERE trip_id = @tripId AND user_id = @userId
  `)
  const insertTravellerStmt = database.prepare(`
    INSERT INTO trip_travellers (
      id, trip_id, user_id, name, pickup_location, pickup_time, sort_order, is_active, created_at, updated_at
    )
    VALUES (
      @id, @tripId, @userId, @name, @pickupLocation, @pickupTime, @sortOrder, 1, @now, @now
    )
  `)
  const updateTravellerStmt = database.prepare(`
    UPDATE trip_travellers
    SET name = @name,
      pickup_location = @pickupLocation,
      pickup_time = @pickupTime,
      is_active = @isActive,
      updated_at = @now
    WHERE id = @id AND trip_id = @tripId AND user_id = @userId
  `)
  const archiveTravellerStmt = database.prepare(`
    UPDATE trip_travellers SET is_active = 0, updated_at = @now
    WHERE id = @id AND trip_id = @tripId AND user_id = @userId
  `)
  const deleteTravellerStmt = database.prepare(`
    DELETE FROM trip_travellers
    WHERE id = @id AND trip_id = @tripId AND user_id = @userId
  `)
  const countTravellerPaymentsStmt = database.prepare(`
    SELECT COUNT(*) AS count FROM trip_payments
    WHERE traveller_id = @travellerId AND trip_id = @tripId AND user_id = @userId
  `)
  const countTravellerCustomSharesStmt = database.prepare(`
    SELECT COUNT(*) AS count
    FROM trip_expense_shares AS s
    JOIN trip_expenses AS e ON e.id = s.expense_id
    WHERE s.traveller_id = @travellerId
      AND e.trip_id = @tripId
      AND e.user_id = @userId
      AND e.split_type IN ('custom', 'selected')
  `)

  const listExpensesStmt = database.prepare(`
    SELECT * FROM trip_expenses
    WHERE trip_id = @tripId AND user_id = @userId
    ORDER BY created_at DESC, id DESC
  `)
  const listEqualExpensesStmt = database.prepare(`
    SELECT id, amount_paise FROM trip_expenses
    WHERE trip_id = @tripId AND user_id = @userId AND split_type = 'equal'
  `)
  const findExpenseStmt = database.prepare(`
    SELECT * FROM trip_expenses
    WHERE id = @id AND trip_id = @tripId AND user_id = @userId
  `)
  const findExpenseBySourceKeyStmt = database.prepare(`
    SELECT * FROM trip_expenses
    WHERE trip_id = @tripId AND source_key = @sourceKey
  `)
  const findExpenseByIdempotencyStmt = database.prepare(`
    SELECT * FROM trip_expenses
    WHERE user_id = @userId AND idempotency_key = @idempotencyKey
  `)
  const insertExpenseStmt = database.prepare(`
    INSERT INTO trip_expenses (
      id, trip_id, user_id, title, category, description,
      amount_paise, split_type, source, source_key, idempotency_key,
      created_at, updated_at
    )
    VALUES (
      @id, @tripId, @userId, @title, @category, @description,
      @amountPaise, @splitType, @source, @sourceKey, @idempotencyKey,
      @now, @now
    )
  `)
  const updateExpenseStmt = database.prepare(`
    UPDATE trip_expenses
    SET title = @title,
      category = @category,
      description = @description,
      amount_paise = @amountPaise,
      split_type = @splitType,
      updated_at = @now
    WHERE id = @id AND trip_id = @tripId AND user_id = @userId
  `)
  const deleteExpenseStmt = database.prepare(`
    DELETE FROM trip_expenses
    WHERE id = @id AND trip_id = @tripId AND user_id = @userId
  `)
  const listSharesForExpenseStmt = database.prepare(`
    SELECT traveller_id, share_paise FROM trip_expense_shares
    WHERE expense_id = @expenseId
  `)
  const listSharesForTripStmt = database.prepare(`
    SELECT s.expense_id, s.traveller_id, s.share_paise
    FROM trip_expense_shares AS s
    JOIN trip_expenses AS e ON e.id = s.expense_id
    WHERE e.trip_id = @tripId AND e.user_id = @userId
  `)
  const deleteSharesForExpenseStmt = database.prepare(`
    DELETE FROM trip_expense_shares WHERE expense_id = @expenseId
  `)
  const insertShareStmt = database.prepare(`
    INSERT INTO trip_expense_shares (expense_id, traveller_id, share_paise)
    VALUES (@expenseId, @travellerId, @sharePaise)
  `)

  const listPaymentsStmt = database.prepare(`
    SELECT * FROM trip_payments
    WHERE trip_id = @tripId AND user_id = @userId
    ORDER BY payment_date DESC, created_at DESC, id DESC
  `)
  const findPaymentStmt = database.prepare(`
    SELECT * FROM trip_payments
    WHERE id = @id AND trip_id = @tripId AND user_id = @userId
  `)
  const findPaymentByIdempotencyStmt = database.prepare(`
    SELECT * FROM trip_payments
    WHERE user_id = @userId AND idempotency_key = @idempotencyKey
  `)
  const insertPaymentStmt = database.prepare(`
    INSERT INTO trip_payments (
      id, trip_id, user_id, traveller_id, category, amount_paise,
      payment_date, payment_method, notes, idempotency_key,
      created_at, updated_at
    )
    VALUES (
      @id, @tripId, @userId, @travellerId, @category, @amountPaise,
      @paymentDate, @paymentMethod, @notes, @idempotencyKey,
      @now, @now
    )
  `)
  const updatePaymentStmt = database.prepare(`
    UPDATE trip_payments
    SET traveller_id = @travellerId,
      category = @category,
      amount_paise = @amountPaise,
      payment_date = @paymentDate,
      payment_method = @paymentMethod,
      notes = @notes,
      updated_at = @now
    WHERE id = @id AND trip_id = @tripId AND user_id = @userId
  `)
  const deletePaymentStmt = database.prepare(`
    DELETE FROM trip_payments
    WHERE id = @id AND trip_id = @tripId AND user_id = @userId
  `)

  const recalculateEqualExpenseShares = (tripId, userId) => {
    const activeIds = listActiveTravellerIdsStmt.all({ tripId, userId }).map((row) => row.id)
    if (activeIds.length === 0) return
    const equalExpenses = listEqualExpensesStmt.all({ tripId, userId })
    for (const expense of equalExpenses) {
      deleteSharesForExpenseStmt.run({ expenseId: expense.id })
      const amounts = splitEqualPaise(expense.amount_paise, activeIds.length)
      for (let i = 0; i < activeIds.length; i += 1) {
        insertShareStmt.run({
          expenseId: expense.id,
          travellerId: activeIds[i],
          sharePaise: amounts[i],
        })
      }
    }
  }

  const readExpenseShares = (expenseId) => listSharesForExpenseStmt.all({ expenseId }).map((s) => ({
    travellerId: s.traveller_id,
    sharePaise: s.share_paise,
  }))

  return {
    close: () => database.close(),
    transaction: (callback) => database.transaction(callback)(),
    users: {
      create: (user) => {
        insertUser.run(user)
        return mapUser(findUserById.get(user.id))
      },
      createWithSession: (user, session) => database.transaction(() => {
        insertUser.run(user)
        insertSession.run(session)
        return mapUser(findUserById.get(user.id))
      })(),
      createWithIdentityAndSession: (user, identity, session) => database.transaction(() => {
        insertUser.run(user)
        insertIdentity.run({
          ...identity,
          emailVerified: identity.emailVerified ? 1 : 0,
        })
        insertSession.run(session)
        return mapUser(findUserById.get(user.id))
      })(),
      findByEmail: (email) => mapUser(findUserByEmail.get(email)),
      findById: (id) => mapUser(findUserById.get(id)),
      updateProfile: (user) => {
        const result = updateUser.run(user)
        return result.changes === 1 ? mapUser(findUserById.get(user.id)) : null
      },
      updatePassword: ({ id, passwordHash, updatedAt }) => (
        database.prepare('UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?')
          .run(passwordHash, updatedAt, id).changes === 1
      ),
    },
    identities: {
      findByProviderUserId: (provider, providerUserId) => (
        mapIdentity(findIdentityByProviderUserId.get(provider, providerUserId))
      ),
      listByUserId: (userId) => listIdentitiesByUserId.all(userId).map(mapIdentity),
      create: (identity) => {
        insertIdentity.run({
          ...identity,
          emailVerified: identity.emailVerified ? 1 : 0,
        })
        return mapIdentity(findIdentityByProviderUserId.get(identity.provider, identity.providerUserId))
      },
      deleteForUser: (userId, provider) => deleteIdentityForUser.run(userId, provider).changes === 1,
    },
    sessions: {
      create: (session) => {
        insertSession.run(session)
        return mapSession(findSessionById.get(session.id))
      },
      findById: (id) => mapSession(findSessionById.get(id)),
      findByRefreshTokenHash: (hash) => mapSession(findSessionByRefreshHash.get(hash)),
      findRefreshHistorySessionId: (hash) => findRefreshHistory.get(hash)?.session_id ?? null,
      findActiveById: (id, now) => mapSession(findActiveSessionById.get(id, now)),
      rotateRefreshToken: ({ id, oldHash, newHash, expiresAt, now }) => database.transaction(() => {
        const result = rotateSession.run({ id, oldHash, newHash, expiresAt, now })
        if (result.changes !== 1) return false
        insertRefreshHistory.run({ oldHash, sessionId: id, rotatedAt: now })
        return true
      })(),
      revoke: (id, now) => revokeSession.run(now, id).changes === 1,
      revokeAllForUser: (userId, now) => revokeAllSessionsForUser.run(now, userId).changes,
      deleteExpired: (now) => deleteExpiredSessions.run(now, now).changes,
    },
    passwordResets: {
      create: (record) => {
        insertPasswordReset.run({
          id: record.id,
          userId: record.userId,
          tokenHash: record.tokenHash,
          createdAt: record.createdAt,
          expiresAt: record.expiresAt,
          requestedIpHash: record.requestedIpHash ?? null,
        })
      },
      invalidateForUser: (userId, now) => (
        invalidateOtherResetsForUser.run(now, userId).changes
      ),
      findByTokenHash: (tokenHash) => {
        const row = findPasswordResetByHash.get(tokenHash)
        return row ? {
          id: row.id,
          userId: row.user_id,
          tokenHash: row.token_hash,
          createdAt: row.created_at,
          expiresAt: row.expires_at,
          usedAt: row.used_at,
        } : null
      },
      consumeAndResetPassword: ({ tokenHash, newPasswordHash, now }) => database.transaction(() => {
        const row = findPasswordResetByHash.get(tokenHash)
        if (!row || row.used_at || row.expires_at <= now) return { ok: false, reason: 'invalid' }
        const userRow = findUserById.get(row.user_id)
        if (!userRow || typeof userRow.password_hash !== 'string' || !userRow.password_hash.startsWith('scrypt$')) {
          invalidateOtherResetsForUser.run(now, row.user_id)
          return { ok: false, reason: 'oauth_only' }
        }
        const consumed = consumePasswordReset.run({ tokenHash, now })
        if (consumed.changes !== 1) return { ok: false, reason: 'invalid' }
        updateUserPasswordStmt.run(newPasswordHash, now, row.user_id)
        invalidateOtherResetsForUser.run(now, row.user_id)
        revokeAllSessionsForUser.run(now, row.user_id)
        return { ok: true, userId: row.user_id }
      })(),
      deleteExpired: (now) => deleteExpiredPasswordResets.run(now, now).changes,
    },
    trips: {
      create: (trip) => {
        insertTrip.run({
          ...trip,
          updatedAt: trip.updatedAt ?? trip.createdAt,
          idempotencyKey: trip.idempotencyKey ?? null,
          itineraryJson: JSON.stringify(trip.itinerary),
        })
        return mapTrip(findTripById.get({ id: trip.id, userId: trip.userId }))
      },
      createGenerated: (trip, operation) => database.transaction(() => {
        insertTrip.run({
          ...trip,
          updatedAt: trip.updatedAt ?? trip.createdAt,
          idempotencyKey: trip.idempotencyKey,
          itineraryJson: JSON.stringify(trip.itinerary),
        })
        insertGenerationRequest.run({
          userId: trip.userId,
          idempotencyKey: operation.idempotencyKey,
          requestHash: operation.requestHash,
          tripId: trip.id,
          createdAt: operation.createdAt,
        })
        return mapTrip(findTripById.get({ id: trip.id, userId: trip.userId }))
      })(),
      findGenerationByKey: (userId, idempotencyKey) => {
        const row = findGenerationRequest.get({ userId, idempotencyKey })
        return row && {
          requestHash: row.request_hash,
          trip: mapTrip(row),
        }
      },
      listByUser: (userId) => listTripsByUserId.all({ userId }).map(mapTripSummary),
      findByIdForUser: (userId, id) => mapTrip(findTripById.get({ userId, id })),
      updateInputsForUser: (userId, id, inputs, updatedAt) => {
        const result = updateTripInputs.run({
          userId,
          id,
          ...inputs,
          updatedAt,
        })
        return result.changes === 1
          ? mapTrip(findTripById.get({ userId, id }))
          : null
      },
      updateGeneratedForUser: ({
        userId,
        id,
        trip,
        operation,
        updatedAt,
      }) => database.transaction(() => {
        const result = updateGeneratedTrip.run({
          userId,
          id,
          departureLocation: trip.departureLocation,
          destination: trip.destination,
          travellers: trip.travellers,
          days: trip.days,
          budget: trip.budget,
          budgetType: trip.budgetType,
          itineraryJson: JSON.stringify(trip.itinerary),
          model: trip.model,
          updatedAt,
        })
        if (result.changes !== 1) return null

        insertGenerationRequest.run({
          userId,
          idempotencyKey: operation.idempotencyKey,
          requestHash: operation.requestHash,
          tripId: id,
          createdAt: updatedAt,
        })
        return mapTrip(findTripById.get({ userId, id }))
      })(),
      deleteForUser: (userId, id) => deleteTrip.run({ userId, id }).changes === 1,
    },
    group: {
      listTravellers: (tripId, userId) => listTravellersStmt.all({ tripId, userId }).map(mapTraveller),
      countTravellers: (tripId, userId) => database.prepare(
        'SELECT COUNT(*) AS count FROM trip_travellers WHERE trip_id = ? AND user_id = ?',
      ).get(tripId, userId).count,
      countExpenses: (tripId, userId) => database.prepare(
        'SELECT COUNT(*) AS count FROM trip_expenses WHERE trip_id = ? AND user_id = ?',
      ).get(tripId, userId).count,
      countPayments: (tripId, userId) => database.prepare(
        'SELECT COUNT(*) AS count FROM trip_payments WHERE trip_id = ? AND user_id = ?',
      ).get(tripId, userId).count,
      findTraveller: (tripId, userId, id) => mapTraveller(findTravellerStmt.get({ tripId, userId, id })),
      ensureInitialTravellers: ({ tripId, userId, count, now }) => database.transaction(() => {
        const existing = listTravellersStmt.all({ tripId, userId })
        if (existing.length > 0) return existing.map(mapTraveller)
        const total = Math.min(TRIP_LIMITS.MAX_TRAVELLERS, Math.max(1, Number(count) || 1))
        for (let i = 0; i < total; i += 1) {
          insertTravellerStmt.run({
            id: randomUUID(),
            tripId,
            userId,
            name: `Traveller ${i + 1}`,
            pickupLocation: '',
            pickupTime: '',
            sortOrder: i,
            now,
          })
        }
        return listTravellersStmt.all({ tripId, userId }).map(mapTraveller)
      })(),
      addTraveller: ({ id, tripId, userId, name, pickupLocation, pickupTime, now }) => database.transaction(() => {
        const { max_order: maxOrder } = maxTravellerOrderStmt.get({ tripId, userId })
        insertTravellerStmt.run({
          id,
          tripId,
          userId,
          name,
          pickupLocation,
          pickupTime,
          sortOrder: maxOrder + 1,
          now,
        })
        recalculateEqualExpenseShares(tripId, userId)
        return mapTraveller(findTravellerStmt.get({ id, tripId, userId }))
      })(),
      updateTraveller: ({ id, tripId, userId, name, pickupLocation, pickupTime, isActive, now }) => database.transaction(() => {
        const prev = findTravellerStmt.get({ id, tripId, userId })
        if (!prev) return null
        updateTravellerStmt.run({
          id,
          tripId,
          userId,
          name,
          pickupLocation,
          pickupTime,
          isActive: isActive ? 1 : 0,
          now,
        })
        if ((prev.is_active === 1) !== Boolean(isActive)) {
          recalculateEqualExpenseShares(tripId, userId)
        }
        return mapTraveller(findTravellerStmt.get({ id, tripId, userId }))
      })(),
      removeTraveller: ({ id, tripId, userId, now }) => database.transaction(() => {
        const existing = findTravellerStmt.get({ id, tripId, userId })
        if (!existing) return null

        const paymentCount = countTravellerPaymentsStmt.get({ travellerId: id, tripId, userId }).count
        const customShareCount = countTravellerCustomSharesStmt.get({ travellerId: id, tripId, userId }).count

        if (paymentCount > 0 || customShareCount > 0) {
          archiveTravellerStmt.run({ id, tripId, userId, now })
          recalculateEqualExpenseShares(tripId, userId)
          return {
            action: 'archived',
            reason: paymentCount > 0
              ? 'Archived to preserve existing payment history.'
              : 'Archived to preserve existing custom or selected-traveller expense splits.',
            traveller: mapTraveller(findTravellerStmt.get({ id, tripId, userId })),
          }
        }

        deleteTravellerStmt.run({ id, tripId, userId })
        recalculateEqualExpenseShares(tripId, userId)
        return {
          action: 'deleted',
          travellerId: id,
        }
      })(),
      listExpenses: (tripId, userId) => {
        const rows = listExpensesStmt.all({ tripId, userId })
        const shareRows = listSharesForTripStmt.all({ tripId, userId })
        const sharesByExpense = new Map()
        for (const share of shareRows) {
          if (!sharesByExpense.has(share.expense_id)) {
            sharesByExpense.set(share.expense_id, [])
          }
          sharesByExpense.get(share.expense_id).push({
            travellerId: share.traveller_id,
            sharePaise: share.share_paise,
          })
        }
        return rows.map((row) => mapExpense(row, sharesByExpense.get(row.id) ?? []))
      },
      findExpense: (tripId, userId, id) => {
        const row = findExpenseStmt.get({ tripId, userId, id })
        return row ? mapExpense(row, readExpenseShares(row.id)) : null
      },
      findExpenseByIdempotencyKey: (userId, idempotencyKey) => {
        const row = findExpenseByIdempotencyStmt.get({ userId, idempotencyKey })
        return row ? mapExpense(row, readExpenseShares(row.id)) : null
      },
      createExpense: ({
        id, tripId, userId, title, category, description,
        amountPaise, splitType, source, sourceKey, idempotencyKey, shares, now,
      }) => database.transaction(() => {
        insertExpenseStmt.run({
          id,
          tripId,
          userId,
          title,
          category,
          description,
          amountPaise,
          splitType,
          source,
          sourceKey,
          idempotencyKey,
          now,
        })
        for (const share of shares) {
          insertShareStmt.run({
            expenseId: id,
            travellerId: share.travellerId,
            sharePaise: share.sharePaise,
          })
        }
        return mapExpense(findExpenseStmt.get({ id, tripId, userId }), shares)
      })(),
      updateExpense: ({
        id, tripId, userId, title, category, description,
        amountPaise, splitType, shares, now,
      }) => database.transaction(() => {
        const result = updateExpenseStmt.run({
          id, tripId, userId, title, category, description, amountPaise, splitType, now,
        })
        if (result.changes !== 1) return null
        deleteSharesForExpenseStmt.run({ expenseId: id })
        for (const share of shares) {
          insertShareStmt.run({
            expenseId: id,
            travellerId: share.travellerId,
            sharePaise: share.sharePaise,
          })
        }
        return mapExpense(findExpenseStmt.get({ id, tripId, userId }), shares)
      })(),
      deleteExpense: (tripId, userId, id) => deleteExpenseStmt.run({ tripId, userId, id }).changes === 1,
      importEstimatedExpenses: ({ tripId, userId, items, now }) => database.transaction(() => {
        const activeIds = listActiveTravellerIdsStmt.all({ tripId, userId }).map((row) => row.id)
        let importedCount = 0
        let skippedCount = 0

        for (const item of items) {
          if (findExpenseBySourceKeyStmt.get({ tripId, sourceKey: item.sourceKey })) {
            skippedCount += 1
            continue
          }
          const expenseId = randomUUID()
          insertExpenseStmt.run({
            id: expenseId,
            tripId,
            userId,
            title: item.title,
            category: item.category,
            description: item.description,
            amountPaise: item.amountPaise,
            splitType: 'equal',
            source: 'ai_estimate_import',
            sourceKey: item.sourceKey,
            idempotencyKey: null,
            now,
          })
          if (activeIds.length > 0) {
            const amounts = splitEqualPaise(item.amountPaise, activeIds.length)
            for (let i = 0; i < activeIds.length; i += 1) {
              insertShareStmt.run({
                expenseId,
                travellerId: activeIds[i],
                sharePaise: amounts[i],
              })
            }
          }
          importedCount += 1
        }

        return { importedCount, skippedCount }
      })(),
      listPayments: (tripId, userId) => listPaymentsStmt.all({ tripId, userId }).map(mapPayment),
      findPayment: (tripId, userId, id) => mapPayment(findPaymentStmt.get({ tripId, userId, id })),
      findPaymentByIdempotencyKey: (userId, idempotencyKey) => mapPayment(
        findPaymentByIdempotencyStmt.get({ userId, idempotencyKey }),
      ),
      createPayment: ({
        id, tripId, userId, travellerId, category, amountPaise,
        paymentDate, paymentMethod, notes, idempotencyKey, now,
      }) => database.transaction(() => {
        insertPaymentStmt.run({
          id, tripId, userId, travellerId, category, amountPaise,
          paymentDate, paymentMethod, notes, idempotencyKey, now,
        })
        return mapPayment(findPaymentStmt.get({ id, tripId, userId }))
      })(),
      updatePayment: ({
        id, tripId, userId, travellerId, category, amountPaise,
        paymentDate, paymentMethod, notes, now,
      }) => {
        const result = updatePaymentStmt.run({
          id, tripId, userId, travellerId, category, amountPaise,
          paymentDate, paymentMethod, notes, now,
        })
        return result.changes === 1
          ? mapPayment(findPaymentStmt.get({ id, tripId, userId }))
          : null
      },
      deletePayment: (tripId, userId, id) => deletePaymentStmt.run({ tripId, userId, id }).changes === 1,
    },
  }
}
