// The entry of a `meta.json` that a host or an old version wrote, and the branches of a save.
import { describe, expect, it } from 'vitest'
import { createDoc, META, openDoc } from '@inlay-ts/core'
import { archiveMeeting, createStorage, MemoryTarget } from '../src/index.ts'
import type { StorageError } from '../src/index.ts'
import { manualClock, memoryHandle } from './fixtures.ts'

function setup() {
  const target = new MemoryTarget()
  const time = manualClock()
  return { target, time, storage: createStorage(target, { clock: time.clock }) }
}

/** A board with the cards `ids`. */
function board(...ids: string[]) {
  const handle = memoryHandle()
  const cards = createDoc(handle, 'board')
  for (const id of ids) cards.set(id, { id, rank: 'V' })
  return handle
}

describe('an entry from the bytes of a meta.json', () => {
  const entry = {
    id: 'plan',
    name: 'The plan',
    folders: ['legal', 'q1'],
    type: 'board',
    engine: 'memory',
    kindVersion: 1,
    savedAt: 5,
    deletedAt: 6,
  }
  /** The entry `plan` when the bytes of its `meta.json` are the JSON of `value`. */
  async function read(value: unknown) {
    const { target, storage } = setup()
    await target.put('acme/e/plan/meta.json', new TextEncoder().encode(JSON.stringify(value)))
    return storage.entry('acme', 'plan')
  }

  it('has only the fields of an entry', async () => {
    expect(await read({ ...entry, parent: null, extra: true })).toStrictEqual(entry)
    const folder = { id: 'plan', name: '', parent: null, type: 'folder' }
    expect(await read(folder)).toStrictEqual(folder)
  })

  it('has the parent of an old file as its one folder', async () => {
    const { folders: _folders, ...old } = entry
    expect(await read({ ...old, parent: 'q1' })).toStrictEqual({ ...old, folders: ['q1'] })
    expect(await read({ ...old, parent: null })).toStrictEqual({ ...old, folders: [] })
    // A list that is not a list of texts is not a reason to hide a document.
    expect(await read({ ...entry, folders: [5], parent: 'q1' })).toStrictEqual({
      ...old,
      folders: ['q1'],
    })
  })

  it('has each folder one time, in the order of the ids', async () => {
    expect(await read({ ...entry, folders: ['q1', 'legal', 'q1'] })).toStrictEqual(entry)
  })

  it.each([
    ['null', null],
    ['a number', 5],
    ['a text', 'plan'],
    ['a list', []],
    ['the id of a different entry', { ...entry, id: 'other' }],
    ['a name that is not text', { ...entry, name: 5 }],
    ['no folders and no parent', { ...entry, folders: undefined }],
    ['no folders and a parent that is a number', { ...entry, folders: undefined, parent: 5 }],
    ['a folder with no parent', { id: 'plan', name: 'Plan', type: 'folder' }],
    [
      'a folder with a name that is not text',
      { id: 'plan', name: 5, type: 'folder', parent: null },
    ],
    ['a type that is not a kind', { ...entry, type: 'toString' }],
    ['no type', { ...entry, type: undefined }],
    ['an engine that is not text', { ...entry, engine: null }],
    ['a kind version that is not a number', { ...entry, kindVersion: '1' }],
    ['a save time that is not a number', { ...entry, savedAt: null }],
    ['a delete time that is not a number', { ...entry, deletedAt: true }],
  ])('is undefined for %s', async (_, value) => expect(await read(value)).toBeUndefined())

  it('is undefined when there are no bytes', async () => {
    const { storage } = setup()
    expect(await storage.entry('acme', 'plan')).toBeUndefined()
  })
})

