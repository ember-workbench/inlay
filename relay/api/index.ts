// The entry of the Vercel Function (ADR 0003). Vercel calls the HTTP server that this module
// exports, for each request and each WebSocket. The Postgres bus joins the instances. The tables
// come from `migrate` at the start of each instance: an advisory lock keeps two starts apart.
import pg from 'pg'
import { migrate, pgListener } from '@dovetail-ts/server/postgres'
import { createRelay } from '../src/relay.ts'
import { readEnv } from '../src/env.ts'
import { Rooms } from '../src/rooms.ts'

const { url, listenUrl, cronSecret, iceServers } = readEnv(process.env)
const onError = (error: unknown) => console.error(error)

const db = new pg.Pool({ connectionString: url, max: 5 })
db.on('error', onError)
await migrate(db)
await new Rooms(db).migrate()

const listener = pgListener(
  async () => {
    const client = new pg.Client({ connectionString: listenUrl })
    await client.connect()
    return client
  },
  { onError },
)

const relay = await createRelay({ db, listener, cronSecret, iceServers, onError })

export default relay.http
