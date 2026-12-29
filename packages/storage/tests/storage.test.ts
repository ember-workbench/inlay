// The storage on the memory target: the owner, the folders, the versions and the trash.
import { describe, expect, it } from 'vitest'
import { createDoc, openDoc } from '@inlay-ts/core'
import { createStorage, MemoryTarget, StorageError } from '../src/index.ts'
import type { StorageErrorCode } from '../src/index.ts'
import { manualClock, memoryHandle } from './fixtures.ts'

function setup(options: { keep?: number } = {}) {
  const target = new MemoryTarget()
  const time = manualClock()
  const storage = createStorage(target, { clock: time.clock, ...options })
  return { target, time, storage }
}

/** A board with one card. */
function board(card = 'c1') {
  const handle = memoryHandle()
  createDoc(handle, 'board').set(card, { id: card, rank: 'V' })
  return handle
}

const code = async (run: Promise<unknown>): Promise<StorageErrorCode | 'none'> =>
  run.then(
    () => 'none' as const,
    (error: unknown) => {
      if (error instanceof StorageError) return error.code
      throw error
    },
  )

describe('save and load', () => {
  it('keeps a document, and loads it into a new handle', async () => {
    // #region save
    const { storage } = setup()
    const entry = await storage.save('acme', board(), { id: 'plan', name: 'The plan' })
    // #endregion
    expect(entry).toEqual({
      id: 'plan',
      name: 'The plan',
      folders: [],
      type: 'board',
      engine: 'memory',
      kindVersion: 1,
      savedAt: 1_000,
    })
    // #region load
    const copy = memoryHandle()
    await storage.load('acme', 'plan', copy)
    const cards = openDoc(copy, 'board')
    // #endregion
    expect(cards.get('c1')).toEqual({ id: 'c1', rank: 'V' })
    expect(await storage.entry('acme', 'plan')).toEqual(entry)
  })

  it('names a new entry with its id when the save has no name', async () => {
    const { storage } = setup()
    expect((await storage.save('acme', board(), { id: 'plan' })).name).toBe('plan')
  })

  it('keeps the name and the folders of an entry when a later save gives none', async () => {
    const { storage } = setup()
    await storage.folder('acme', { id: 'f1', name: 'Folder' })
    await storage.save('acme', board(), { id: 'plan', name: 'The plan', folders: ['f1'] })
    const again = await storage.save('acme', board(), { id: 'plan' })
    expect(again).toMatchObject({ name: 'The plan', folders: ['f1'] })
  })

  it('refuses a document with no kind', async () => {
    const { storage } = setup()
    expect(await code(storage.save('acme', memoryHandle(), { id: 'plan' }))).toBe('no-kind')
  })

  it.each(['', 'Acme', 'a/b', '..', 'a.b', 'a'.repeat(65)])(
    'refuses the owner or the id %j in each operation',
    async bad => {
      const { storage, target } = setup()
      const operations: ((owner: string, id: string) => Promise<unknown>)[] = [
        (owner, id) => storage.save(owner, board(), { id }),
        (owner, id) => storage.load(owner, id, memoryHandle()),
        (owner, id) => storage.entry(owner, id),
        (owner, id) => storage.list(owner, id),
        (owner, id) => storage.foldersOf(owner, id),
        (owner, id) => storage.versions(owner, id),
        (owner, id) => storage.folder(owner, { id, name: 'Folder' }),
        (owner, id) => storage.addToFolder(owner, id, 'q1'),
        (owner, id) => storage.removeFromFolder(owner, id, 'q1'),
        (owner, id) => storage.move(owner, id, null),
        (owner, id) => storage.rename(owner, id, 'New'),
        (owner, id) => storage.remove(owner, id),
        (owner, id) => storage.restore(owner, id),
        (owner, id) => storage.purge(owner, id),
      ]
      for (const run of operations) {
        expect(await code(run(bad, 'plan'))).toBe('bad-id')
        expect(await code(run('acme', bad))).toBe('bad-id')
      }
      expect(await code(storage.list(bad))).toBe('bad-id')
      expect(await code(storage.unfiled(bad))).toBe('bad-id')
      expect(await code(storage.trash(bad))).toBe('bad-id')
      expect(await target.list('')).toEqual([])
    },
  )

  it.each([[''], ['   '], ['n'.repeat(201)], [7 as unknown as string]])(
    'refuses the name %j, and writes no entry',
    async bad => {
      const { storage } = setup()
      await storage.save('acme', board(), { id: 'plan', name: 'The plan' })
      expect(await code(storage.save('acme', board(), { id: 'new', name: bad }))).toBe('bad-name')
      expect(await code(storage.folder('acme', { id: 'f1', name: bad }))).toBe('bad-name')
      expect(await code(storage.rename('acme', 'plan', bad))).toBe('bad-name')
      expect((await storage.unfiled('acme')).map(entry => entry.name)).toEqual(['The plan'])
      expect(await storage.list('acme')).toEqual([])
    },
  )

  it('keeps the entries of each owner apart', async () => {
    const { storage } = setup()
    await storage.save('acme', board(), { id: 'plan' })
    await storage.save('acme-2', board('other'), { id: 'plan' })
    expect((await storage.unfiled('acme')).map(entry => entry.id)).toEqual(['plan'])
    expect(await storage.unfiled('zeta')).toEqual([])
    expect(await code(storage.load('zeta', 'plan', memoryHandle()))).toBe('not-found')
    const copy = memoryHandle()
    await storage.load('acme', 'plan', copy)
    expect(openDoc(copy, 'board').get('other')).toBeUndefined()
  })

  it('refuses a save of a different kind or a different engine on one entry', async () => {
    const { storage } = setup()
    await storage.save('acme', board(), { id: 'plan' })
    const poll = memoryHandle()
    createDoc(poll, 'poll')
    expect(await code(storage.save('acme', poll, { id: 'plan' }))).toBe('wrong-type')
    const other = memoryHandle('loro')
    createDoc(other, 'board')
    expect(await code(storage.save('acme', other, { id: 'plan' }))).toBe('wrong-engine')
  })

  it('refuses a load into a handle of a different engine, and writes nothing to it', async () => {
    const { storage } = setup()
    await storage.save('acme', board(), { id: 'plan' })
    const other = memoryHandle('loro')
    expect(await code(storage.load('acme', 'plan', other))).toBe('wrong-engine')
    expect(other.map('records:board').entries()).toEqual([])
  })

  it('refuses a load when the bytes are a document of a different kind', async () => {
    const { storage, target } = setup()
    await storage.save('acme', board(), { id: 'plan' })
    const poll = memoryHandle()
    createDoc(poll, 'poll')
    const [key] = await target.list('acme/e/plan/v/')
    await target.put(key!, poll.encodeUpdate())
    expect(await code(storage.load('acme', 'plan', memoryHandle()))).toBe('wrong-type')
  })

  it('refuses a load of a folder', async () => {
    const { storage } = setup()
    await storage.folder('acme', { id: 'f1', name: 'Folder' })
    expect(await code(storage.load('acme', 'f1', memoryHandle()))).toBe('wrong-type')
  })
})

