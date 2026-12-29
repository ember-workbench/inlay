// Data that the package wrote before ADR 0021. The code of the commit 928222f of `main` wrote
// `data/catalog-0008.json` with `createStorage` and `archiveMeeting`: the keys of the target, and
// the text of each value. In it, each entry has one `parent`, and no entry has `folders`.
import { readFile } from 'node:fs/promises'
import { describe, expect, it } from 'vitest'
import { openDoc } from '@inlay-ts/core'
import { createStorage, MemoryTarget } from '../src/index.ts'
import type { Entry } from '../src/index.ts'
import { memoryHandle } from './fixtures.ts'

const ids = (entries: Entry[]) => entries.map(({ id }) => id)

async function setup() {
  const url = new URL('data/catalog-0008.json', import.meta.url)
  const values = JSON.parse(await readFile(url, 'utf8')) as Record<string, string>
  const target = new MemoryTarget()
  for (const [key, text] of Object.entries(values))
    await target.put(key, new TextEncoder().encode(text))
  /** The text of each key now. */
  const now = async () => {
    const texts: Record<string, string> = {}
    for (const key of await target.list(''))
      texts[key] = new TextDecoder().decode(await target.get(key))
    return texts
  }
  return { values, now, target, storage: createStorage(target, { clock: () => 9_000 }) }
}

/** The JSON of the `meta.json` of `id`. */
const meta = (texts: Record<string, string>, id: string): unknown =>
  JSON.parse(texts[`acme/e/${id}/meta.json`]!)

describe('the data from before ADR 0021', () => {
  it('has one parent for each entry, and no folders', async () => {
    const { values } = await setup()
    const files = Object.entries(values).filter(([key]) => key.endsWith('meta.json'))
    expect(files).toHaveLength(11)
    for (const [, text] of files) {
      expect(JSON.parse(text)).toHaveProperty('parent')
      expect(JSON.parse(text)).not.toHaveProperty('folders')
    }
  })

  it('loads with no migration step: the parent is the one folder', async () => {
    const { storage, values, now } = await setup()
    expect(ids(await storage.list('acme'))).toEqual(['q1', 'weekly-archive'])
    expect(ids(await storage.list('acme', 'q1'))).toEqual(['sub', 'plan'])
    expect(ids(await storage.list('acme', 'sub'))).toEqual(['deep'])
    expect(ids(await storage.list('acme', 'weekly-archive'))).toEqual(['d-board', 'weekly'])
    expect(await storage.entry('acme', 'plan')).toStrictEqual({
      id: 'plan',
      name: 'The plan',
      folders: ['q1'],
      type: 'board',
      engine: 'memory',
      kindVersion: 1,
      savedAt: 2_000,
    })
    // `loose` was in the root. The folder of `hidden` is in the trash.
    expect(ids(await storage.unfiled('acme'))).toEqual(['hidden', 'loose'])
    expect(ids(await storage.trash('acme'))).toEqual(['gone', 'old'])
    expect(await now()).toEqual(values)
  })

  it('has each document, with each version', async () => {
    const { storage } = await setup()
    expect((await storage.versions('acme', 'plan')).map(({ at }) => at)).toEqual([1_000, 2_000])
    for (const [id, at, card] of [
      ['plan', 1_000, 'first'],
      ['plan', 2_000, 'second'],
      ['deep', 2_000, 'c1'],
      ['loose', 2_000, 'c1'],
      ['hidden', 2_000, 'c1'],
      ['gone', 2_000, 'c1'],
      ['d-board', 3_000, 'task'],
    ] as const) {
      const copy = memoryHandle()
      await storage.load('acme', id, copy, at)
      expect(openDoc(copy, 'board').get(card)).toBeDefined()
    }
  })

  it('restores an old document into its folder, and an old folder with its document', async () => {
    const { storage } = await setup()
    await storage.restore('acme', 'gone')
    expect(ids(await storage.list('acme', 'q1'))).toEqual(['gone', 'sub', 'plan'])
    await storage.restore('acme', 'old')
    expect(ids(await storage.list('acme', 'old'))).toEqual(['hidden'])
    expect(ids(await storage.unfiled('acme'))).toEqual(['loose'])
  })

  it('takes a second folder, and a purge of the old folder deletes no version', async () => {
    const { storage, now, values } = await setup()
    await storage.addToFolder('acme', 'plan', 'sub')
    expect(ids(await storage.foldersOf('acme', 'plan'))).toEqual(['q1', 'sub'])
    await storage.purge('acme', 'q1')
    expect(ids(await storage.foldersOf('acme', 'plan'))).toEqual(['sub'])
    expect(ids(await storage.list('acme'))).toEqual(['sub', 'weekly-archive'])
    expect(ids(await storage.unfiled('acme'))).toEqual(['hidden', 'loose'])
    const versions = (texts: Record<string, string>) =>
      Object.entries(texts).filter(([key]) => key.includes('/v/'))
    expect(versions(await now())).toEqual(versions(values))
  })
})

describe('the files for the package from before ADR 0021', () => {
  // The old package shows no document that has no `parent`. Its `purge` of a folder deletes each
  // document with that `parent`.
  it('have the parent of a document in one folder, and null for each other document', async () => {
    const { storage, now } = await setup()
    await storage.rename('acme', 'plan', 'New')
    expect(meta(await now(), 'plan')).toMatchObject({ parent: 'q1', folders: ['q1'] })
    await storage.addToFolder('acme', 'plan', 'sub')
    expect(meta(await now(), 'plan')).toMatchObject({ parent: null, folders: ['q1', 'sub'] })
    await storage.removeFromFolder('acme', 'plan', 'q1')
    expect(meta(await now(), 'plan')).toMatchObject({ parent: 'sub', folders: ['sub'] })
    await storage.removeFromFolder('acme', 'plan', 'sub')
    expect(meta(await now(), 'plan')).toMatchObject({ parent: null, folders: [] })
  })
})
