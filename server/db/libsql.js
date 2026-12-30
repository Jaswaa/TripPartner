import { createClient } from '@libsql/client'
import { randomUUID } from 'node:crypto'
import { readFileSync, readdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { splitEqualPaise } from '../../shared/groupFinance.js'
import { TRIP_LIMITS } from '../../shared/tripLimits.js'

const migrationsDirectory = fileURLToPath(new URL('./migrations/', import.meta.url))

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
  travellers: Number(row.travellers),
  days: Number(row.days),
  budget: Number(row.budget),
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
  travellers: Number(row.travellers),
  days: Number(row.days),
  budget: Number(row.budget),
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
  sortOrder: Number(row.sort_order),
  isActive: Number(row.is_active) === 1,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
})

const mapExpense = (row, shares = []) => row && ({
  id: row.id,
  tripId: row.trip_id,
  title: row.title,
  category: row.category,
  description: row.description,
  amountPaise: Number(row.amount_paise),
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
  amountPaise: Number(row.amount_paise),
  paymentDate: row.payment_date,
  paymentMethod: row.payment_method,
  notes: row.notes,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
})

const splitSqlStatements = (sql) => sql
  .split(/;\s*(?:\r?\n|$)/)
  .map((statement) => statement.trim())
  .filter((statement) => statement.length > 0)