describe('versions', () => {
  it('keeps each save as a version, and loads the version at a time', async () => {
    const { storage, time } = setup()
    await storage.save('acme', board('first'), { id: 'plan' })
    time.now = 2_000
    const handle = board('first')
    openDoc(handle, 'board').set('second', { id: 'second', rank: 'W' })
    await storage.save('acme', handle, { id: 'plan' })

    expect((await storage.versions('acme', 'plan')).map(version => version.at)).toEqual([
      1_000, 2_000,
    ])
    const newest = memoryHandle()
    await storage.load('acme', 'plan', newest)
    expect(openDoc(newest, 'board').get('second')).toBeDefined()
    // #region version
    const old = memoryHandle()
    await storage.load('acme', 'plan', old, 1_500)
    // #endregion
    expect(openDoc(old, 'board').get('first')).toBeDefined()
    expect(openDoc(old, 'board').get('second')).toBeUndefined()
    expect(await code(storage.load('acme', 'plan', memoryHandle(), 999))).toBe('not-found')
  })

  it('keeps two versions for two saves at the same time', async () => {
    const { storage } = setup()
    await Promise.all([
      storage.save('acme', board('a'), { id: 'plan' }),
      storage.save('acme', board('b'), { id: 'plan' }),
    ])
    expect(await storage.versions('acme', 'plan')).toHaveLength(2)
  })

  it('keeps the last versions only', async () => {
    const { storage, time, target } = setup({ keep: 3 })
    for (let save = 0; save < 5; save += 1) {
      time.now = 1_000 + save
      await storage.save('acme', board(), { id: 'plan' })
    }
    expect((await storage.versions('acme', 'plan')).map(version => version.at)).toEqual([
      1_002, 1_003, 1_004,
    ])
    expect(await target.list('acme/e/plan/v/')).toHaveLength(3)
  })

  it('keeps a save as the newest version when the clock of the saver is behind', async () => {
    const { storage, time } = setup({ keep: 2 })
    time.now = 5_000
    await storage.save('acme', board('a'), { id: 'plan' })
    time.now = 5_001
    await storage.save('acme', board('b'), { id: 'plan' })
    // A different process, with a clock that is behind, saves the newest state.
    time.now = 900
    const entry = await storage.save('acme', board('newest'), { id: 'plan' })

    const copy = memoryHandle()
    await storage.load('acme', 'plan', copy)
    expect(openDoc(copy, 'board').get('newest')).toBeDefined()
    expect((await storage.versions('acme', 'plan')).map(version => version.at)).toEqual([
      5_001, 5_002,
    ])
    expect(entry.savedAt).toBe(5_002)
  })

  it('sorts the versions by time, also when the times have a different length', async () => {
    const { storage, time } = setup()
    for (const now of [10, 999, 1_000]) {
      time.now = now
      await storage.save('acme', board(), { id: 'plan' })
    }
    expect((await storage.versions('acme', 'plan')).map(version => version.at)).toEqual([
      10, 999, 1_000,
    ])
  })
})

