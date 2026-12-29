// Nothing deletes a document or a version with no explicit request for that document (ADR 0021).
// Each test runs on each adapter of the catalog.
import { describe, expect, it } from 'vitest'
import { createDoc, META, openDoc } from '@inlay-ts/core'
import {
  archiveMeeting,
  blobCatalog,
  createStorage,
  MemoryTarget,
  StorageError,
} from '../src/index.ts'
import type { BlobTarget, Catalog, Entry } from '../src/index.ts'
import { catalogDatabase } from './catalog-database.ts'
import { manualClock, memoryHandle } from './fixtures.ts'

const { emptyTables } = catalogDatabase()

const ADAPTERS: [string, (target: BlobTarget) => Promise<Catalog>][] = [
  ['files', async target => blobCatalog(target)],
  ['PostgreSQL (PGlite)', emptyTables],
]

const ids = (entries: Entry[]) => entries.map(({ id }) => id)

function board(card = 'c1') {
  const handle = memoryHandle()
  createDoc(handle, 'board').set(card, { id: card, rank: 'V' })
  return handle
}

/** A pseudo-random number from 0 to `below` - 1, the same ones for the same seed. */
function dice(seed: number) {
  let state = seed
  return (below: number) => {
    state = (Math.imul(state, 1_103_515_245) + 12_345) & 0x7fffffff
    return Math.floor((state / 0x80000000) * below)
  }
}

