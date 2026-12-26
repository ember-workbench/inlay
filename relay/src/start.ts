// The start of the relay on a real Postgres: the pool, the tables, the LISTEN connection and the
// relay. The Vercel entry (`api/index.ts`) and the Node server (`src/main.ts`) both use it. The
// tables come from `migrate` at each start: an advisory lock keeps two starts apart.
import pg from 'pg'
import { migrate, pgListener } from '@dovetail-ts/server/postgres'
import { RoomArchive } from './archive.ts'
import { bucketStore, openBucket, postgresStore } from './archive-store.ts'
import { forLog } from './log.ts'
import { createRelay } from './relay.ts'
import { cachedIndex } from './share.ts'
import type { Relay } from './relay.ts'
import type { RelayEnv } from './env.ts'
import { Rooms } from './rooms.ts'

/** A relay on Postgres. `close` stops the relay, then the pool. */
export interface StartedRelay {
  relay: Relay
  close(): Promise<void>
}

export async function startRelay(env: RelayEnv): Promise<StartedRelay> {
  const { url, listenUrl, cronSecret, iceServers, archiveRetentionMs, archiveMaxBytes } = env
  const { archiveBucket } = env
  const onError = (error: unknown) => console.error(forLog(error))

  const db = new pg.Pool({ connectionString: url, max: 5 })
  db.on('error', onError)
  await migrate(db)
  await new Rooms(db).migrate()
  // The archive of the meeting rooms (ADR 0009, D5): in the bucket of the settings, or in Postgres.
  const archive = new RoomArchive(db, {
    store: archiveBucket ? bucketStore(db, await openBucket(archiveBucket)) : postgresStore(db),
    maxBytes: archiveMaxBytes,
    retentionMs: archiveRetentionMs,
  })
  await archive.migrate()

  const listener = pgListener(
    async () => {
      const client = new pg.Client({ connectionString: listenUrl })
      await client.connect()
      return client
    },
    { onError },
  )

  const relay = await createRelay({
    db,
    listener,
    cronSecret,
    iceServers,
    archive,
    onError,
    meetOrigin: env.meetOrigin,
    ...(env.meetIndexUrl ? { meetIndex: cachedIndex(env.meetIndexUrl) } : {}),
  })
  return {
    relay,
    close: async () => {
      await relay.close()
      await db.end()
    },
  }
}