describe('folders', () => {
  it('lists the entries of one folder by name, and renames an entry', async () => {
    // #region folders
    const { storage } = setup()
    await storage.folder('acme', { id: 'q1', name: 'Quarter 1' })
    await storage.save('acme', board(), { id: 'plan', name: 'The plan', folders: ['q1'] })
    await storage.save('acme', board(), { id: 'ideas', name: 'Ideas' })
    await storage.addToFolder('acme', 'ideas', 'q1')
    await storage.rename('acme', 'ideas', 'All ideas')
    const names = (await storage.list('acme', 'q1')).map(entry => entry.name)
    // #endregion
    expect(names).toEqual(['All ideas', 'The plan'])
    expect((await storage.list('acme')).map(entry => entry.id)).toEqual(['q1'])
  })

  it('has a document in many folders, and keeps it when it leaves the last one', async () => {
    const { storage } = setup()
    // #region many
    await storage.folder('acme', { id: 'q1', name: 'Quarter 1' })
    await storage.folder('acme', { id: 'legal', name: 'Legal' })
    await storage.save('acme', board(), { id: 'plan', name: 'The plan', folders: ['q1'] })
    await storage.addToFolder('acme', 'plan', 'legal')
    const folders = await storage.foldersOf('acme', 'plan')

    await storage.removeFromFolder('acme', 'plan', 'q1')
    await storage.removeFromFolder('acme', 'plan', 'legal')
    const loose = await storage.unfiled('acme')
    // #endregion
    expect(folders.map(({ name }) => name)).toEqual(['Legal', 'Quarter 1'])
    expect(loose.map(({ id }) => id)).toEqual(['plan'])
    expect(await storage.versions('acme', 'plan')).toHaveLength(1)
  })

  it('refuses a document where a folder must be, and a folder where a document must be', async () => {
    const { storage } = setup()
    await storage.folder('acme', { id: 'q1', name: 'Quarter 1' })
    await storage.save('acme', board(), { id: 'plan' })
    expect(await code(storage.move('acme', 'plan', 'q1'))).toBe('wrong-type')
    expect(await code(storage.addToFolder('acme', 'q1', 'q1'))).toBe('wrong-type')
    expect(await code(storage.removeFromFolder('acme', 'q1', 'q1'))).toBe('wrong-type')
    expect(await code(storage.foldersOf('acme', 'q1'))).toBe('wrong-type')
    expect(await code(storage.addToFolder('acme', 'plan', 'plan'))).toBe('wrong-type')
    expect(await code(storage.addToFolder('acme', 'plan', 'missing'))).toBe('not-found')
    expect(await code(storage.addToFolder('acme', 'missing', 'q1'))).toBe('not-found')
    expect(await code(storage.addToFolder('acme', 'plan', 'Bad Id'))).toBe('bad-id')
    expect(await code(storage.removeFromFolder('acme', 'plan', 'Bad Id'))).toBe('bad-id')
    expect(await code(storage.foldersOf('acme', 'missing'))).toBe('not-found')
  })

  it('gives the folder that exists, and changes nothing in it', async () => {
    const { storage } = setup()
    const first = await storage.folder('acme', { id: 'q1', name: 'Quarter 1' })
    const second = await storage.folder('acme', { id: 'q1', name: 'A new name' })
    expect(second).toEqual(first)
    await storage.save('acme', board(), { id: 'plan' })
    expect(await code(storage.folder('acme', { id: 'plan', name: 'X' }))).toBe('wrong-type')
  })

  it('refuses a parent that is not a folder of the owner', async () => {
    const { storage } = setup()
    await storage.save('acme', board(), { id: 'plan' })
    await storage.folder('other', { id: 'theirs', name: 'Theirs' })
    await storage.folder('acme', { id: 'ours', name: 'Ours' })
    expect(await code(storage.move('acme', 'ours', 'missing'))).toBe('not-found')
    expect(await code(storage.move('acme', 'ours', 'theirs'))).toBe('not-found')
    expect(await code(storage.move('acme', 'ours', 'plan'))).toBe('wrong-type')
    expect(await code(storage.addToFolder('acme', 'plan', 'theirs'))).toBe('not-found')
    expect(await code(storage.save('acme', board(), { id: 'p2', folders: ['plan'] }))).toBe(
      'wrong-type',
    )
    expect(await code(storage.save('acme', board(), { id: 'p2', folders: ['theirs'] }))).toBe(
      'not-found',
    )
    expect(await storage.entry('acme', 'p2')).toBeUndefined()
    expect(await code(storage.folder('acme', { id: 'f', name: 'F', parent: 'missing' }))).toBe(
      'not-found',
    )
  })

  it('refuses to move a folder into itself or into a folder below it', async () => {
    const { storage } = setup()
    await storage.folder('acme', { id: 'a', name: 'A' })
    await storage.folder('acme', { id: 'b', name: 'B', parent: 'a' })
    await storage.folder('acme', { id: 'c', name: 'C', parent: 'b' })
    expect(await code(storage.move('acme', 'a', 'a'))).toBe('loop')
    expect(await code(storage.move('acme', 'a', 'c'))).toBe('loop')
    await storage.move('acme', 'c', 'a')
    expect((await storage.list('acme', 'a')).map(entry => entry.id)).toEqual(['b', 'c'])
  })

  it('looks for a loop in the folders that a person sees, and in the folder of the move', async () => {
    const { storage } = setup()
    await storage.folder('acme', { id: 'a', name: 'A' })
    await storage.folder('acme', { id: 'b', name: 'B', parent: 'a' })
    await storage.folder('acme', { id: 'c', name: 'C', parent: 'b' })
    // The folder b is in the trash, so c shows in the root and is not below a.
    await storage.remove('acme', 'b')
    await storage.move('acme', 'a', 'c')
    expect((await storage.list('acme', 'c')).map(entry => entry.id)).toEqual(['a'])
    // The folder c is in the trash. After a restore, a is in it again.
    await storage.remove('acme', 'c')
    expect(await code(storage.move('acme', 'c', 'a'))).toBe('loop')
  })

  it('shows a document in no folder, and a folder in the root, when their folder is absent', async () => {
    const { storage, target } = setup()
    await storage.folder('acme', { id: 'q1', name: 'Quarter 1' })
    await storage.folder('acme', { id: 'sub', name: 'Sub', parent: 'q1' })
    await storage.save('acme', board(), { id: 'plan', folders: ['q1'] })
    await target.delete('acme/e/q1/meta.json')
    expect((await storage.unfiled('acme')).map(entry => entry.id)).toEqual(['plan'])
    expect((await storage.list('acme')).map(entry => entry.id)).toEqual(['sub'])
    expect(await storage.list('acme', 'q1')).toEqual([])
  })

  it('breaks a parent loop at the smallest id (ADR 0001)', async () => {
    const { storage, target } = setup()
    await storage.folder('acme', { id: 'a', name: 'A' })
    await storage.folder('acme', { id: 'b', name: 'B', parent: 'a' })
    // Two writers moved the two folders at the same time.
    const meta = JSON.stringify({ id: 'a', name: 'A', parent: 'b', type: 'folder' })
    await target.put('acme/e/a/meta.json', new TextEncoder().encode(meta))
    expect((await storage.list('acme')).map(entry => entry.id)).toEqual(['a'])
    expect((await storage.list('acme', 'a')).map(entry => entry.id)).toEqual(['b'])
  })

  it('leaves out a meta.json that is not an entry', async () => {
    const { storage, target } = setup()
    await storage.save('acme', board(), { id: 'plan' })
    await target.put('acme/e/bad/meta.json', new TextEncoder().encode('{"id":"other"}'))
    await target.put('acme/e/worse/meta.json', new TextEncoder().encode('not json'))
    expect((await storage.unfiled('acme')).map(entry => entry.id)).toEqual(['plan'])
    expect(await storage.entry('acme', 'bad')).toBeUndefined()
  })
})

