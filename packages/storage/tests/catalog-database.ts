// The tables of the catalog on PGlite, for the tests of one file. A host puts the tables in its own
// schema with the `search_path` of its connection, so the tests do not use `public`.
import { PGlite } from '@electric-sql/pglite'
import { afterAll, beforeAll } from 'vitest'
import { migrateCatalog, PostgresCatalog } from '../src/postgres.ts'

/** The start of PGlite blocks this process, for many seconds on a busy computer: no test has it. */
const START = 60_000

/** The database, and `emptyTables`: a catalog on it that has no entry. */
export function catalogDatabase() {
  const db = new PGlite()
  beforeAll(async () => {
    await db.exec('create schema host_app; set search_path to host_app')
    await migrateCatalog(db)
  }, START)
  afterAll(() => db.close())

  const emptyTables = async () => {
    await db.query('truncate inlay_storage_entries cascade')
    return new PostgresCatalog(db)
  }
  return { db, emptyTables }
}
