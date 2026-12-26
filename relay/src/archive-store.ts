// The place of the meeting archives (ADR 0003): the table of `@inlay-ts/storage` in Postgres, or a
// bucket of an S3-compatible service. With a bucket, Postgres keeps only the key and the size of
// each object.
import type { PgQueryable } from '@dovetail-ts/server/postgres'
import { checkKey } from '@inlay-ts/storage'
import type { BlobTarget } from '@inlay-ts/storage'
import { PostgresTarget, migrateStorage } from '@inlay-ts/storage/postgres'
import type { ArchiveBucket } from './env.ts'

export interface ArchiveStore {
  readonly target: BlobTarget
  /** Makes the tables of the store when they are not there. */
  migrate(): Promise<void>
  /** The bytes of all archives together. */
  bytes(): Promise<number>
  /** Deletes each key of `owners`: the first part of a key is its owner (ADR 0008). */
  remove(owners: readonly string[]): Promise<void>
}

async function sum(db: PgQueryable, statement: string): Promise<number> {
  const { rows } = await db.query<{ n: string | number | null }>(statement)
  return Number(rows[0]?.n ?? 0)
}

/** The archives in the table `inlay_storage_blobs` of `db`. */
export function postgresStore(db: PgQueryable): ArchiveStore {
  return {
    target: new PostgresTarget(db),
    migrate: () => migrateStorage(db),
    bytes: () =>
      sum(db, 'select coalesce(sum(octet_length(bytes)), 0) as n from inlay_storage_blobs'),
    async remove(owners) {
      await db.query(
        "delete from inlay_storage_blobs where split_part(key, '/', 1) = any($1::text[])",
        [owners],
      )
    },
  }
}

/** The list of the objects in the bucket. It has no bytes of a document. */
export const ARCHIVE_OBJECTS_SCHEMA = [
  `create table if not exists inlay_relay_archive_objects (
    key text collate "C" primary key,
    owner text not null,
    bytes bigint not null
  )`,
  `create index if not exists inlay_relay_archive_objects_owner
    on inlay_relay_archive_objects (owner)`,
]

/** The objects that `remove` deletes at one time. */
const DELETES = 20

/**
 * The archives in a bucket. The row of an object comes before the object, and goes after it. So
 * each object has a row, also when the bucket or the relay stops between the two steps, and
 * `remove` finds each object with no list of the bucket. A row can have no object: a write that
 * failed counts until `remove`.
 *
 * The store also counts and removes the archives in Postgres, because a relay can have some from
 * the time before it had a bucket.
 */
export function bucketStore(db: PgQueryable, bucket: BlobTarget): ArchiveStore {
  const before = postgresStore(db)
  const erase = async (key: string) => {
    await bucket.delete(key)
    await db.query('delete from inlay_relay_archive_objects where key = $1', [key])
  }
  return {
    target: {
      async put(key, bytes) {
        checkKey(key)
        const size = bytes.byteLength
        // The larger size counts until the bucket has the new bytes. A failed put deletes nothing:
        // the key can have the bytes of an earlier put, or of a different instance.
        await db.query(
          `insert into inlay_relay_archive_objects as o (key, owner, bytes) values ($1, $2, $3)
           on conflict (key) do update set bytes = greatest(o.bytes, excluded.bytes)`,
          [key, key.split('/', 1)[0], size],
        )
        await bucket.put(key, bytes)
        await db.query('update inlay_relay_archive_objects set bytes = $2 where key = $1', [
          key,
          size,
        ])
      },
      get: key => bucket.get(key),
      delete: erase,
      list: prefix => bucket.list(prefix),
    },

    async migrate() {
      await before.migrate()
      for (const statement of ARCHIVE_OBJECTS_SCHEMA) await db.query(statement)
    },

    bytes: async () =>
      (await before.bytes()) +
      (await sum(db, 'select coalesce(sum(bytes), 0) as n from inlay_relay_archive_objects')),

    async remove(owners) {
      await before.remove(owners)
      const { rows } = await db.query<{ key: string }>(
        'select key from inlay_relay_archive_objects where owner = any($1::text[])',
        [owners],
      )
      for (let i = 0; i < rows.length; i += DELETES) {
        await Promise.all(rows.slice(i, i + DELETES).map(({ key }) => erase(key)))
      }
    },
  }
}

/** The bucket of the settings. The S3 client loads only for a relay that has a bucket. */
export async function openBucket(settings: ArchiveBucket): Promise<BlobTarget> {
  const { S3Client } = await import('@aws-sdk/client-s3')
  const { s3Target } = await import('@inlay-ts/storage/s3')
  const { name, region, endpoint, pathStyle, credentials } = settings
  const client = new S3Client({
    region,
    // MinIO has no DNS name for each bucket, so the bucket is in the path. A new bucket of Railway
    // refuses an address with the bucket in the path.
    forcePathStyle: pathStyle,
    ...(endpoint === undefined ? {} : { endpoint }),
    ...(credentials === undefined ? {} : { credentials }),
    // The default has no time limit. A join of an old room waits for its archive.
    requestHandler: {
      connectionTimeout: 5_000,
      requestTimeout: 30_000,
      throwOnRequestTimeout: true,
    },
  })
  return s3Target({ client, bucket: name })
}