describe('the trash', () => {
  it('hides a removed entry, lists it in the trash, and restores it', async () => {
    // #region trash
    const { storage, time } = setup()
    await storage.save('acme', board(), { id: 'plan' })
    time.now = 5_000
    await storage.remove('acme', 'plan')
    const hidden = await storage.unfiled('acme')
    const trash = await storage.trash('acme')
    await storage.restore('acme', 'plan')
    // #endregion
    expect(hidden).toEqual([])
    expect(trash).toMatchObject([{ id: 'plan', deletedAt: 5_000 }])
    expect((await storage.unfiled('acme')).map(entry => entry.id)).toEqual(['plan'])
    expect(await storage.trash('acme')).toEqual([])
    expect((await storage.entry('acme', 'plan'))!.deletedAt).toBeUndefined()
  })

  it('keeps the versions of a removed entry, and a load still works', async () => {
    const { storage } = setup()
    await storage.save('acme', board(), { id: 'plan' })
    await storage.remove('acme', 'plan')
    const copy = memoryHandle()
    await storage.load('acme', 'plan', copy)
    expect(openDoc(copy, 'board').get('c1')).toBeDefined()
  })

  it('purges a document and its versions, and no other entry', async () => {
    const { storage, target } = setup()
    await storage.save('acme', board(), { id: 'plan' })
    await storage.save('acme', board(), { id: 'plan-2' })
    // A save that stopped before the write of the entry: a version, and no entry.
    await target.put('acme/e/stopped/v/000000000001000-a.bin', new Uint8Array([1]))
    for (const id of ['plan', 'stopped', 'missing']) await storage.purge('acme', id)
    expect(new Set((await target.list('acme/')).map(key => key.split('/')[2]))).toEqual(
      new Set(['plan-2']),
    )
  })

  it('purges the versions of a document before its entry', async () => {
    const { storage, target } = setup()
    await storage.save('acme', board(), { id: 'plan' })
    const deleted: string[] = []
    const remove = target.delete.bind(target)
    target.delete = async key => {
      deleted.push(key.split('/').slice(2).join('/'))
      await remove(key)
    }
    await storage.purge('acme', 'plan')
    // When a delete fails, the entry stays, and the person can purge it again.
    expect(deleted.map(key => key.replace(/v\/.*/, 'v'))).toEqual(['plan/v', 'plan/meta.json'])
  })

  it('refuses each change of an entry that is absent', async () => {
    const { storage } = setup()
    for (const run of [
      storage.rename('acme', 'x', 'X'),
      storage.move('acme', 'x', null),
      storage.addToFolder('acme', 'x', 'x'),
      storage.removeFromFolder('acme', 'x', 'x'),
      storage.remove('acme', 'x'),
      storage.restore('acme', 'x'),
      storage.versions('acme', 'x'),
    ])
      expect(await code(run)).toBe('not-found')
  })
})
