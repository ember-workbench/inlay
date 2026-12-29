// The storage on each engine (ADR 0008, ADR 0021): a saved document loads into a new handle of the
// same engine, for each kind that the engine has, and an archive gives a meeting back.
import { afterEach, describe, expect, it } from 'vitest'
import { CapabilityError, createDoc, KINDS, openDoc } from '@inlay-ts/core'
import { archiveMeeting, createStorage, MemoryTarget } from '@inlay-ts/storage'
import type { DocEngine, DocHandle } from '@dovetail-ts/crdt'

/** Runs the storage tests on the documents of `engine`. */
export function storageSuite(engine: () => DocEngine): void {
  const open: DocHandle[] = []
  const make = () => {
    const handle = engine().create()
    open.push(handle)
    return handle
  }

  afterEach(() => {
    for (const handle of open.splice(0)) handle.destroy()
  })

  describe('storage', () => {
    it.each(KINDS)('saves a %s and loads it into a new handle', async kind => {
      const handle = make()
      try {
        createDoc(handle, kind)
      } catch (error) {
        // The engine does not have the capability of the kind, so it has no such document.
        if (error instanceof CapabilityError) return
        throw error
      }
      handle.map('records:test').set('r1', { id: 'r1', rank: 'V', title: 'One' })
      const storage = createStorage(new MemoryTarget())
      const entry = await storage.save('acme', handle, { id: 'doc' })
      expect(entry).toMatchObject({ type: kind, engine: engine().name, kindVersion: 1 })

      const copy = make()
      await storage.load('acme', 'doc', copy)
      openDoc(copy, kind)
      expect(copy.map('records:test').entries()).toEqual(handle.map('records:test').entries())
    })

    it('keeps the plain text of a code document', async () => {
      if (!engine().capabilities.code) return
      const handle = make()
      createDoc(handle, 'code')
      handle.text('code').insert(0, 'const answer = 42')
      const storage = createStorage(new MemoryTarget())
      await storage.save('acme', handle, { id: 'doc' })
      const copy = make()
      await storage.load('acme', 'doc', copy)
      expect(copy.text('code').toString()).toBe('const answer = 42')
    })

    it('loads an older version without the later changes', async () => {
      let now = 1_000
      const storage = createStorage(new MemoryTarget(), { clock: () => now })
      const handle = make()
      createDoc(handle, 'outline').put({ id: 'first', title: 'First' })
      await storage.save('acme', handle, { id: 'doc' })
      now = 2_000
      openDoc(handle, 'outline').put({ id: 'second', title: 'Second' })
      await storage.save('acme', handle, { id: 'doc' })

      const old = make()
      await storage.load('acme', 'doc', old, 1_000)
      expect(
        openDoc(old, 'outline')
          .children(null)
          .map(record => record.id),
      ).toEqual(['first'])
    })

    it('keeps a document and its versions when its folders go (ADR 0021)', async () => {
      let now = 1_000
      const storage = createStorage(new MemoryTarget(), { clock: () => now })
      await storage.folder('acme', { id: 'q1', name: 'Quarter 1' })
      await storage.folder('acme', { id: 'legal', name: 'Legal' })
      const handle = make()
      createDoc(handle, 'outline').put({ id: 'first', title: 'First' })
      await storage.save('acme', handle, { id: 'doc', folders: ['q1'] })
      await storage.addToFolder('acme', 'doc', 'legal')
      now = 2_000
      openDoc(handle, 'outline').put({ id: 'second', title: 'Second' })
      const saved = await storage.save('acme', handle, { id: 'doc' })
      expect(saved.folders).toEqual(['legal', 'q1'])

      await storage.purge('acme', 'q1')
      expect((await storage.list('acme', 'legal')).map(({ id }) => id)).toEqual(['doc'])
      await storage.purge('acme', 'legal')
      expect((await storage.unfiled('acme')).map(({ id }) => id)).toEqual(['doc'])
      for (const { at, titles } of [
        { at: 1_000, titles: ['First'] },
        { at: 2_000, titles: ['First', 'Second'] },
      ]) {
        const copy = make()
        await storage.load('acme', 'doc', copy, at)
        const items = openDoc(copy, 'outline').children(null)
        expect(items.map(({ title }) => title)).toEqual(titles)
      }
    })

    it('archives a meeting and its board, and gives them back', async () => {
      const meeting = make()
      const model = createDoc(meeting, 'meeting')
      model.setup({ title: 'Weekly', tenant: 'acme', host: 'ana' })
      model.say({ id: 'm1', user: 'ana', name: 'Ana', text: 'Hello', at: 1 })
      model.openDocument({ id: 'r1', doc: 'd-board', kind: 'board', title: 'Tasks' })
      const board = make()
      createDoc(board, 'board').set('c1', { id: 'c1', rank: 'V' })

      const storage = createStorage(new MemoryTarget())
      const archive = await archiveMeeting(storage, 'acme', meeting, {
        id: 'weekly',
        open: doc => (doc === 'd-board' ? board : undefined),
      })
      expect(archive.skipped).toEqual([])

      const meetingCopy = make()
      await storage.load('acme', 'weekly', meetingCopy)
      const recovered = openDoc(meetingCopy, 'meeting')
      expect(recovered.messages().map(message => message.text)).toEqual(['Hello'])
      const boardCopy = make()
      await storage.load('acme', recovered.documents()[0]!.doc, boardCopy)
      expect(openDoc(boardCopy, 'board').get('c1')).toEqual({ id: 'c1', rank: 'V' })
    })
  })
}
