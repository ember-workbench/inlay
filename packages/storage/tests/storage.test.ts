// The catalog on the memory target: the owner, the folders, the versions and the trash.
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
      parent: null,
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

  it('keeps the name and the folder of an entry when a later save gives none', async () => {
    const { storage } = setup()
    await storage.folder('acme', { id: 'f1', name: 'Folder' })
    await storage.save('acme', board(), { id: 'plan', name: 'The plan', parent: 'f1' })
    const again = await storage.save('acme', board(), { id: 'plan' })
    expect(again).toMatchObject({ name: 'The plan', parent: 'f1' })
  })

  it('refuses a document with no kind', async () => {
    const { storage } = setup()
    expect(await code(storage.save('acme', memoryHandle(), { id: 'plan' }))).toBe('no-kind')
  })

  it.each(['', 'Acme', 'a/b', '..', 'a.b', 'a'.repeat(65)])(
    'refuses the owner or the id %j',
    async bad => {
      const { storage, target } = setup()
      expect(await code(storage.save(bad, board(), { id: 'plan' }))).toBe('bad-id')
      expect(await code(storage.save('acme', board(), { id: bad }))).toBe('bad-id')
      expect(await code(storage.list(bad))).toBe('bad-id')
      expect(await code(storage.load('acme', bad, memoryHandle()))).toBe('bad-id')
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
      expect((await storage.list('acme')).map(entry => entry.name)).toEqual(['The plan'])
    },
  )

  it('keeps the entries of each owner apart', async () => {
    const { storage } = setup()
    await storage.save('acme', board(), { id: 'plan' })
    await storage.save('acme-2', board('other'), { id: 'plan' })
    expect((await storage.list('acme')).map(entry => entry.id)).toEqual(['plan'])
    expect(await storage.list('zeta')).toEqual([])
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
  it('lists the entries of one folder by name, and moves and renames an entry', async () => {
    // #region folders
    const { storage } = setup()
    await storage.folder('acme', { id: 'q1', name: 'Quarter 1' })
    await storage.save('acme', board(), { id: 'plan', name: 'The plan', parent: 'q1' })
    await storage.save('acme', board(), { id: 'ideas', name: 'Ideas' })
    await storage.move('acme', 'ideas', 'q1')
    await storage.rename('acme', 'ideas', 'All ideas')
    const names = (await storage.list('acme', 'q1')).map(entry => entry.name)
    // #endregion
    expect(names).toEqual(['All ideas', 'The plan'])
    expect((await storage.list('acme')).map(entry => entry.id)).toEqual(['q1'])
    await storage.move('acme', 'ideas', null)
    expect((await storage.list('acme')).map(entry => entry.id)).toEqual(['ideas', 'q1'])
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
    expect(await code(storage.move('acme', 'plan', 'missing'))).toBe('not-found')
    expect(await code(storage.move('acme', 'plan', 'theirs'))).toBe('not-found')
    expect(await code(storage.save('acme', board(), { id: 'p2', parent: 'plan' }))).toBe(
      'wrong-type',
    )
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

  it('shows an entry under the root when its folder is absent (ADR 0001)', async () => {
    const { storage, target } = setup()
    await storage.folder('acme', { id: 'q1', name: 'Quarter 1' })
    await storage.save('acme', board(), { id: 'plan', parent: 'q1' })
    await target.delete('acme/e/q1/meta.json')
    expect((await storage.list('acme')).map(entry => entry.id)).toEqual(['plan'])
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
    expect((await storage.list('acme')).map(entry => entry.id)).toEqual(['plan'])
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
    const hidden = await storage.list('acme')
    const trash = await storage.trash('acme')
    await storage.restore('acme', 'plan')
    // #endregion
    expect(hidden).toEqual([])
    expect(trash).toMatchObject([{ id: 'plan', deletedAt: 5_000 }])
    expect((await storage.list('acme')).map(entry => entry.id)).toEqual(['plan'])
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

  it('purges an entry and each entry below it, and no other entry', async () => {
    const { storage, target } = setup()
    await storage.folder('acme', { id: 'q1', name: 'Quarter 1' })
    await storage.folder('acme', { id: 'sub', name: 'Sub', parent: 'q1' })
    await storage.save('acme', board(), { id: 'plan', parent: 'sub' })
    await storage.save('acme', board(), { id: 'keep' })
    await storage.save('acme', board(), { id: 'q10' })
    await storage.purge('acme', 'q1')
    expect((await target.list('acme/')).map(key => key.split('/')[2])).toEqual([
      'keep',
      'keep',
      'q10',
      'q10',
    ])
    await storage.purge('acme', 'missing')
  })

  it('purges the deepest entry first, and the entry of each one after its versions', async () => {
    const { storage, target } = setup()
    await storage.folder('acme', { id: 'q1', name: 'Quarter 1' })
    await storage.save('acme', board(), { id: 'plan', parent: 'q1' })
    const deleted: string[] = []
    const remove = target.delete.bind(target)
    target.delete = async key => {
      deleted.push(key.split('/').slice(2).join('/'))
      await remove(key)
    }
    await storage.purge('acme', 'q1')
    // When a delete fails, each entry that stays still has its folder and its versions.
    expect(deleted.map(key => key.replace(/v\/.*/, 'v'))).toEqual([
      'plan/v',
      'plan/meta.json',
      'q1/meta.json',
    ])
  })

  it('keeps the entries of a folder in the trash with the folder', async () => {
    const { storage } = setup()
    await storage.folder('acme', { id: 'q1', name: 'Quarter 1' })
    await storage.remove('acme', 'q1')
    await storage.save('acme', board(), { id: 'plan', parent: 'q1' })
    expect(await storage.list('acme')).toEqual([])
    expect((await storage.list('acme', 'q1')).map(entry => entry.id)).toEqual(['plan'])
    await storage.restore('acme', 'q1')
    expect((await storage.list('acme')).map(entry => entry.id)).toEqual(['q1'])
  })

  it('refuses each change of an entry that is absent', async () => {
    const { storage } = setup()
    for (const run of [
      storage.rename('acme', 'x', 'X'),
      storage.move('acme', 'x', null),
      storage.remove('acme', 'x'),
      storage.restore('acme', 'x'),
      storage.versions('acme', 'x'),
    ])
      expect(await code(run)).toBe('not-found')
  })
})
