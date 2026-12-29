// Each adapter of the catalog runs the same tests.
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { createDoc } from '@inlay-ts/core'
import { fsTarget } from '../src/fs.ts'
import { blobCatalog, createStorage, MemoryTarget } from '../src/index.ts'
import type { SavedDocument } from '../src/index.ts'
import { catalogSchema, migrateCatalog, PostgresCatalog } from '../src/postgres.ts'
import { catalogDatabase } from './catalog-database.ts'
import { catalogSuite } from './catalog-suite.ts'
import { memoryHandle } from './fixtures.ts'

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

const { db, emptyTables } = catalogDatabase()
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

  it('takes a lock in its one statement, because two processes can start at the same time', async () => {
    const statements: string[] = []
    await migrateCatalog({
      query: async text => {
        statements.push(text)
        return { rows: [] }
      },
    })
    expect(statements).toHaveLength(1)
    expect(statements[0]).toMatch(/pg_advisory_xact_lock.*create table/s)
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

/** A catalog that puts the plan of each statement into `plans`, and runs none of them. */
const planned = (plans: string[]) =>
  new PostgresCatalog({
    query: async (text, params) => {
      const { rows } = await db.query(`explain ${text}`, params)
      plans.push(JSON.stringify(rows))
      return { rows: [] }
    },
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

  it('finds the folders in a folder with an index, for a list and for a purge', async () => {
    await emptyTables()
    const plans: string[] = []
    const catalog = planned(plans)
    // The tables are empty, so PostgreSQL reads all of a table when it can.
    await db.query('set enable_seqscan = off')
    try {
      await catalog.list('acme', 'a')
      await catalog.purge('acme', 'a')
    } finally {
      await db.query('reset enable_seqscan')
    }
    expect(plans).toHaveLength(2)
    for (const plan of plans) expect(plan).toContain('inlay_storage_entries_parent')
  })

  it('locks the folder of a save and of an add, because a purge can run at the same time', async () => {
    const plans: string[] = []
    const catalog = planned(plans)
    await catalog.save('acme', board('plan', ['a']))
    // An add also locks the document.
    await catalog.addToFolder('acme', 'plan', 'a')
    expect(plans.map(plan => plan.split('LockRows').length - 1)).toEqual([1, 2])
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

  it('keeps the time of the newest save when two saves end in the other order', async () => {
    const catalog = await emptyTables()
    await catalog.save('acme', { ...board('plan'), savedAt: 2 })
    expect(await catalog.save('acme', board('plan'))).toMatchObject({ savedAt: 2 })
  })

  it('gives its engine to a document that has none, as the files do', async () => {
    const catalog = await emptyTables()
    await db.query(
      `insert into inlay_storage_entries (owner, id, name, type) values ('acme', 'plan', 'Plan', 'board')`,
    )
    expect(await catalog.save('acme', board('plan'))).toMatchObject({ name: 'Plan', engine: 'yjs' })
  })

  it('gives an error for a save when it cannot read the row, so the version stays', async () => {
    const target = new MemoryTarget()
    const storage = createStorage(target, { catalog: await emptyTables() })
    const handle = memoryHandle()
    createDoc(handle, 'board')
    await storage.save('acme', handle, { id: 'plan' })
    await db.query(`update inlay_storage_entries set deleted_at = 'NaN'`)
    await expect(storage.save('acme', handle, { id: 'plan' })).rejects.toThrow('is not an entry')
    expect(await target.list('acme/e/plan/v/')).toHaveLength(2)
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
