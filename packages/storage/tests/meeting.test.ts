// The archive of a meeting: one folder with the meeting document and its documents.
import { describe, expect, it } from 'vitest'
import { createDoc, openDoc } from '@inlay-ts/core'
import { archiveMeeting, createStorage, MemoryTarget } from '../src/index.ts'
import type { StorableHandle } from '../src/index.ts'
import { manualClock, memoryHandle } from './fixtures.ts'

/** A meeting with a chat message, a board `d-board` and a poll `d-poll`. */
function room() {
  const meeting = memoryHandle()
  const model = createDoc(meeting, 'meeting')
  model.setup({ title: 'Weekly', tenant: 'from-a-client', host: 'ana' })
  model.say({ id: 'm1', user: 'ana', name: 'Ana', text: 'Hello', at: 1 })
  model.openDocument({ id: 'r1', doc: 'd-board', kind: 'board', title: 'Tasks' })
  model.openDocument({ id: 'r2', doc: 'd-poll', kind: 'poll', title: 'Lunch' })

  const board = memoryHandle()
  createDoc(board, 'board').set('c1', { id: 'c1', rank: 'V' })
  const poll = memoryHandle()
  createDoc(poll, 'poll')
  const documents = new Map<string, StorableHandle>([
    ['d-board', board],
    ['d-poll', poll],
  ])
  return { meeting, model, board, documents }
}

function setup() {
  const time = manualClock()
  const storage = createStorage(new MemoryTarget(), { clock: time.clock })
  return { storage, time }
}

