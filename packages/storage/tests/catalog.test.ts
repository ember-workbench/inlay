// Each adapter of the catalog runs the same tests.
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { PGlite } from '@electric-sql/pglite'
import { afterAll, describe, expect, it } from 'vitest'
import { fsTarget } from '../src/fs.ts'
import { blobCatalog, MemoryTarget } from '../src/index.ts'
import type { SavedDocument } from '../src/index.ts'
import { catalogSchema, migrateCatalog, PostgresCatalog } from '../src/postgres.ts'
import { catalogSuite } from './catalog-suite.ts'

catalogSuite('files in memory', () => blobCatalog(new MemoryTarget()))

const folders: string[] = []
afterAll(async () => {
  for (const dir of folders) await rm(dir, { recursive: true, force: true })
})

catalogSuite('files on a disk', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'inlay-catalog-'))
  folders.push(dir)
  return blobCatalog(fsTarget(dir))
})

// PostgreSQL, on PGlite. A host puts the tables in its own schema with the `search_path` of its
// connection, so the tests do not use `public`.
const db = new PGlite()
const migrated = (async () => {
  await db.exec('create schema host_app; set search_path to host_app')
  await migrateCatalog(db)
})()
afterAll(() => db.close())

const emptyTables = async () => {
  await migrated
  await db.query('truncate inlay_storage_entries cascade')
  return new PostgresCatalog(db)
}

catalogSuite('PostgreSQL (PGlite)', emptyTables)

const board = (id: string, folders: string[] = []): SavedDocument => ({
  id,
  folders,
  type: 'board',
  engine: 'yjs',
  savedAt: 1,
})

describe('migrateCatalog', () => {
  it('makes each table and index in the schema of the connection, and none in public', async () => {
    await migrated
    const { rows } = await db.query<{ schema: string; name: string }>(
      `select schemaname as schema, tablename as name from pg_tables where tablename like '%inlay%'
       union all select schemaname, indexname from pg_indexes where indexname like '%inlay%'`,
    )
    expect(rows.map(({ name }) => name)).toEqual(
      expect.arrayContaining(['inlay_storage_entries', 'inlay_storage_members']),
    )
    expect(new Set(rows.map(({ schema }) => schema))).toEqual(new Set(['host_app']))
    expect(rows.filter(({ name }) => !name.startsWith('inlay_storage_'))).toEqual([])
  })

  it('names no schema in a statement', () => {
    expect(catalogSchema.join('\n')).not.toMatch(/\w\.inlay_storage|public/)
  })

  it('can run again, and keeps the rows', async () => {
    const catalog = await emptyTables()
    await catalog.folder('acme', { id: 'a', name: 'A', parent: null })
    await catalog.save('acme', board('plan', ['a']))
    await migrateCatalog(db)
    expect(await catalog.list('acme', 'a')).toHaveLength(1)
  })
})

describe('PostgresCatalog', () => {
  it('runs one statement for each operation', async () => {
    await emptyTables()
    let calls = 0
    const catalog = new PostgresCatalog({
      query: (text, params) => {
        calls += 1
        return db.query(text, params)
      },
    })
    const runs: [string, () => Promise<unknown>][] = [
      ['folder', () => catalog.folder('acme', { id: 'a', name: 'A', parent: null })],
      ['save', () => catalog.save('acme', board('plan', ['a']))],
      ['list', () => catalog.list('acme', 'a')],
      ['list of the root', () => catalog.list('acme', null)],
      ['unfiled', () => catalog.unfiled('acme')],
      ['folders', () => catalog.folders('acme')],
      ['foldersOf', () => catalog.foldersOf('acme', 'plan')],
      ['trash', () => catalog.trash('acme')],
      ['entry', () => catalog.entry('acme', 'plan')],
      ['rename', () => catalog.rename('acme', 'plan', 'New')],
      ['move', () => catalog.move('acme', 'a', null)],
      ['removeFromFolder', () => catalog.removeFromFolder('acme', 'plan', 'a')],
      ['addToFolder', () => catalog.addToFolder('acme', 'plan', 'a')],
      ['remove', () => catalog.remove('acme', 'a', 1)],
      ['restore', () => catalog.restore('acme', 'a')],
      ['purge', () => catalog.purge('acme', 'a')],
    ]
    for (const [name, run] of runs) {
      calls = 0
      await run()
      expect([name, calls]).toEqual([name, 1])
    }
  })

  it('writes no entry when the write of its folders fails', async () => {
    const catalog = await emptyTables()
    await catalog.folder('acme', { id: 'a', name: 'A', parent: null })
    await db.query(
      `alter table inlay_storage_members add constraint no_plan check (document <> 'plan')`,
    )
    try {
      await expect(catalog.save('acme', board('plan', ['a']))).rejects.toThrow(/no_plan/)
      expect(await catalog.entry('acme', 'plan')).toBeUndefined()
    } finally {
      await db.query('alter table inlay_storage_members drop constraint no_plan')
    }
  })

  it('refuses a member row that joins two owners', async () => {
    const catalog = await emptyTables()
    await catalog.folder('acme-2', { id: 'theirs', name: 'Theirs', parent: null })
    await catalog.save('acme', board('plan'))
    for (const owner of ['acme', 'acme-2'])
      await expect(
        db.query('insert into inlay_storage_members values ($1, $2, $3)', [
          owner,
          'theirs',
          'plan',
        ]),
      ).rejects.toThrow(/foreign key/)
  })

  it('takes a name with U+0000, which a client can write', async () => {
    const catalog = await emptyTables()
    const saved = await catalog.save('acme', { ...board('plan'), name: 'A\0B' })
    expect(saved?.name).toBe('A\uFFFDB')
    expect(await catalog.rename('acme', 'plan', 'C\0')).toMatchObject({ name: 'C\uFFFD' })
    const folder = await catalog.folder('acme', { id: 'a', name: '\0', parent: null })
    expect(folder.name).toBe('\uFFFD')
  })

  it('leaves out a row with a kind that this version does not know, and does not write it', async () => {
    const catalog = await emptyTables()
    await db.query(
      `insert into inlay_storage_entries (owner, id, name, type) values ('acme', 'new', 'New', 'hologram')`,
    )
    expect(await catalog.unfiled('acme')).toEqual([])
    expect(await catalog.save('acme', board('new'))).toBeUndefined()
    await expect(catalog.folder('acme', { id: 'new', name: 'X', parent: null })).rejects.toThrow()
    const { rows } = await db.query('select name, type from inlay_storage_entries')
    expect(rows).toEqual([{ name: 'New', type: 'hologram' }])
  })
})