describe.each(ADAPTERS)('a document stays: %s', (_, make) => {
  async function setup(options: { keep?: number } = {}) {
    const target = new MemoryTarget()
    const time = manualClock()
    const catalog = await make(target)
    const storage = createStorage(target, { catalog, clock: time.clock, ...options })
    /** The keys of the versions of all documents. */
    const versions = async () => (await target.list('acme/')).filter(key => key.includes('/v/'))
    return { target, time, catalog, storage, versions }
  }

  /** The folder q1 with the folder sub. `plan` is in q1 only, `both` in q1 and legal, `deep` in sub. */
  async function tree() {
    const all = await setup()
    const { storage, time } = all
    await storage.folder('acme', { id: 'q1', name: 'Quarter 1' })
    await storage.folder('acme', { id: 'sub', name: 'Sub', parent: 'q1' })
    await storage.folder('acme', { id: 'legal', name: 'Legal' })
    await storage.save('acme', board('old'), { id: 'plan', folders: ['q1'] })
    time.now = 2_000
    await storage.save('acme', board('new'), { id: 'plan' })
    await storage.save('acme', board(), { id: 'both', folders: ['q1', 'legal'] })
    await storage.save('acme', board(), { id: 'deep', folders: ['sub'] })
    return { ...all, before: await all.versions() }
  }

  it('when its folder goes into the trash, and it comes back with the folder', async () => {
    // #region delete-folder
    const { storage, versions, before } = await tree()
    await storage.remove('acme', 'q1')
    const loose = await storage.unfiled('acme')
    await storage.restore('acme', 'q1')
    // #endregion
    expect(ids(loose)).toEqual(['plan'])
    expect(ids(await storage.list('acme', 'q1'))).toEqual(['sub', 'both', 'plan'])
    expect(await storage.unfiled('acme')).toEqual([])
    expect(await versions()).toEqual(before)
  })

  it('when its folder is purged, with each version', async () => {
    const { storage, versions, before } = await tree()
    await storage.remove('acme', 'q1')
    await storage.purge('acme', 'q1')
    expect(await versions()).toEqual(before)
    expect(ids(await storage.unfiled('acme'))).toEqual(['plan'])
    expect(ids(await storage.list('acme'))).toEqual(['legal', 'sub'])
    expect(ids(await storage.list('acme', 'legal'))).toEqual(['both'])
    expect(ids(await storage.list('acme', 'sub'))).toEqual(['deep'])
    for (const [at, card] of [
      [1_000, 'old'],
      [2_000, 'new'],
    ] as const) {
      const copy = memoryHandle()
      await storage.load('acme', 'plan', copy, at)
      expect(openDoc(copy, 'board').get(card)).toBeDefined()
    }
  })

  it('when it is in the trash and its folder is purged', async () => {
    const { storage, versions, before } = await tree()
    await storage.remove('acme', 'plan')
    await storage.purge('acme', 'q1')
    await storage.restore('acme', 'plan')
    expect(ids(await storage.unfiled('acme'))).toEqual(['plan'])
    expect(await versions()).toEqual(before)
  })

  it('when a purge of a folder fails, and when it runs again', async () => {
    const { target, storage, versions } = await setup()
    await storage.folder('acme', { id: 'q1', name: 'Quarter 1' })
    for (const id of ['a', 'b', 'c']) await storage.save('acme', board(), { id, folders: ['q1'] })
    const before = await versions()
    const put = target.put.bind(target)
    let puts = 0
    target.put = async (key, bytes) => {
      puts += 1
      if (puts === 2) throw new Error('The target stopped.')
      await put(key, bytes)
    }
    // The tables do not write to the target, so only the files stop.
    await storage.purge('acme', 'q1').catch(() => undefined)
    target.put = put
    expect(ids(await storage.unfiled('acme'))).toEqual(['a', 'b', 'c'])
    await storage.purge('acme', 'q1')
    await storage.folder('acme', { id: 'q1', name: 'A new folder' })
    expect(ids(await storage.unfiled('acme'))).toEqual(['a', 'b', 'c'])
    expect(await versions()).toEqual(before)
  })

  it('in each folder and with its versions, when a person purges a different document', async () => {
    const { storage, versions, before } = await tree()
    await storage.purge('acme', 'plan')
    expect(await versions()).toEqual(before.filter(key => !key.startsWith('acme/e/plan/')))
    expect(ids(await storage.list('acme', 'q1'))).toEqual(['sub', 'both'])
  })

  it('when a folder of a save goes away between the check and the write', async () => {
    const { catalog, storage, versions } = await setup()
    const save = catalog.save.bind(catalog)
    catalog.save = async (owner, document) => {
      await catalog.purge(owner, 'q1')
      return save(owner, document)
    }
    await storage.folder('acme', { id: 'q1', name: 'Quarter 1' })
    const entry = await storage.save('acme', board(), { id: 'plan', folders: ['q1'] })
    expect(entry.folders).toEqual([])
    expect(ids(await storage.unfiled('acme'))).toEqual(['plan'])
    expect(await versions()).toHaveLength(1)
  })

  it('and an add says that the folder is absent, when it goes away at the same time', async () => {
    const { catalog, storage } = await setup()
    await storage.folder('acme', { id: 'q1', name: 'Quarter 1' })
    await storage.save('acme', board(), { id: 'plan' })
    const add = catalog.addToFolder.bind(catalog)
    catalog.addToFolder = async (owner, id, folder) => {
      await catalog.purge(owner, folder)
      return add(owner, id, folder)
    }
    await expect(storage.addToFolder('acme', 'plan', 'q1')).rejects.toMatchObject({
      code: 'not-found',
    })
    expect(ids(await storage.unfiled('acme'))).toEqual(['plan'])
  })

  it('with its own versions, when a person saves a different kind with its id at the same time', async () => {
    const { catalog, storage, time, versions } = await setup()
    await storage.save('acme', board(), { id: 'plan' })
    const poll = memoryHandle()
    createDoc(poll, 'poll')
    // The save of the poll reads the catalog before the board is there.
    const read = catalog.entry.bind(catalog)
    let early = true
    catalog.entry = async (owner, id) => {
      const entry = early ? undefined : await read(owner, id)
      early = false
      return entry
    }
    time.now = 2_000
    await expect(storage.save('acme', poll, { id: 'plan' })).rejects.toMatchObject({
      code: 'wrong-type',
    })
    expect(await versions()).toHaveLength(1)
    const copy = memoryHandle()
    await storage.load('acme', 'plan', copy)
    expect(openDoc(copy, 'board').get('c1')).toBeDefined()
  })

  it('with the version of its save, when the catalog refuses a newer version at the same time', async () => {
    const { target, catalog, storage, versions } = await setup({ keep: 1 })
    const refused = 'acme/e/plan/v/000000000009000-poll.bin'
    const save = catalog.save.bind(catalog)
    // A save of a poll with this id writes its version before the entry of the board is there.
    catalog.save = async (owner, document) => {
      await target.put(refused, new Uint8Array([1]))
      return save(owner, document)
    }
    await storage.save('acme', board(), { id: 'plan' })
    // The catalog refuses the poll, so its save deletes that version.
    await target.delete(refused)
    expect(await versions()).toHaveLength(1)
    const copy = memoryHandle()
    await storage.load('acme', 'plan', copy)
    expect(openDoc(copy, 'board').get('c1')).toBeDefined()
  })

  // A client writes `inlay:meta`, and an update of Yjs can have each of these numbers.
  it.each([NaN, Infinity])('when a client writes %s as the version of its kind', async version => {
    const { storage, versions } = await setup()
    await storage.save('acme', board(), { id: 'plan', name: 'The plan' })
    const handle = board()
    handle.map(META).set('version', version)
    const entry = await storage.save('acme', handle, { id: 'plan' })
    expect(entry).not.toHaveProperty('kindVersion')
    expect(entry.name).toBe('The plan')
    expect(await storage.unfiled('acme')).toEqual([entry])
    expect(await versions()).toHaveLength(2)
  })

  it('with its version, when the write of the entry fails, and the next save completes it', async () => {
    const { catalog, storage, time, versions } = await setup()
    const save = catalog.save.bind(catalog)
    catalog.save = async () => {
      throw new Error('The connection is closed.')
    }
    await expect(storage.save('acme', board('first'), { id: 'plan' })).rejects.toThrow('closed')
    expect(await versions()).toHaveLength(1)
    catalog.save = save
    time.now = 2_000
    await storage.save('acme', board('second'), { id: 'plan' })
    expect(await storage.versions('acme', 'plan')).toHaveLength(2)
    expect(ids(await storage.unfiled('acme'))).toEqual(['plan'])
  })

  it('when a meeting is archived into a folder that is in the trash', async () => {
    const { storage } = await setup()
    const meeting = memoryHandle()
    const model = createDoc(meeting, 'meeting')
    model.openDocument({ id: 'r1', doc: 'd-one', kind: 'board', title: 'One' })
    const options = { id: 'weekly', open: () => board() }
    await archiveMeeting(storage, 'acme', meeting, options)
    await storage.remove('acme', 'weekly-archive')
    model.openDocument({ id: 'r2', doc: 'd-two', kind: 'board', title: 'Two' })
    const archive = await archiveMeeting(storage, 'acme', meeting, options)
    expect(archive.skipped).toEqual([])
    expect(ids(await storage.unfiled('acme'))).toEqual(['d-one', 'd-two', 'weekly'])
    await storage.restore('acme', 'weekly-archive')
    expect(ids(await storage.list('acme', 'weekly-archive'))).toEqual(['d-one', 'd-two', 'weekly'])
  })

  // Each step is a random operation. After each step, a person can still get to each live entry
  // from the root or from "Not in a folder", and each version is there. A seed sends thousands of
  // statements, so it has more time.
  it.each([1, 2, 3, 4, 5, 6])('in a random order (seed %i)', { timeout: 60_000 }, async seed => {
    const roll = dice(seed)
    const pick = <T>(values: readonly T[]): T => values[roll(values.length)]!
    const { storage, catalog, time, versions } = await setup()
    const FOLDERS = ['f1', 'f2', 'f3', 'f4']
    const DOCUMENTS = ['d1', 'd2', 'd3', 'd4', 'd5']
    /** The number of versions of each document that no person purged. */
    const saves = new Map<string, number>()

    for (let step = 0; step < 120; step += 1) {
      time.now += 1
      const folder = pick(FOLDERS)
      const document = pick(DOCUMENTS)
      const operations: (() => Promise<unknown>)[] = [
        () => storage.folder('acme', { id: folder, name: folder }),
        () => storage.folder('acme', { id: folder, name: folder, parent: pick(FOLDERS) }),
        async () => {
          await storage.save('acme', board(), { id: document, folders: roll(2) ? [folder] : [] })
          saves.set(document, (saves.get(document) ?? 0) + 1)
        },
        () => storage.addToFolder('acme', document, folder),
        () => storage.removeFromFolder('acme', document, folder),
        () => storage.move('acme', folder, pick([null, ...FOLDERS])),
        // Two people move two folders at the same time: no check of a loop.
        () => catalog.move('acme', folder, pick(FOLDERS)),
        () => storage.remove('acme', folder),
        () => storage.restore('acme', folder),
        () => storage.purge('acme', folder),
        () => storage.remove('acme', document),
        () => storage.restore('acme', document),
        async () => {
          if (roll(3)) return
          await storage.purge('acme', document)
          saves.delete(document)
        },
      ]
      // The storage refuses some operations, for example a change of an entry that is absent.
      await pick(operations)().catch((error: unknown) => {
        if (!(error instanceof StorageError)) throw error
      })

      const seen = new Set(ids(await storage.unfiled('acme')))
      const open: (string | null)[] = [null]
      for (const id of open) {
        for (const entry of await storage.list('acme', id)) {
          // A folder shows in one place. A document can show in many.
          if (entry.type === 'folder') {
            expect(seen).not.toContain(entry.id)
            open.push(entry.id)
          }
          seen.add(entry.id)
        }
      }
      for (const { id } of await storage.trash('acme')) {
        expect(seen).not.toContain(id)
        seen.add(id)
      }
      const known = await Promise.all(
        [...FOLDERS, ...DOCUMENTS].map(id => storage.entry('acme', id)),
      )
      const entries = known.filter(entry => entry !== undefined)
      expect([...seen].sort()).toEqual(ids(entries).sort())
      expect(ids(entries).filter(id => id.startsWith('d'))).toEqual([...saves.keys()].sort())
      const kept = [...saves.values()].reduce((sum, count) => sum + Math.min(count, 20), 0)
      expect(await versions()).toHaveLength(kept)
    }
  })
})
