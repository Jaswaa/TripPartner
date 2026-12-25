import 'dotenv/config'
import { createApp } from './app.js'
import { createSqliteStore } from './db/sqlite.js'

const port = Number(process.env.PORT) || 3001
const store = createSqliteStore()
const app = createApp({ store })

app.listen(port, () => {
  console.log(`TripPartner API listening at http://localhost:${port}`)
})