describe('archiveMeeting', () => {
  it('saves the meeting and its documents into one folder', async () => {
    const { storage } = setup()
    const { meeting, documents } = room()
    // #region archive
    const archive = await archiveMeeting(storage, 'acme', meeting, {
      id: 'weekly-12',
      open: doc => documents.get(doc),
    })
    const entries = await storage.list('acme', archive.folder.id)
    // #endregion
    expect(archive.folder).toMatchObject({ id: 'weekly-12-archive', name: 'Weekly', parent: null })
    expect(archive.skipped).toEqual([])
    expect(entries.map(({ id, name, type }) => ({ id, name, type }))).toEqual([
      { id: 'd-poll', name: 'Lunch', type: 'poll' },
      { id: 'd-board', name: 'Tasks', type: 'board' },
      { id: 'weekly-12', name: 'Weekly', type: 'meeting' },
    ])
    expect((await storage.list('acme')).map(entry => entry.id)).toEqual(['weekly-12-archive'])
  })

  it('gives the chat and each document back after the meeting', async () => {
    const { storage } = setup()
    const { meeting, documents } = room()
    await archiveMeeting(storage, 'acme', meeting, {
      id: 'weekly-12',
      open: doc => documents.get(doc),
    })

    // #region recover
    const copy = memoryHandle()
    await storage.load('acme', 'weekly-12', copy)
    const recovered = openDoc(copy, 'meeting')
    const board = memoryHandle()
    await storage.load('acme', recovered.documents()[0]!.doc, board)
    // #endregion
    expect(recovered.messages().map(message => message.text)).toEqual(['Hello'])
    expect(openDoc(board, 'board').get('c1')).toEqual({ id: 'c1', rank: 'V' })
  })

  it('writes a new version at a second archive, and makes no second folder', async () => {
    const { storage, time } = setup()
    const { meeting, model, documents } = room()
    const options = { id: 'weekly-12', open: (doc: string) => documents.get(doc) }
    await archiveMeeting(storage, 'acme', meeting, options)
    // A person moves the board out of the folder. A second archive does not move it back.
    await storage.removeFromFolder('acme', 'd-board', 'weekly-12-archive')
    time.now = 2_000
    model.say({ id: 'm2', user: 'ben', name: 'Ben', text: 'Bye', at: 2 })
    await archiveMeeting(storage, 'acme', meeting, options)

    expect((await storage.list('acme')).map(entry => entry.id)).toEqual(['weekly-12-archive'])
    expect((await storage.unfiled('acme')).map(entry => entry.id)).toEqual(['d-board'])
    expect(await storage.versions('acme', 'weekly-12')).toHaveLength(2)
    const copy = memoryHandle()
    await storage.load('acme', 'weekly-12', copy)
    expect(openDoc(copy, 'meeting').messages()).toHaveLength(2)
  })

  it('skips a document that it cannot save, and saves the others', async () => {
    const { storage } = setup()
    const { meeting, model, documents } = room()
    model.openDocument({ id: 'r3', doc: 'gone', kind: 'outline', title: 'Gone' })
    model.openDocument({ id: 'r4', doc: 'Bad Id', kind: 'outline', title: 'Bad' })
    documents.set('Bad Id', memoryHandle())
    model.openDocument({ id: 'r5', doc: 'd-fail', kind: 'outline', title: 'Fail' })
    const asked: string[] = []
    const archive = await archiveMeeting(storage, 'acme', meeting, {
      id: 'weekly-12',
      open: doc => {
        asked.push(doc)
        if (doc === 'd-fail') throw new Error('The room is closed.')
        return documents.get(doc)
      },
    })
    // A client writes the id of a document. An id that is not an id never goes to the host.
    expect(asked).not.toContain('Bad Id')
    expect(archive.saved.map(entry => entry.id)).toEqual(['weekly-12', 'd-board', 'd-poll'])
    expect(archive.skipped.map(({ doc, reason }) => [doc, reason.split('.')[0]])).toEqual([
      ['gone', 'The document is not open'],
      ['Bad Id', '"Bad Id" is not an entry id'],
      ['d-fail', 'The room is closed'],
    ])
  })

  it('saves a document one time when a client lists it many times', async () => {
    const { storage } = setup()
    const { meeting, model, documents } = room()
    await archiveMeeting(storage, 'acme', meeting, {
      id: 'weekly-12',
      open: doc => documents.get(doc),
    })
    // 25 records for one document: more than the 20 versions that a document keeps.
    for (let copy = 0; copy < 25; copy += 1)
      model.openDocument({ id: `x${copy}`, doc: 'd-board', kind: 'board', title: 'Renamed' })
    const archive = await archiveMeeting(storage, 'acme', meeting, {
      id: 'weekly-12',
      open: doc => documents.get(doc),
    })
    expect(archive.saved.map(entry => entry.id)).toEqual(['weekly-12', 'd-board', 'd-poll'])
    expect(await storage.versions('acme', 'd-board')).toHaveLength(2)
  })

  it('keeps the name of an entry that exists', async () => {
    const { storage } = setup()
    const { meeting, model, documents } = room()
    const options = { id: 'weekly-12', open: (doc: string) => documents.get(doc) }
    await archiveMeeting(storage, 'acme', meeting, options)
    await storage.rename('acme', 'd-board', 'My tasks')
    model.closeDocument('r1')
    model.openDocument({ id: 'r9', doc: 'd-board', kind: 'board', title: 'A name of a client' })
    await archiveMeeting(storage, 'acme', meeting, options)
    expect((await storage.entry('acme', 'd-board'))!.name).toBe('My tasks')
  })

  it('does not use the tenant of the document as the owner', async () => {
    const { storage } = setup()
    const { meeting, documents } = room()
    await archiveMeeting(storage, 'acme', meeting, {
      id: 'weekly-12',
      open: doc => documents.get(doc),
    })
    expect(await storage.list('from-a-client')).toEqual([])
  })

  it('names the folder with the id for a meeting with no title, and takes a parent', async () => {
    const { storage } = setup()
    const meeting = memoryHandle()
    createDoc(meeting, 'meeting')
    await storage.folder('acme', { id: 'meetings', name: 'Meetings' })
    const archive = await archiveMeeting(storage, 'acme', meeting, {
      id: 'm1',
      parent: 'meetings',
      open: () => undefined,
    })
    expect(archive.folder).toMatchObject({ name: 'm1', parent: 'meetings' })
  })

  it('refuses a document that is not a meeting', async () => {
    const { storage } = setup()
    const { board } = room()
    await expect(
      archiveMeeting(storage, 'acme', board, { id: 'x', open: () => undefined }),
    ).rejects.toThrow(/meeting/)
  })
})
