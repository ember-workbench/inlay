// PostgreSQL: a `BlobTarget` on one table (ADR 0008), and the catalog on two tables (ADR 0021). This
// entry has no dependency on a database driver: it types the database structurally, so a `pg` Pool
// and PGlite fit.
import { checkKey, isKey } from './target'
import type { BlobTarget } from './target'

export { catalogSchema, migrateCatalog, PostgresCatalog } from './postgres-catalog'

/** A row of a query result. */
export type Row = Record<string, unknown>

/** A PostgreSQL pool or client: a `pg.Pool` or PGlite. Each call is one statement. */
export interface Queryable {
  query<R extends Row = Row>(text: string, params?: unknown[]): Promise<{ rows: R[] }>
}

/**
 * The table of the bytes. The statement can run again. The key has the collation "C", so the order
 * of the rows is the order of the keys in each database, and a prefix search uses the primary key.
 */
export const storageSchema: readonly string[] = [
  `create table if not exists inlay_storage_blobs (
    key text collate "C" primary key,
    bytes bytea not null
  )`,
]

/** Makes the table of the bytes when it is absent. Run it when the host starts. */
export async function migrateStorage(db: Queryable): Promise<void> {
  for (const statement of storageSchema) await db.query(statement)
}

/** A `BlobTarget` on the table `inlay_storage_blobs` of `db`. */
export class PostgresTarget implements BlobTarget {
  constructor(private readonly db: Queryable) {}

  async put(key: string, bytes: Uint8Array): Promise<void> {
    checkKey(key)
    await this.db.query(
      `insert into inlay_storage_blobs (key, bytes) values ($1, $2)
       on conflict (key) do update set bytes = excluded.bytes`,
      [key, bytes],
    )
  }

  async get(key: string): Promise<Uint8Array | undefined> {
    checkKey(key)
    const { rows } = await this.db.query<{ bytes: Uint8Array }>(
      'select bytes from inlay_storage_blobs where key = $1',
      [key],
    )
    // A copy: `pg` gives a Buffer, which can share its memory with other rows.
    return rows[0] && Uint8Array.from(rows[0].bytes)
  }

  async delete(key: string): Promise<void> {
    checkKey(key)
    await this.db.query('delete from inlay_storage_blobs where key = $1', [key])
  }

  async list(prefix: string): Promise<string[]> {
    // A range, not a pattern: with row-level security, Postgres uses the primary key for a range
    // only. Each key that starts with the prefix is before the prefix with the last code point.
    const { rows } = await this.db.query<{ key: string }>(
      'select key from inlay_storage_blobs where key >= $1 and key < $2 order by key',
      [prefix, `${prefix}\u{10ffff}`],
    )
    // A row that the target did not write can have a key that `get` refuses.
    return rows.map(row => row.key).filter(isKey)
  }
}
