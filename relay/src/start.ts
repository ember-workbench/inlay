// The start of the relay on a real Postgres: the pool, the tables, the LISTEN connection and the
// relay. The Vercel entry (`api/index.ts`) and the Node server (`src/main.ts`) both use it. The
// tables come from `migrate` at each start: an advisory lock keeps two starts apart.
import pg from 'pg'
import { migrate, pgListener } from '@dovetail-ts/server/postgres'
import { createRelay } from './relay.ts'
import type { Relay } from './relay.ts'
import type { RelayEnv } from './env.ts'
import { Rooms } from './rooms.ts'

/** A relay on Postgres. `close` stops the relay, then the pool. */
export interface StartedRelay {
  relay: Relay
  close(): Promise<void>
}

export async function startRelay(env: RelayEnv): Promise<StartedRelay> {
  const { url, listenUrl, cronSecret, iceServers } = env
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
  return {
    relay,
    close: async () => {
      await relay.close()
      await db.end()
    },
  }
}
