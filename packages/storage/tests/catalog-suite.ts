// The behaviour of each `Catalog`: each adapter of the package runs the same tests. An adapter
// gives an empty catalog for each test. The tests call the port and not `createStorage`, so they
// can make a state that `createStorage` refuses, for example a loop of folders.
import { describe, expect, it } from 'vitest'
import type { Catalog, Entry, SavedDocument } from '../src/index.ts'

const ids = (entries: Entry[]): string[] => entries.map(({ id }) => id).sort()

const board = (id: string, fields: Partial<SavedDocument> = {}): SavedDocument => ({
  id,
  folders: [],
  type: 'board',
  engine: 'yjs',
  kindVersion: 1,
  savedAt: 1_000,
  ...fields,
})

/** Runs the catalog tests on the catalog that `make` gives. */
export function catalogSuite(name: string, make: () => Promise<Catalog> | Catalog): void {
  /** A catalog with the folders `a`, `b` and `c` in the root. */
  const withFolders = async () => {
    const catalog = await make()
    for (const id of ['a', 'b', 'c'])
      await catalog.folder('acme', { id, name: id.toUpperCase(), parent: null })
    return catalog
  }

  describe(`Catalog: ${name}`, () => {
    describe('a document', () => {
      it('has the fields of its save, and no other field', async () => {
        const catalog = await withFolders()
        const saved = await catalog.save(
          'acme',
          board('plan', { name: 'Plan', folders: ['b', 'a'] }),
        )
        expect(saved).toStrictEqual({
          id: 'plan',
          name: 'Plan',
          type: 'board',
          folders: ['a', 'b'],
          engine: 'yjs',
          kindVersion: 1,
          savedAt: 1_000,
        })
        expect(await catalog.entry('acme', 'plan')).toStrictEqual(saved)
        expect(await catalog.list('acme', 'a')).toStrictEqual([saved])
        expect(await catalog.entry('acme', 'none')).toBeUndefined()
      })

      it('has its id as the name, and no version of the kind, when the save gives none', async () => {
        const catalog = await make()
        const saved = await catalog.save('acme', board('plan', { kindVersion: undefined }))
        expect(saved).toStrictEqual({
          id: 'plan',
          name: 'plan',
          type: 'board',
          folders: [],
          engine: 'yjs',
          savedAt: 1_000,
        })
        expect(await catalog.entry('acme', 'plan')).toStrictEqual(saved)
      })

      it('keeps its name, its folders and its place in the trash at a later save', async () => {
        const catalog = await withFolders()
        await catalog.save('acme', board('plan', { name: 'Plan', folders: ['a'] }))
        await catalog.remove('acme', 'plan', 5)
        const again = await catalog.save(
          'acme',
          board('plan', { savedAt: 2_000, kindVersion: 2, folders: ['b'] }),
        )
        expect(again).toMatchObject({
          name: 'Plan',
          folders: ['a', 'b'],
          savedAt: 2_000,
          kindVersion: 2,
          deletedAt: 5,
        })
        expect(await catalog.entry('acme', 'plan')).toStrictEqual(again)
      })

      it('gets a new name from a save that has one', async () => {
        const catalog = await make()
        await catalog.save('acme', board('plan', { name: 'Plan' }))
        await catalog.save('acme', board('plan', { name: 'New' }))
        expect(await catalog.entry('acme', 'plan')).toMatchObject({ name: 'New' })
      })

      it('refuses a save of a different kind or engine, and of a folder, and changes nothing', async () => {
        const catalog = await withFolders()
        const saved = await catalog.save('acme', board('plan', { folders: ['a'] }))
        for (const bad of [
          board('plan', { type: 'poll', folders: ['b'], name: 'Bad' }),
          board('plan', { engine: 'loro', folders: ['b'], name: 'Bad' }),
          board('a', { folders: ['b'], name: 'Bad' }),
        ])
          expect(await catalog.save('acme', bad)).toBeUndefined()
        expect(await catalog.entry('acme', 'plan')).toStrictEqual(saved)
        expect(await catalog.entry('acme', 'a')).toMatchObject({ name: 'A', type: 'folder' })
        expect(await catalog.list('acme', 'b')).toEqual([])
      })

      it('keeps the document of a save when a folder of the save is absent or is a document', async () => {
        const catalog = await withFolders()
        await catalog.save('acme', board('other'))
        await catalog.save('acme', board('plan', { folders: ['a', 'gone', 'other'] }))
        expect(ids(await catalog.list('acme', 'a'))).toEqual(['plan'])
        expect(await catalog.list('acme', 'gone')).toEqual([])
        expect(await catalog.list('acme', 'other')).toEqual([])
      })
    })

    describe('many folders', () => {
      it('shows a document in each of its folders', async () => {
        const catalog = await withFolders()
        await catalog.save('acme', board('plan', { folders: ['a'] }))
        const entry = await catalog.addToFolder('acme', 'plan', 'b')
        expect(entry).toMatchObject({ folders: ['a', 'b'] })
        expect(ids(await catalog.list('acme', 'a'))).toEqual(['plan'])
        expect(ids(await catalog.list('acme', 'b'))).toEqual(['plan'])
        expect(ids(await catalog.foldersOf('acme', 'plan'))).toEqual(['a', 'b'])
        expect(await catalog.unfiled('acme')).toEqual([])
      })

      it('has a document one time in a folder after two adds', async () => {
        const catalog = await withFolders()
        await catalog.save('acme', board('plan'))
        await catalog.addToFolder('acme', 'plan', 'a')
        expect(await catalog.addToFolder('acme', 'plan', 'a')).toMatchObject({ folders: ['a'] })
        expect(ids(await catalog.list('acme', 'a'))).toEqual(['plan'])
      })

      it('keeps a document that leaves its last folder, as a document in no folder', async () => {
        const catalog = await withFolders()
        await catalog.save('acme', board('plan', { folders: ['a', 'b'] }))
        await catalog.save('acme', board('other', { folders: ['a', 'b'] }))
        expect(await catalog.removeFromFolder('acme', 'plan', 'a')).toMatchObject({
          folders: ['b'],
        })
        expect(await catalog.unfiled('acme')).toEqual([])
        const last = await catalog.removeFromFolder('acme', 'plan', 'b')
        expect(last).toMatchObject({ folders: [] })
        expect(await catalog.unfiled('acme')).toStrictEqual([last])
        expect(await catalog.foldersOf('acme', 'plan')).toEqual([])
        // The other documents stay in the folders.
        expect(ids(await catalog.list('acme', 'a'))).toEqual(['other'])
        expect(ids(await catalog.list('acme', 'b'))).toEqual(['other'])
      })

      it('changes nothing for a folder that the document is not in', async () => {
        const catalog = await withFolders()
        const saved = await catalog.save('acme', board('plan', { folders: ['a'] }))
        expect(await catalog.removeFromFolder('acme', 'plan', 'b')).toStrictEqual(saved)
        expect(await catalog.removeFromFolder('acme', 'plan', 'gone')).toStrictEqual(saved)
      })

      it('does not add to a folder that is absent or is a document', async () => {
        const catalog = await withFolders()
        const saved = await catalog.save('acme', board('plan'))
        await catalog.save('acme', board('other'))
        expect(await catalog.addToFolder('acme', 'plan', 'gone')).toStrictEqual(saved)
        expect(await catalog.addToFolder('acme', 'plan', 'other')).toStrictEqual(saved)
      })

      it('gives undefined for a folder or an absent entry in place of a document', async () => {
        const catalog = await withFolders()
        expect(await catalog.addToFolder('acme', 'a', 'b')).toBeUndefined()
        expect(await catalog.addToFolder('acme', 'none', 'b')).toBeUndefined()
        expect(await catalog.list('acme', 'b')).toEqual([])
        expect(await catalog.removeFromFolder('acme', 'a', 'b')).toBeUndefined()
        expect(await catalog.removeFromFolder('acme', 'none', 'b')).toBeUndefined()
        expect(await catalog.foldersOf('acme', 'none')).toEqual([])
      })
    })

    describe('the folders', () => {
      it('makes a folder, and gives the entry that exists with its id', async () => {
        const catalog = await make()
        const made = await catalog.folder('acme', { id: 'q1', name: 'Quarter 1', parent: null })
        expect(made).toStrictEqual({ id: 'q1', name: 'Quarter 1', type: 'folder', parent: null })
        expect(
          await catalog.folder('acme', { id: 'q1', name: 'Again', parent: null }),
        ).toStrictEqual(made)
        const document = await catalog.save('acme', board('plan'))
        expect(
          await catalog.folder('acme', { id: 'plan', name: 'Plan', parent: null }),
        ).toStrictEqual(document)
      })

      it('gives the folders and no document for the root', async () => {
        const catalog = await withFolders()
        await catalog.move('acme', 'c', 'a')
        await catalog.save('acme', board('plan'))
        await catalog.save('acme', board('filed', { folders: ['a'] }))
        expect(ids(await catalog.list('acme', null))).toEqual(['a', 'b'])
        expect(ids(await catalog.list('acme', 'a'))).toEqual(['c', 'filed'])
        expect(ids(await catalog.folders('acme'))).toEqual(['a', 'b', 'c'])
        expect(ids(await catalog.unfiled('acme'))).toEqual(['plan'])
      })

      it('moves a folder, and no document', async () => {
        const catalog = await withFolders()
        const document = await catalog.save('acme', board('plan', { folders: ['a'] }))
        expect(await catalog.move('acme', 'c', 'a')).toMatchObject({ id: 'c', parent: 'a' })
        expect(await catalog.move('acme', 'c', null)).toMatchObject({ id: 'c', parent: null })
        expect(await catalog.move('acme', 'plan', 'b')).toBeUndefined()
        expect(await catalog.move('acme', 'none', 'b')).toBeUndefined()
        expect(await catalog.entry('acme', 'plan')).toStrictEqual(document)
      })

      it('renames each entry, and gives undefined for an entry that is absent', async () => {
        const catalog = await withFolders()
        await catalog.save('acme', board('plan', { folders: ['a'] }))
        expect(await catalog.rename('acme', 'a', 'New A')).toMatchObject({ name: 'New A' })
        expect(await catalog.rename('acme', 'plan', 'New')).toMatchObject({
          name: 'New',
          folders: ['a'],
        })
        expect(await catalog.rename('acme', 'none', 'X')).toBeUndefined()
      })

      it('opens a loop at the folder with the smallest id, and hides no folder', async () => {
        const catalog = await withFolders()
        // Three people moved three folders at the same time: c in b, b in a, a in c.
        await catalog.move('acme', 'c', 'b')
        await catalog.move('acme', 'b', 'a')
        await catalog.move('acme', 'a', 'c')
        await catalog.folder('acme', { id: 'below', name: 'Below', parent: 'c' })
        expect(ids(await catalog.list('acme', null))).toEqual(['a'])
        expect(ids(await catalog.list('acme', 'a'))).toEqual(['b'])
        expect(ids(await catalog.list('acme', 'b'))).toEqual(['c'])
        expect(ids(await catalog.list('acme', 'c'))).toEqual(['below'])
      })

      it('shows a folder under the root when its parent is absent or is a document', async () => {
        const catalog = await make()
        await catalog.save('acme', board('plan'))
        await catalog.folder('acme', { id: 'lost', name: 'Lost', parent: 'gone' })
        await catalog.folder('acme', { id: 'wrong', name: 'Wrong', parent: 'plan' })
        expect(ids(await catalog.list('acme', null))).toEqual(['lost', 'wrong'])
        expect(await catalog.list('acme', 'gone')).toEqual([])
        expect(await catalog.list('acme', 'plan')).toEqual([])
      })

      it('shows a folder that is in itself under the root', async () => {
        const catalog = await withFolders()
        await catalog.move('acme', 'b', 'b')
        expect(ids(await catalog.list('acme', null))).toEqual(['a', 'b', 'c'])
        expect(await catalog.list('acme', 'b')).toEqual([])
      })
    })

    describe('the trash', () => {
      it('hides an entry, keeps the first time, and gives the entry back', async () => {
        const catalog = await withFolders()
        const saved = await catalog.save('acme', board('plan', { folders: ['a'] }))
        expect(await catalog.remove('acme', 'plan', 5)).toStrictEqual({ ...saved, deletedAt: 5 })
        expect(await catalog.remove('acme', 'plan', 9)).toMatchObject({ deletedAt: 5 })
        expect(await catalog.list('acme', 'a')).toEqual([])
        expect(await catalog.unfiled('acme')).toEqual([])
        expect(ids(await catalog.trash('acme'))).toEqual(['plan'])
        expect(await catalog.restore('acme', 'plan')).toStrictEqual(saved)
        expect(ids(await catalog.list('acme', 'a'))).toEqual(['plan'])
        expect(await catalog.trash('acme')).toEqual([])
        expect(await catalog.remove('acme', 'none', 5)).toBeUndefined()
        expect(await catalog.restore('acme', 'none')).toBeUndefined()
      })

      it('shows the documents of a removed folder in no folder, and a restore brings them back', async () => {
        const catalog = await withFolders()
        await catalog.save('acme', board('only', { folders: ['a'] }))
        await catalog.save('acme', board('both', { folders: ['a', 'b'] }))
        await catalog.remove('acme', 'a', 5)
        expect(ids(await catalog.unfiled('acme'))).toEqual(['only'])
        expect(ids(await catalog.list('acme', 'b'))).toEqual(['both'])
        expect(ids(await catalog.foldersOf('acme', 'both'))).toEqual(['b'])
        expect(ids(await catalog.trash('acme'))).toEqual(['a'])
        // The folder in the trash says what a restore brings back.
        expect(ids(await catalog.list('acme', 'a'))).toEqual(['both', 'only'])
        expect(await catalog.entry('acme', 'both')).toMatchObject({ folders: ['a', 'b'] })
        await catalog.restore('acme', 'a')
        expect(await catalog.unfiled('acme')).toEqual([])
        expect(ids(await catalog.list('acme', 'a'))).toEqual(['both', 'only'])
      })

      it('shows a folder in a removed folder under the root until a restore', async () => {
        const catalog = await withFolders()
        await catalog.move('acme', 'c', 'b')
        await catalog.save('acme', board('plan', { folders: ['c'] }))
        await catalog.remove('acme', 'b', 5)
        expect(ids(await catalog.list('acme', null))).toEqual(['a', 'c'])
        expect(await catalog.list('acme', 'b')).toEqual([])
        expect(ids(await catalog.list('acme', 'c'))).toEqual(['plan'])
        await catalog.restore('acme', 'b')
        expect(ids(await catalog.list('acme', null))).toEqual(['a', 'b'])
        expect(ids(await catalog.list('acme', 'b'))).toEqual(['c'])
      })

      it('has no loop through a folder in the trash', async () => {
        const catalog = await withFolders()
        await catalog.move('acme', 'a', 'b')
        await catalog.move('acme', 'b', 'a')
        await catalog.remove('acme', 'a', 5)
        expect(ids(await catalog.list('acme', null))).toEqual(['b', 'c'])
        expect(await catalog.list('acme', 'b')).toEqual([])
        // With three folders (a in b, b in c, c in a), and c in the trash.
        await catalog.restore('acme', 'a')
        await catalog.move('acme', 'b', 'c')
        await catalog.move('acme', 'c', 'a')
        await catalog.remove('acme', 'c', 5)
        expect(ids(await catalog.list('acme', null))).toEqual(['b'])
        expect(ids(await catalog.list('acme', 'b'))).toEqual(['a'])
      })
    })

    describe('a purge', () => {
      it('of a folder deletes no document and no folder in it', async () => {
        const catalog = await withFolders()
        await catalog.move('acme', 'c', 'a')
        await catalog.save('acme', board('only', { folders: ['a'] }))
        await catalog.save('acme', board('both', { folders: ['a', 'b'] }))
        await catalog.save('acme', board('trashed', { folders: ['a'] }))
        await catalog.remove('acme', 'trashed', 5)
        await catalog.purge('acme', 'a')
        expect(await catalog.entry('acme', 'a')).toBeUndefined()
        expect(await catalog.entry('acme', 'c')).toMatchObject({ parent: null })
        expect(ids(await catalog.list('acme', null))).toEqual(['b', 'c'])
        expect(ids(await catalog.unfiled('acme'))).toEqual(['only'])
        expect(await catalog.entry('acme', 'both')).toMatchObject({ folders: ['b'] })
        expect(await catalog.entry('acme', 'trashed')).toMatchObject({ folders: [], deletedAt: 5 })
        expect(await catalog.list('acme', 'a')).toEqual([])
      })

      it('of a folder leaves a new folder with that id empty', async () => {
        const catalog = await withFolders()
        await catalog.move('acme', 'c', 'a')
        await catalog.save('acme', board('plan', { folders: ['a'] }))
        await catalog.purge('acme', 'a')
        await catalog.folder('acme', { id: 'a', name: 'A again', parent: null })
        expect(await catalog.list('acme', 'a')).toEqual([])
        expect(ids(await catalog.unfiled('acme'))).toEqual(['plan'])
      })

      it('of a document deletes only that document, and can run again', async () => {
        const catalog = await withFolders()
        await catalog.save('acme', board('plan', { folders: ['a', 'b'] }))
        await catalog.save('acme', board('plan-2', { folders: ['a'] }))
        await catalog.purge('acme', 'plan')
        await catalog.purge('acme', 'plan')
        expect(await catalog.entry('acme', 'plan')).toBeUndefined()
        expect(ids(await catalog.list('acme', 'a'))).toEqual(['plan-2'])
        expect(ids(await catalog.folders('acme'))).toEqual(['a', 'b', 'c'])
      })
    })

    describe('the owner', () => {
      const OWNERS = [
        ['acme', 'Ours'],
        ['acme-2', 'Theirs'],
      ] as const

      /** Two owners with the same ids, in the same folders. */
      const two = async () => {
        const catalog = await make()
        for (const [owner, name] of OWNERS) {
          await catalog.folder(owner, { id: 'a', name, parent: null })
          await catalog.folder(owner, { id: 'b', name, parent: 'a' })
          await catalog.save(owner, board('plan', { name, folders: ['a'] }))
          await catalog.save(owner, board('loose', { name }))
          await catalog.save(owner, board('gone', { name, folders: ['a'] }))
          await catalog.remove(owner, 'gone', 5)
        }
        return catalog
      }

      /** All that the catalog shows of `owner`. */
      const all = async (catalog: Catalog, owner: string) => ({
        root: await catalog.list(owner, null),
        a: await catalog.list(owner, 'a'),
        b: await catalog.list(owner, 'b'),
        unfiled: await catalog.unfiled(owner),
        folders: await catalog.folders(owner),
        foldersOf: await catalog.foldersOf(owner, 'plan'),
        trash: await catalog.trash(owner),
        entries: await Promise.all(
          ['a', 'b', 'plan', 'loose', 'gone'].map(id => catalog.entry(owner, id)),
        ),
      })

      it('reads only the entries of that owner', async () => {
        const catalog = await two()
        const names = Object.values(await all(catalog, 'acme'))
          .flat()
          .map(entry => entry?.name)
        expect(new Set(names)).toEqual(new Set(['Ours']))
        // Each list has something, so the check above looked at each operation.
        const theirs = await all(catalog, 'acme-2')
        expect(ids(theirs.a)).toEqual(['b', 'plan'])
        expect(ids(theirs.unfiled)).toEqual(['loose'])
        expect(ids(theirs.trash)).toEqual(['gone'])
        const nobody = await all(catalog, 'nobody')
        expect(nobody.entries).toEqual(Array(5).fill(undefined))
        expect(Object.values({ ...nobody, entries: [] }).flat()).toEqual([])
      })

      it('changes only the entries of that owner', async () => {
        const catalog = await two()
        const before = await all(catalog, 'acme-2')
        await catalog.save('acme', board('plan', { name: 'X', savedAt: 9_000, folders: ['b'] }))
        await catalog.addToFolder('acme', 'loose', 'a')
        await catalog.removeFromFolder('acme', 'plan', 'a')
        await catalog.rename('acme', 'a', 'X')
        await catalog.move('acme', 'b', null)
        await catalog.restore('acme', 'gone')
        await catalog.remove('acme', 'loose', 7)
        for (const id of ['a', 'b', 'plan', 'loose', 'gone']) await catalog.purge('acme', id)
        expect(await catalog.folders('acme')).toEqual([])
        expect(await all(catalog, 'acme-2')).toStrictEqual(before)
      })

      it('gives the entry of that owner after each change', async () => {
        const catalog = await two()
        const changes: ((owner: string) => Promise<Entry | undefined>)[] = [
          owner => catalog.addToFolder(owner, 'loose', 'b'),
          owner => catalog.removeFromFolder(owner, 'loose', 'b'),
          owner => catalog.save(owner, board('plan')),
          owner => catalog.move(owner, 'b', null),
          owner => catalog.remove(owner, 'loose', 7),
          owner => catalog.restore(owner, 'loose'),
        ]
        for (const change of changes)
          for (const [owner, name] of OWNERS) expect((await change(owner))?.name).toBe(name)
      })

      it('has its own tree when a different owner has the same ids in a different tree', async () => {
        const catalog = await make()
        const trees = {
          acme: {
            folders: { c: null, b: 'c', a: 'b', old: null, sub: 'old' },
            documents: { plan: ['a'], loose: [], only: ['old'] },
          },
          'acme-2': {
            folders: { a: null, c: 'a', b: null, old: null, sub: null },
            documents: { plan: ['b'], loose: ['a'], only: ['a'] },
          },
        }
        for (const [owner, { folders, documents }] of Object.entries(trees)) {
          for (const [id, parent] of Object.entries(folders))
            await catalog.folder(owner, { id, name: id, parent })
          for (const [id, places] of Object.entries(documents))
            await catalog.save(owner, board(id, { folders: places }))
        }
        await catalog.remove('acme', 'old', 5)
        const shown = async (folder: string | null) => ids(await catalog.list('acme', folder))
        expect(await shown(null)).toEqual(['c', 'sub'])
        expect(await shown('c')).toEqual(['b'])
        expect(await shown('b')).toEqual(['a'])
        expect(await shown('a')).toEqual(['plan'])
        expect(await shown('old')).toEqual(['only'])
        expect(ids(await catalog.unfiled('acme'))).toEqual(['loose', 'only'])
        expect(await catalog.entry('acme', 'plan')).toMatchObject({ folders: ['a'] })
      })

      it('cannot put a document into a folder of a different owner', async () => {
        const catalog = await make()
        await catalog.folder('acme-2', { id: 'theirs', name: 'Theirs', parent: null })
        await catalog.save('acme', board('plan', { folders: ['theirs'] }))
        await catalog.addToFolder('acme', 'plan', 'theirs')
        expect(await catalog.list('acme-2', 'theirs')).toEqual([])
        expect(await catalog.list('acme', 'theirs')).toEqual([])
        expect(await catalog.foldersOf('acme', 'plan')).toEqual([])
        expect(ids(await catalog.unfiled('acme'))).toEqual(['plan'])
        // And a document of a different owner does not go into a folder.
        await catalog.folder('acme', { id: 'ours', name: 'Ours', parent: null })
        await catalog.save('acme-2', board('their-plan'))
        expect(await catalog.addToFolder('acme', 'their-plan', 'ours')).toBeUndefined()
        expect(await catalog.removeFromFolder('acme', 'their-plan', 'ours')).toBeUndefined()
      })
    })
  })
}
