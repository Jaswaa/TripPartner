import 'dotenv/config'
import { createApp } from './app.js'
import { createStore } from './db/index.js'

const port = Number(process.env.PORT) || 3001
const host = '0.0.0.0'

const start = async () => {
  const store = await createStore()
  if (typeof store.sessions?.deleteExpired === 'function') {
    try {
      await store.sessions.deleteExpired(new Date().toISOString())
    } catch (cleanupError) {
      console.warn('Expired session cleanup skipped:', cleanupError instanceof Error ? cleanupError.message : 'Unknown error')
    }
  }
  if (typeof store.passwordResets?.deleteExpired === 'function') {
    try {
      await store.passwordResets.deleteExpired(new Date().toISOString())
    } catch (cleanupError) {
      console.warn('Expired password reset cleanup skipped:', cleanupError instanceof Error ? cleanupError.message : 'Unknown error')
    }
  }
  const app = createApp({ store })
  const server = app.listen(port, host, () => {
    console.log(`TripPartner API listening on port ${port} (db=${store.dialect})`)
  })

  const shutdown = (signal) => {
    console.info(`Received ${signal}; shutting down gracefully.`)
    server.close(async () => {
      try {
        await store.close()
      } finally {
        process.exit(0)
      }
    })
  }

  process.on('SIGTERM', () => shutdown('SIGTERM'))
  process.on('SIGINT', () => shutdown('SIGINT'))
}

start().catch((error) => {
  console.error(
    'Failed to start TripPartner server:',
    error instanceof Error ? error.message : 'Unknown error',
  )
  process.exit(1)
})