describe('a save', () => {
  it('leaves out the version of a document that has no number as its version', async () => {
    const { storage } = setup()
    const handle = board()
    handle.map(META).set('version', '2')
    const entry = await storage.save('acme', handle, { id: 'plan' })
    expect(Object.keys(entry)).not.toContain('kindVersion')
    expect(Object.keys(entry)).not.toContain('deletedAt')
  })

  it('keeps an entry of the trash in the trash', async () => {
    const { storage, time } = setup()
    await storage.save('acme', board(), { id: 'plan' })
    time.now = 2_000
    await storage.remove('acme', 'plan')
    const again = await storage.save('acme', board(), { id: 'plan' })
    expect(again.deletedAt).toBe(2_000)
  })

  it('takes an entry with no engine, and keeps its folder', async () => {
    const { target, storage } = setup()
    const meta = JSON.stringify({ id: 'plan', name: 'The plan', parent: 'q1', type: 'board' })
    await target.put('acme/e/plan/meta.json', new TextEncoder().encode(meta))
    const entry = await storage.save('acme', board(), { id: 'plan' })
    expect(entry).toMatchObject({ engine: 'memory', folders: ['q1'], name: 'The plan' })
  })

  it('says which rule refused it', async () => {
    const { storage } = setup()
    await storage.save('acme', board(), { id: 'plan' })
    const poll = memoryHandle()
    createDoc(poll, 'poll')
    const loro = memoryHandle('loro')
    createDoc(loro, 'board')
    const message = (run: Promise<unknown>) => run.catch((error: StorageError) => error.message)
    expect(await message(storage.save('acme', poll, { id: 'plan' }))).toBe(
      'The entry "plan" is a "board", not a "poll".',
    )
    expect(await message(storage.save('acme', loro, { id: 'plan' }))).toBe(
      'The entry "plan" is a "memory" document, not "loro".',
    )
    expect(await message(storage.save('acme', memoryHandle(), { id: 'plan' }))).toBe(
      'The document has no kind. Make it with `createDoc`.',
    )
  })

  it('writes the bytes before the entry, and deletes the old versions last', async () => {
    const { target, time } = setup()
    const calls: string[] = []
    const note = (name: string, key: string) => {
      calls.push(`${name} ${key.split('/').slice(3, 4).join()}`)
    }
    const storage = createStorage(
      {
        put: (key, bytes) => (note('put', key), target.put(key, bytes)),
        get: key => (note('get', key), target.get(key)),
        delete: key => (note('delete', key), target.delete(key)),
        list: prefix => (note('list', prefix), target.list(prefix)),
      },
      { clock: time.clock, keep: 1 },
    )
    await storage.save('acme', board(), { id: 'plan' })
    calls.length = 0
    await storage.save('acme', board(), { id: 'plan' })
    expect(calls).toEqual([
      'get meta.json',
      'list v',
      'put v',
      'get meta.json',
      'put meta.json',
      'list v',
      'delete v',
    ])
  })
})

describe('the order of a list', () => {
  it('is by name, then by id', async () => {
    const { storage } = setup()
    for (const [id, name] of [
      ['c', 'Same'],
      ['a', 'Same'],
      ['d', 'Zoo'],
      ['b', 'Same'],
      ['e', 'Ant'],
    ] as const)
      await storage.save('acme', board(), { id, name })
    expect((await storage.unfiled('acme')).map(({ id }) => id)).toEqual(['e', 'a', 'b', 'c', 'd'])
  })
})

describe('a load at a time', () => {
  it('takes the version at that time', async () => {
    const { storage, time } = setup()
    await storage.save('acme', board('old'), { id: 'plan' })
    time.now = 2_000
    await storage.save('acme', board('new'), { id: 'plan' })
    const copy = memoryHandle()
    await storage.load('acme', 'plan', copy, 1_000)
    expect([...openDoc(copy, 'board').entries()].map(([id]) => id)).toEqual(['old'])
  })
})

describe('the documents of an archive', () => {
  it('has the id as the name for a title of spaces, and a text for an error that is not one', async () => {
    const { storage } = setup()
    const meeting = memoryHandle()
    const model = createDoc(meeting, 'meeting')
    model.openDocument({ id: 'r1', doc: 'd-board', kind: 'board', title: '  ' })
    model.openDocument({ id: 'r2', doc: 'd-fail', kind: 'board', title: 'Fail' })
    const archive = await archiveMeeting(storage, 'acme', meeting, {
      id: 'weekly',
      open: doc => (doc === 'd-board' ? board() : Promise.reject('no room')),
    })
    expect(archive.saved.map(({ name }) => name)).toEqual(['weekly', 'd-board'])
    expect(archive.skipped).toEqual([{ doc: 'd-fail', reason: 'no room' }])
  })
})