const runMigrations = async (client) => {
  await client.execute(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      name TEXT PRIMARY KEY NOT NULL,
      applied_at TEXT NOT NULL
    )
  `)

  const files = readdirSync(migrationsDirectory)
    .filter((file) => file.endsWith('.sql'))
    .sort()

  for (const name of files) {
    const applied = await client.execute({
      sql: 'SELECT 1 FROM schema_migrations WHERE name = ?',
      args: [name],
    })
    if (applied.rows.length > 0) continue

    const sql = readFileSync(resolve(migrationsDirectory, name), 'utf8')
    const statements = splitSqlStatements(sql)
    const tx = await client.transaction('write')
    try {
      for (const statement of statements) {
        await tx.execute(statement)
      }
      await tx.execute({
        sql: 'INSERT INTO schema_migrations (name, applied_at) VALUES (?, ?)',
        args: [name, new Date().toISOString()],
      })
      await tx.commit()
    } catch (error) {
      await tx.rollback()
      throw error
    }
  }
}

const buildRepositories = (exec, runInTx) => {
  const getOne = async (sql, args = []) => (await exec({ sql, args })).rows[0] ?? null
  const getAll = async (sql, args = []) => (await exec({ sql, args })).rows
  const run = async (sql, args = []) => await exec({ sql, args })

  const findUserById = (id) => getOne('SELECT * FROM users WHERE id = ?', [id])
  const findTripById = (userId, id) => getOne('SELECT * FROM trips WHERE id = ? AND user_id = ?', [id, userId])
  const findTravellerRow = (id, tripId, userId) => getOne(
    'SELECT * FROM trip_travellers WHERE id = ? AND trip_id = ? AND user_id = ?',
    [id, tripId, userId],
  )
  const findExpenseRow = (id, tripId, userId) => getOne(
    'SELECT * FROM trip_expenses WHERE id = ? AND trip_id = ? AND user_id = ?',
    [id, tripId, userId],
  )
  const findPaymentRow = (id, tripId, userId) => getOne(
    'SELECT * FROM trip_payments WHERE id = ? AND trip_id = ? AND user_id = ?',
    [id, tripId, userId],
  )
  const readExpenseShares = async (expenseId) => {
    const rows = await getAll(
      'SELECT traveller_id, share_paise FROM trip_expense_shares WHERE expense_id = ?',
      [expenseId],
    )
    return rows.map((s) => ({
      travellerId: s.traveller_id,
      sharePaise: Number(s.share_paise),
    }))
  }

  const recalculateEqualExpenseShares = async (tripId, userId, txExec = exec) => {
    const activeRows = (await txExec({
      sql: `SELECT id FROM trip_travellers
            WHERE trip_id = ? AND user_id = ? AND is_active = 1
            ORDER BY sort_order ASC, created_at ASC`,
      args: [tripId, userId],
    })).rows
    const activeIds = activeRows.map((row) => row.id)
    if (activeIds.length === 0) return

    const equalRows = (await txExec({
      sql: `SELECT id, amount_paise FROM trip_expenses
            WHERE trip_id = ? AND user_id = ? AND split_type = 'equal'`,
      args: [tripId, userId],
    })).rows
    for (const expense of equalRows) {
      await txExec({
        sql: 'DELETE FROM trip_expense_shares WHERE expense_id = ?',
        args: [expense.id],
      })
      const amounts = splitEqualPaise(Number(expense.amount_paise), activeIds.length)
      for (let i = 0; i < activeIds.length; i += 1) {
        await txExec({
          sql: 'INSERT INTO trip_expense_shares (expense_id, traveller_id, share_paise) VALUES (?, ?, ?)',
          args: [expense.id, activeIds[i], amounts[i]],
        })
      }
    }
  }

  return {
    users: {
      create: async (user) => {
        await run(
          `INSERT INTO users (id, name, email_normalized, password_hash, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?)`,
          [user.id, user.name, user.email, user.passwordHash, user.createdAt, user.updatedAt],
        )
        return mapUser(await findUserById(user.id))
      },
      createWithSession: async (user, session) => runInTx(async (tx) => {
        await tx.execute({
          sql: `INSERT INTO users (id, name, email_normalized, password_hash, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?, ?)`,
          args: [user.id, user.name, user.email, user.passwordHash, user.createdAt, user.updatedAt],
        })
        await tx.execute({
          sql: `INSERT INTO sessions (id, user_id, refresh_token_hash, created_at, expires_at)
                VALUES (?, ?, ?, ?, ?)`,
          args: [session.id, session.userId, session.refreshTokenHash, session.createdAt, session.expiresAt],
        })
        const row = (await tx.execute({
          sql: 'SELECT * FROM users WHERE id = ?',
          args: [user.id],
        })).rows[0]
        return mapUser(row)
      }),
      createWithIdentityAndSession: async (user, identity, session) => runInTx(async (tx) => {
        await tx.execute({
          sql: `INSERT INTO users (id, name, email_normalized, password_hash, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?, ?)`,
          args: [user.id, user.name, user.email, user.passwordHash, user.createdAt, user.updatedAt],
        })
        await tx.execute({
          sql: `INSERT INTO auth_identities (
            id, user_id, provider, provider_user_id, provider_email, email_verified, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
          args: [
            identity.id,
            identity.userId,
            identity.provider,
            identity.providerUserId,
            identity.providerEmail,
            identity.emailVerified ? 1 : 0,
            identity.createdAt,
          ],
        })
        await tx.execute({
          sql: `INSERT INTO sessions (id, user_id, refresh_token_hash, created_at, expires_at)
                VALUES (?, ?, ?, ?, ?)`,
          args: [session.id, session.userId, session.refreshTokenHash, session.createdAt, session.expiresAt],
        })
        const row = (await tx.execute({
          sql: 'SELECT * FROM users WHERE id = ?',
          args: [user.id],
        })).rows[0]
        return mapUser(row)
      }),
      findByEmail: async (email) => mapUser(
        await getOne('SELECT * FROM users WHERE email_normalized = ?', [email]),
      ),
      findById: async (id) => mapUser(await findUserById(id)),
      updateProfile: async (user) => {
        const result = await run(
          `UPDATE users SET name = ?, email_normalized = ?, updated_at = ? WHERE id = ?`,
          [user.name, user.email, user.updatedAt, user.id],
        )
        return result.rowsAffected === 1 ? mapUser(await findUserById(user.id)) : null
      },
      updatePassword: async ({ id, passwordHash, updatedAt }) => {
        const result = await run(
          'UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?',
          [passwordHash, updatedAt, id],
        )
        return result.rowsAffected === 1
      },
    },
    identities: {
      findByProviderUserId: async (provider, providerUserId) => mapIdentity(
        await getOne(
          'SELECT * FROM auth_identities WHERE provider = ? AND provider_user_id = ?',
          [provider, providerUserId],
        ),
      ),
      listByUserId: async (userId) => (
        await getAll(
          'SELECT * FROM auth_identities WHERE user_id = ? ORDER BY created_at ASC',
          [userId],
        )
      ).map(mapIdentity),
      create: async (identity) => {
        await run(
          `INSERT INTO auth_identities (
            id, user_id, provider, provider_user_id, provider_email, email_verified, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
          [
            identity.id,
            identity.userId,
            identity.provider,
            identity.providerUserId,
            identity.providerEmail,
            identity.emailVerified ? 1 : 0,
            identity.createdAt,
          ],
        )
        return mapIdentity(
          await getOne(
            'SELECT * FROM auth_identities WHERE provider = ? AND provider_user_id = ?',
            [identity.provider, identity.providerUserId],
          ),
        )
      },
      deleteForUser: async (userId, provider) => (
        (await run(
          'DELETE FROM auth_identities WHERE user_id = ? AND provider = ?',
          [userId, provider],
        )).rowsAffected === 1
      ),
    },
    passwordResets: {
      create: async (record) => {
        await run(
          `INSERT INTO password_reset_tokens (
            id, user_id, token_hash, created_at, expires_at, requested_ip_hash
          ) VALUES (?, ?, ?, ?, ?, ?)`,
          [
            record.id,
            record.userId,
            record.tokenHash,
            record.createdAt,
            record.expiresAt,
            record.requestedIpHash ?? null,
          ],
        )
      },
      invalidateForUser: async (userId, now) => (
        (await run(
          'UPDATE password_reset_tokens SET used_at = ? WHERE user_id = ? AND used_at IS NULL',
          [now, userId],
        )).rowsAffected
      ),
      findByTokenHash: async (tokenHash) => {
        const row = await getOne(
          'SELECT * FROM password_reset_tokens WHERE token_hash = ?',
          [tokenHash],
        )
        return row && {
          id: row.id,
          userId: row.user_id,
          tokenHash: row.token_hash,
          createdAt: row.created_at,
          expiresAt: row.expires_at,
          usedAt: row.used_at,
        }
      },
      consumeAndResetPassword: async ({ tokenHash, newPasswordHash, now }) => runInTx(async (tx) => {
        const row = (await tx.execute({
          sql: 'SELECT * FROM password_reset_tokens WHERE token_hash = ?',
          args: [tokenHash],
        })).rows[0]
        if (!row || row.used_at || row.expires_at <= now) return { ok: false, reason: 'invalid' }
        const userRow = (await tx.execute({
          sql: 'SELECT * FROM users WHERE id = ?',
          args: [row.user_id],
        })).rows[0]
        if (!userRow || typeof userRow.password_hash !== 'string' || !userRow.password_hash.startsWith('scrypt$')) {
          await tx.execute({
            sql: 'UPDATE password_reset_tokens SET used_at = ? WHERE user_id = ? AND used_at IS NULL',
            args: [now, row.user_id],
          })
          return { ok: false, reason: 'oauth_only' }
        }
        const consumed = await tx.execute({
          sql: `UPDATE password_reset_tokens
                SET used_at = ?
                WHERE token_hash = ? AND used_at IS NULL AND expires_at > ?`,
          args: [now, tokenHash, now],
        })
        if (consumed.rowsAffected !== 1) return { ok: false, reason: 'invalid' }
        await tx.execute({
          sql: 'UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?',
          args: [newPasswordHash, now, row.user_id],
        })
        await tx.execute({
          sql: 'UPDATE password_reset_tokens SET used_at = ? WHERE user_id = ? AND used_at IS NULL',
          args: [now, row.user_id],
        })
        await tx.execute({
          sql: 'UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL',
          args: [now, row.user_id],
        })
        return { ok: true, userId: row.user_id }
      }),
      deleteExpired: async (now) => (
        (await run(
          'DELETE FROM password_reset_tokens WHERE expires_at <= ? OR (used_at IS NOT NULL AND used_at <= ?)',
          [now, now],
        )).rowsAffected
      ),
    },
    sessions: {
      create: async (session) => {
        await run(
          `INSERT INTO sessions (id, user_id, refresh_token_hash, created_at, expires_at)
           VALUES (?, ?, ?, ?, ?)`,
          [session.id, session.userId, session.refreshTokenHash, session.createdAt, session.expiresAt],
        )
        return mapSession(await getOne('SELECT * FROM sessions WHERE id = ?', [session.id]))
      },
      findById: async (id) => mapSession(await getOne('SELECT * FROM sessions WHERE id = ?', [id])),
      findByRefreshTokenHash: async (hash) => mapSession(
        await getOne('SELECT * FROM sessions WHERE refresh_token_hash = ?', [hash]),
      ),
      findRefreshHistorySessionId: async (hash) => (
        (await getOne('SELECT session_id FROM session_refresh_history WHERE token_hash = ?', [hash]))?.session_id ?? null
      ),
      findActiveById: async (id, now) => mapSession(
        await getOne(
          'SELECT * FROM sessions WHERE id = ? AND revoked_at IS NULL AND expires_at > ?',
          [id, now],
        ),
      ),
      rotateRefreshToken: async ({ id, oldHash, newHash, expiresAt, now }) => runInTx(async (tx) => {
        const result = await tx.execute({
          sql: `UPDATE sessions
                SET refresh_token_hash = ?, expires_at = ?
                WHERE id = ? AND refresh_token_hash = ? AND revoked_at IS NULL AND expires_at > ?`,
          args: [newHash, expiresAt, id, oldHash, now],
        })
        if (result.rowsAffected !== 1) return false
        await tx.execute({
          sql: `INSERT OR IGNORE INTO session_refresh_history (token_hash, session_id, rotated_at)
                VALUES (?, ?, ?)`,
          args: [oldHash, id, now],
        })
        return true
      }),
      revoke: async (id, now) => {
        const result = await run(
          'UPDATE sessions SET revoked_at = ? WHERE id = ? AND revoked_at IS NULL',
          [now, id],
        )
        return result.rowsAffected === 1
      },
      revokeAllForUser: async (userId, now) => {
        const result = await run(
          'UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL',
          [now, userId],
        )
        return result.rowsAffected ?? 0
      },
      deleteExpired: async (now) => {
        const result = await run(
          'DELETE FROM sessions WHERE expires_at <= ? OR (revoked_at IS NOT NULL AND revoked_at <= ?)',
          [now, now],
        )
        return result.rowsAffected ?? 0
      },
    },
    trips: {
      create: async (trip) => {
        await run(
          `INSERT INTO trips (
            id, user_id, departure_location, destination, travellers, days,
            budget, budget_type, itinerary_json, model, created_at, updated_at, idempotency_key
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            trip.id, trip.userId, trip.departureLocation, trip.destination, trip.travellers, trip.days,
            trip.budget, trip.budgetType, JSON.stringify(trip.itinerary), trip.model,
            trip.createdAt, trip.updatedAt ?? trip.createdAt, trip.idempotencyKey ?? null,
          ],
        )
        return mapTrip(await findTripById(trip.userId, trip.id))
      },
      createGenerated: async (trip, operation) => runInTx(async (tx) => {
        await tx.execute({
          sql: `INSERT INTO trips (
            id, user_id, departure_location, destination, travellers, days,
            budget, budget_type, itinerary_json, model, created_at, updated_at, idempotency_key
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          args: [
            trip.id, trip.userId, trip.departureLocation, trip.destination, trip.travellers, trip.days,
            trip.budget, trip.budgetType, JSON.stringify(trip.itinerary), trip.model,
            trip.createdAt, trip.updatedAt ?? trip.createdAt, trip.idempotencyKey,
          ],
        })
        await tx.execute({
          sql: `INSERT INTO trip_generation_requests (
            user_id, idempotency_key, request_hash, trip_id, created_at
          ) VALUES (?, ?, ?, ?, ?)`,
          args: [trip.userId, operation.idempotencyKey, operation.requestHash, trip.id, operation.createdAt],
        })
        const row = (await tx.execute({
          sql: 'SELECT * FROM trips WHERE id = ? AND user_id = ?',
          args: [trip.id, trip.userId],
        })).rows[0]
        return mapTrip(row)
      }),
      findGenerationByKey: async (userId, idempotencyKey) => {
        const row = await getOne(
          `SELECT requests.request_hash, trips.*
           FROM trip_generation_requests AS requests
           JOIN trips ON trips.id = requests.trip_id AND trips.user_id = requests.user_id
           WHERE requests.user_id = ? AND requests.idempotency_key = ?`,
          [userId, idempotencyKey],
        )
        return row && { requestHash: row.request_hash, trip: mapTrip(row) }
      },
      listByUser: async (userId) => (
        await getAll(
          `SELECT id, departure_location, destination, travellers, days, budget,
                  budget_type, model, created_at, updated_at
           FROM trips WHERE user_id = ?
           ORDER BY created_at DESC, id DESC`,
          [userId],
        )
      ).map(mapTripSummary),
      findByIdForUser: async (userId, id) => mapTrip(await findTripById(userId, id)),
      updateInputsForUser: async (userId, id, inputs, updatedAt) => {
        const result = await run(
          `UPDATE trips
           SET departure_location = ?, destination = ?, travellers = ?,
               days = ?, budget = ?, budget_type = ?, updated_at = ?
           WHERE id = ? AND user_id = ?`,
          [
            inputs.departureLocation, inputs.destination, inputs.travellers,
            inputs.days, inputs.budget, inputs.budgetType, updatedAt, id, userId,
          ],
        )
        return result.rowsAffected === 1 ? mapTrip(await findTripById(userId, id)) : null
      },
      updateGeneratedForUser: async ({ userId, id, trip, operation, updatedAt }) => runInTx(async (tx) => {
        const result = await tx.execute({
          sql: `UPDATE trips
                SET departure_location = ?, destination = ?, travellers = ?, days = ?,
                    budget = ?, budget_type = ?, itinerary_json = ?, model = ?, updated_at = ?
                WHERE id = ? AND user_id = ?`,
          args: [
            trip.departureLocation, trip.destination, trip.travellers, trip.days,
            trip.budget, trip.budgetType, JSON.stringify(trip.itinerary), trip.model,
            updatedAt, id, userId,
          ],
        })
        if (result.rowsAffected !== 1) return null
        await tx.execute({
          sql: `INSERT INTO trip_generation_requests (
            user_id, idempotency_key, request_hash, trip_id, created_at
          ) VALUES (?, ?, ?, ?, ?)`,
          args: [userId, operation.idempotencyKey, operation.requestHash, id, updatedAt],
        })
        const row = (await tx.execute({
          sql: 'SELECT * FROM trips WHERE id = ? AND user_id = ?',
          args: [id, userId],
        })).rows[0]
        return mapTrip(row)
      }),
      deleteForUser: async (userId, id) => (
        (await run('DELETE FROM trips WHERE id = ? AND user_id = ?', [id, userId])).rowsAffected === 1
      ),
    },
    group: {
      listTravellers: async (tripId, userId) => (
        await getAll(
          `SELECT * FROM trip_travellers
           WHERE trip_id = ? AND user_id = ?
           ORDER BY is_active DESC, sort_order ASC, created_at ASC`,
          [tripId, userId],
        )
      ).map(mapTraveller),
      countTravellers: async (tripId, userId) => Number(
        (await getOne(
          'SELECT COUNT(*) AS count FROM trip_travellers WHERE trip_id = ? AND user_id = ?',
          [tripId, userId],
        ))?.count ?? 0,
      ),
      countExpenses: async (tripId, userId) => Number(
        (await getOne(
          'SELECT COUNT(*) AS count FROM trip_expenses WHERE trip_id = ? AND user_id = ?',
          [tripId, userId],
        ))?.count ?? 0,
      ),
      countPayments: async (tripId, userId) => Number(
        (await getOne(
          'SELECT COUNT(*) AS count FROM trip_payments WHERE trip_id = ? AND user_id = ?',
          [tripId, userId],
        ))?.count ?? 0,
      ),
      findTraveller: async (tripId, userId, id) => mapTraveller(await findTravellerRow(id, tripId, userId)),
      ensureInitialTravellers: async ({ tripId, userId, count, now }) => runInTx(async (tx) => {
        const existing = (await tx.execute({
          sql: `SELECT * FROM trip_travellers
                WHERE trip_id = ? AND user_id = ?
                ORDER BY is_active DESC, sort_order ASC, created_at ASC`,
          args: [tripId, userId],
        })).rows
        if (existing.length > 0) return existing.map(mapTraveller)
        const total = Math.min(TRIP_LIMITS.MAX_TRAVELLERS, Math.max(1, Number(count) || 1))
        for (let i = 0; i < total; i += 1) {
          await tx.execute({
            sql: `INSERT INTO trip_travellers (
              id, trip_id, user_id, name, pickup_location, pickup_time, sort_order, is_active, created_at, updated_at
            ) VALUES (?, ?, ?, ?, '', '', ?, 1, ?, ?)`,
            args: [randomUUID(), tripId, userId, `Traveller ${i + 1}`, i, now, now],
          })
        }
        return (await tx.execute({
          sql: `SELECT * FROM trip_travellers
                WHERE trip_id = ? AND user_id = ?
                ORDER BY is_active DESC, sort_order ASC, created_at ASC`,
          args: [tripId, userId],
        })).rows.map(mapTraveller)
      }),
      addTraveller: async ({ id, tripId, userId, name, pickupLocation, pickupTime, now }) => runInTx(async (tx) => {
        const maxRow = (await tx.execute({
          sql: 'SELECT COALESCE(MAX(sort_order), -1) AS max_order FROM trip_travellers WHERE trip_id = ? AND user_id = ?',
          args: [tripId, userId],
        })).rows[0]
        await tx.execute({
          sql: `INSERT INTO trip_travellers (
            id, trip_id, user_id, name, pickup_location, pickup_time, sort_order, is_active, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`,
          args: [id, tripId, userId, name, pickupLocation, pickupTime, Number(maxRow.max_order) + 1, now, now],
        })
        await recalculateEqualExpenseShares(tripId, userId, tx.execute.bind(tx))
        const row = (await tx.execute({
          sql: 'SELECT * FROM trip_travellers WHERE id = ? AND trip_id = ? AND user_id = ?',
          args: [id, tripId, userId],
        })).rows[0]
        return mapTraveller(row)
      }),
      updateTraveller: async ({ id, tripId, userId, name, pickupLocation, pickupTime, isActive, now }) => runInTx(async (tx) => {
        const prev = (await tx.execute({
          sql: 'SELECT * FROM trip_travellers WHERE id = ? AND trip_id = ? AND user_id = ?',
          args: [id, tripId, userId],
        })).rows[0]
        if (!prev) return null
        await tx.execute({
          sql: `UPDATE trip_travellers
                SET name = ?, pickup_location = ?, pickup_time = ?, is_active = ?, updated_at = ?
                WHERE id = ? AND trip_id = ? AND user_id = ?`,
          args: [name, pickupLocation, pickupTime, isActive ? 1 : 0, now, id, tripId, userId],
        })
        if ((Number(prev.is_active) === 1) !== Boolean(isActive)) {
          await recalculateEqualExpenseShares(tripId, userId, tx.execute.bind(tx))
        }
        const row = (await tx.execute({
          sql: 'SELECT * FROM trip_travellers WHERE id = ? AND trip_id = ? AND user_id = ?',
          args: [id, tripId, userId],
        })).rows[0]
        return mapTraveller(row)
      }),
      removeTraveller: async ({ id, tripId, userId, now }) => runInTx(async (tx) => {
        const existing = (await tx.execute({
          sql: 'SELECT * FROM trip_travellers WHERE id = ? AND trip_id = ? AND user_id = ?',
          args: [id, tripId, userId],
        })).rows[0]
        if (!existing) return null

        const paymentCount = Number((await tx.execute({
          sql: 'SELECT COUNT(*) AS count FROM trip_payments WHERE traveller_id = ? AND trip_id = ? AND user_id = ?',
          args: [id, tripId, userId],
        })).rows[0].count)
        const customShareCount = Number((await tx.execute({
          sql: `SELECT COUNT(*) AS count
                FROM trip_expense_shares AS s
                JOIN trip_expenses AS e ON e.id = s.expense_id
                WHERE s.traveller_id = ? AND e.trip_id = ? AND e.user_id = ?
                  AND e.split_type IN ('custom', 'selected')`,
          args: [id, tripId, userId],
        })).rows[0].count)

        if (paymentCount > 0 || customShareCount > 0) {
          await tx.execute({
            sql: 'UPDATE trip_travellers SET is_active = 0, updated_at = ? WHERE id = ? AND trip_id = ? AND user_id = ?',
            args: [now, id, tripId, userId],
          })
          await recalculateEqualExpenseShares(tripId, userId, tx.execute.bind(tx))
          const row = (await tx.execute({
            sql: 'SELECT * FROM trip_travellers WHERE id = ? AND trip_id = ? AND user_id = ?',
            args: [id, tripId, userId],
          })).rows[0]
          return {
            action: 'archived',
            reason: paymentCount > 0
              ? 'Archived to preserve existing payment history.'
              : 'Archived to preserve existing custom or selected-traveller expense splits.',
            traveller: mapTraveller(row),
          }
        }

        await tx.execute({
          sql: 'DELETE FROM trip_travellers WHERE id = ? AND trip_id = ? AND user_id = ?',
          args: [id, tripId, userId],
        })
        await recalculateEqualExpenseShares(tripId, userId, tx.execute.bind(tx))
        return { action: 'deleted', travellerId: id }
      }),
      listExpenses: async (tripId, userId) => {
        const rows = await getAll(
          `SELECT * FROM trip_expenses
           WHERE trip_id = ? AND user_id = ?
           ORDER BY created_at DESC, id DESC`,
          [tripId, userId],
        )
        const shareRows = await getAll(
          `SELECT s.expense_id, s.traveller_id, s.share_paise
           FROM trip_expense_shares AS s
           JOIN trip_expenses AS e ON e.id = s.expense_id
           WHERE e.trip_id = ? AND e.user_id = ?`,
          [tripId, userId],
        )
        const sharesByExpense = new Map()
        for (const share of shareRows) {
          if (!sharesByExpense.has(share.expense_id)) sharesByExpense.set(share.expense_id, [])
          sharesByExpense.get(share.expense_id).push({
            travellerId: share.traveller_id,
            sharePaise: Number(share.share_paise),
          })
        }
        return rows.map((row) => mapExpense(row, sharesByExpense.get(row.id) ?? []))
      },
      findExpense: async (tripId, userId, id) => {
        const row = await findExpenseRow(id, tripId, userId)
        return row ? mapExpense(row, await readExpenseShares(row.id)) : null
      },
      findExpenseByIdempotencyKey: async (userId, idempotencyKey) => {
        const row = await getOne(
          'SELECT * FROM trip_expenses WHERE user_id = ? AND idempotency_key = ?',
          [userId, idempotencyKey],
        )
        return row ? mapExpense(row, await readExpenseShares(row.id)) : null
      },
      createExpense: async ({
        id, tripId, userId, title, category, description,
        amountPaise, splitType, source, sourceKey, idempotencyKey, shares, now,
      }) => runInTx(async (tx) => {
        await tx.execute({
          sql: `INSERT INTO trip_expenses (
            id, trip_id, user_id, title, category, description,
            amount_paise, split_type, source, source_key, idempotency_key,
            created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          args: [
            id, tripId, userId, title, category, description,
            amountPaise, splitType, source, sourceKey, idempotencyKey, now, now,
          ],
        })
        for (const share of shares) {
          await tx.execute({
            sql: 'INSERT INTO trip_expense_shares (expense_id, traveller_id, share_paise) VALUES (?, ?, ?)',
            args: [id, share.travellerId, share.sharePaise],
          })
        }
        const row = (await tx.execute({
          sql: 'SELECT * FROM trip_expenses WHERE id = ? AND trip_id = ? AND user_id = ?',
          args: [id, tripId, userId],
        })).rows[0]
        return mapExpense(row, shares)
      }),
      updateExpense: async ({
        id, tripId, userId, title, category, description,
        amountPaise, splitType, shares, now,
      }) => runInTx(async (tx) => {
        const result = await tx.execute({
          sql: `UPDATE trip_expenses
                SET title = ?, category = ?, description = ?, amount_paise = ?, split_type = ?, updated_at = ?
                WHERE id = ? AND trip_id = ? AND user_id = ?`,
          args: [title, category, description, amountPaise, splitType, now, id, tripId, userId],
        })
        if (result.rowsAffected !== 1) return null
        await tx.execute({
          sql: 'DELETE FROM trip_expense_shares WHERE expense_id = ?',
          args: [id],
        })
        for (const share of shares) {
          await tx.execute({
            sql: 'INSERT INTO trip_expense_shares (expense_id, traveller_id, share_paise) VALUES (?, ?, ?)',
            args: [id, share.travellerId, share.sharePaise],
          })
        }
        const row = (await tx.execute({
          sql: 'SELECT * FROM trip_expenses WHERE id = ? AND trip_id = ? AND user_id = ?',
          args: [id, tripId, userId],
        })).rows[0]
        return mapExpense(row, shares)
      }),
      deleteExpense: async (tripId, userId, id) => (
        (await run(
          'DELETE FROM trip_expenses WHERE id = ? AND trip_id = ? AND user_id = ?',
          [id, tripId, userId],
        )).rowsAffected === 1
      ),
      importEstimatedExpenses: async ({ tripId, userId, items, now }) => runInTx(async (tx) => {
        const activeIds = (await tx.execute({
          sql: `SELECT id FROM trip_travellers
                WHERE trip_id = ? AND user_id = ? AND is_active = 1
                ORDER BY sort_order ASC, created_at ASC`,
          args: [tripId, userId],
        })).rows.map((row) => row.id)
        let importedCount = 0
        let skippedCount = 0
        for (const item of items) {
          const existing = (await tx.execute({
            sql: 'SELECT id FROM trip_expenses WHERE trip_id = ? AND source_key = ?',
            args: [tripId, item.sourceKey],
          })).rows[0]
          if (existing) {
            skippedCount += 1
            continue
          }
          const expenseId = randomUUID()
          await tx.execute({
            sql: `INSERT INTO trip_expenses (
              id, trip_id, user_id, title, category, description,
              amount_paise, split_type, source, source_key, idempotency_key,
              created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, 'equal', 'ai_estimate_import', ?, NULL, ?, ?)`,
            args: [expenseId, tripId, userId, item.title, item.category, item.description, item.amountPaise, item.sourceKey, now, now],
          })
          if (activeIds.length > 0) {
            const amounts = splitEqualPaise(item.amountPaise, activeIds.length)
            for (let i = 0; i < activeIds.length; i += 1) {
              await tx.execute({
                sql: 'INSERT INTO trip_expense_shares (expense_id, traveller_id, share_paise) VALUES (?, ?, ?)',
                args: [expenseId, activeIds[i], amounts[i]],
              })
            }
          }
          importedCount += 1
        }
        return { importedCount, skippedCount }
      }),
      listPayments: async (tripId, userId) => (
        await getAll(
          `SELECT * FROM trip_payments
           WHERE trip_id = ? AND user_id = ?
           ORDER BY payment_date DESC, created_at DESC, id DESC`,
          [tripId, userId],
        )
      ).map(mapPayment),
      findPayment: async (tripId, userId, id) => mapPayment(await findPaymentRow(id, tripId, userId)),
      findPaymentByIdempotencyKey: async (userId, idempotencyKey) => mapPayment(
        await getOne(
          'SELECT * FROM trip_payments WHERE user_id = ? AND idempotency_key = ?',
          [userId, idempotencyKey],
        ),
      ),
      createPayment: async ({
        id, tripId, userId, travellerId, category, amountPaise,
        paymentDate, paymentMethod, notes, idempotencyKey, now,
      }) => runInTx(async (tx) => {
        await tx.execute({
          sql: `INSERT INTO trip_payments (
            id, trip_id, user_id, traveller_id, category, amount_paise,
            payment_date, payment_method, notes, idempotency_key,
            created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          args: [
            id, tripId, userId, travellerId, category, amountPaise,
            paymentDate, paymentMethod, notes, idempotencyKey, now, now,
          ],
        })
        const row = (await tx.execute({
          sql: 'SELECT * FROM trip_payments WHERE id = ? AND trip_id = ? AND user_id = ?',
          args: [id, tripId, userId],
        })).rows[0]
        return mapPayment(row)
      }),
      updatePayment: async ({
        id, tripId, userId, travellerId, category, amountPaise,
        paymentDate, paymentMethod, notes, now,
      }) => {
        const result = await run(
          `UPDATE trip_payments
           SET traveller_id = ?, category = ?, amount_paise = ?, payment_date = ?,
               payment_method = ?, notes = ?, updated_at = ?
           WHERE id = ? AND trip_id = ? AND user_id = ?`,
          [travellerId, category, amountPaise, paymentDate, paymentMethod, notes, now, id, tripId, userId],
        )
        return result.rowsAffected === 1 ? mapPayment(await findPaymentRow(id, tripId, userId)) : null
      },
      deletePayment: async (tripId, userId, id) => (
        (await run(
          'DELETE FROM trip_payments WHERE id = ? AND trip_id = ? AND user_id = ?',
          [id, tripId, userId],
        )).rowsAffected === 1
      ),
    },
  }
}

export const createLibsqlStore = async ({
  url = process.env.TURSO_DATABASE_URL,
  authToken = process.env.TURSO_AUTH_TOKEN,
} = {}) => {
  if (!url || typeof url !== 'string') {
    throw new Error('TURSO_DATABASE_URL is required for the Turso/libSQL store.')
  }
  const isLocalFile = url.startsWith('file:')
  if (!isLocalFile && !authToken) {
    throw new Error('TURSO_AUTH_TOKEN is required when connecting to a remote Turso database.')
  }

  const client = createClient({
    url,
    ...(authToken ? { authToken } : {}),
  })
  await client.execute('PRAGMA foreign_keys = ON')
  await runMigrations(client)

  const runInTx = async (callback) => {
    const tx = await client.transaction('write')
    try {
      const value = await callback(tx)
      await tx.commit()
      return value
    } catch (error) {
      await tx.rollback()
      throw error
    }
  }

  const repos = buildRepositories(client.execute.bind(client), runInTx)

  return {
    dialect: 'libsql',
    close: () => client.close(),
    transaction: async (callback) => runInTx(async (tx) => {
      const scopedRepos = buildRepositories(tx.execute.bind(tx), async (inner) => inner(tx))
      return callback(scopedRepos)
    }),
    ...repos,
  }
}
