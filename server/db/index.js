import { createLibsqlStore } from './libsql.js'
import { createSqliteStore } from './sqlite.js'

export const createStore = async ({
  tursoDatabaseUrl = process.env.TURSO_DATABASE_URL,
  tursoAuthToken = process.env.TURSO_AUTH_TOKEN,
  databasePath = process.env.DATABASE_PATH,
  nodeEnvironment = process.env.NODE_ENV || 'development',
  allowLocalSqlite = process.env.ALLOW_LOCAL_SQLITE === 'true',
} = {}) => {
  const trimmedUrl = typeof tursoDatabaseUrl === 'string' ? tursoDatabaseUrl.trim() : ''
  if (trimmedUrl) {
    return createLibsqlStore({
      url: trimmedUrl,
      authToken: typeof tursoAuthToken === 'string' ? tursoAuthToken.trim() : undefined,
    })
  }

  if (nodeEnvironment === 'production' && !allowLocalSqlite) {
    throw new Error(
      'Production database is not configured. Set TURSO_DATABASE_URL and TURSO_AUTH_TOKEN (or ALLOW_LOCAL_SQLITE=true only when using persistent disk storage).',
    )
  }

  const sqliteStore = createSqliteStore(databasePath ? { databasePath } : undefined)
  return {
    dialect: 'sqlite',
    ...sqliteStore,
    transaction: async (callback) => sqliteStore.transaction(() => callback(sqliteStore)),
  }
}
