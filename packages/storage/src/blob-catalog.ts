// The catalog as files on a `BlobTarget` (ADR 0008, ADR 0021). Each entry is one file:
//
//   <owner>/e/<id>/meta.json              the entry, as JSON
//
// A document has its folders in its own file, so each change of one document is one write.
import { shownFolders } from './catalog'
import type { Catalog } from './catalog'
import { folderIds, isDocument, isFolder, isLive, toEntry } from './entry'
import type { DocumentEntry, Entry, Fields } from './entry'
import type { BlobTarget } from './target'

const encoder = new TextEncoder()
const decoder = new TextDecoder()

/** The value of a JSON text, or undefined for bytes that are not JSON. */
function parseJson(bytes: Uint8Array): unknown {
  try {
    return JSON.parse(decoder.decode(bytes))
  } catch {
    return undefined
  }
}

/** The entry in the bytes of a `meta.json`, or undefined when they are not the entry `id`. */
function parseEntry(id: string, bytes: Uint8Array | undefined): Entry | undefined {
  const value = bytes && parseJson(bytes)
  if (typeof value !== 'object' || value === null) return undefined
  const entry = toEntry(value as Fields)
  return entry?.id === id ? entry : undefined
}

/**
 * The JSON of an entry. A document also gets a `parent`: its folder when it has one, and null when it
 * has none or many. The package before ADR 0021 can run on the same target during a deploy. It
 * shows no document that has no `parent`, and its `purge` of a folder deletes each document with
 * that `parent`. So a document in two folders never names one of them. The old package drops
 * `folders` when it writes, so `folders` is correct when a file has it.
 */
function toJson(entry: Entry): Uint8Array {
  if (isFolder(entry)) return encoder.encode(JSON.stringify(entry))
  const [parent = null, second] = entry.folders
  const value = { ...entry, parent: second === undefined ? parent : null }
  return encoder.encode(JSON.stringify(value))
}

const without = ({ deletedAt: _deletedAt, ...entry }: Entry): Entry => entry

/** The catalog on the files of `target`. A list reads the file of each entry of the owner. */
export function blobCatalog(target: BlobTarget): Catalog {
  const metaKey = (owner: string, id: string) => `${owner}/e/${id}/meta.json`

  const read = async (owner: string, id: string): Promise<Entry | undefined> =>
    parseEntry(id, await target.get(metaKey(owner, id)))

  async function write<E extends Entry>(owner: string, entry: E): Promise<E> {
    await target.put(metaKey(owner, entry.id), toJson(entry))
    return entry
  }

  // shortcut: one read for each entry of the owner, which is slow for thousands of entries. An
  // owner with that many uses `PostgresCatalog` (ADR 0021).
  async function all(owner: string): Promise<Entry[]> {
    const keys = (await target.list(`${owner}/e/`)).filter(key => key.endsWith('/meta.json'))
    const entries = await Promise.all(
      keys.map(async key => parseEntry(key.split('/')[2]!, await target.get(key))),
    )
    return entries.filter(entry => entry !== undefined)
  }

  /** The ids of `folders` that are folders of the owner. */
  async function known(owner: string, folders: string[]): Promise<string[]> {
    const entries = await Promise.all(folderIds(folders).map(id => read(owner, id)))
    return entries.flatMap(entry => (entry && isFolder(entry) ? [entry.id] : []))
  }

  async function changeDocument(
    owner: string,
    id: string,
    change: (folders: string[]) => string[],
  ): Promise<DocumentEntry | undefined> {
    const entry = await read(owner, id)
    if (!entry || isFolder(entry)) return undefined
    return write(owner, { ...entry, folders: folderIds(change(entry.folders)) })
  }

  async function change(owner: string, id: string, to: (entry: Entry) => Entry) {
    const entry = await read(owner, id)
    return entry && write(owner, to(entry))
  }

  async function moveFolder(owner: string, id: string, parent: string | null) {
    const entry = await read(owner, id)
    if (!entry || isDocument(entry)) return undefined
    return write(owner, { ...entry, parent })
  }

  /** Takes the folder `id` out of each entry that names it. */
  async function forget(owner: string, id: string): Promise<void> {
    for (const entry of await all(owner)) {
      // Each change reads its file again: a different process can write it at the same time.
      if (isFolder(entry)) {
        if (entry.parent === id) await moveFolder(owner, entry.id, null)
      } else if (entry.folders.includes(id)) {
        await changeDocument(owner, entry.id, folders => folders.filter(folder => folder !== id))
      }
    }
  }

  return {
    entry: read,

    async list(owner, folder) {
      const entries = await all(owner)
      const folders = entries.filter(isFolder)
      const shown = shownFolders(folders, folder)
      if (folder === null || !folders.some(({ id }) => id === folder)) return shown
      const documents = entries.filter(isDocument).filter(isLive)
      return [...shown, ...documents.filter(document => document.folders.includes(folder))]
    },

    async unfiled(owner) {
      const entries = await all(owner)
      const live = new Set(
        entries
          .filter(isFolder)
          .filter(isLive)
          .map(({ id }) => id),
      )
      return entries
        .filter(isDocument)
        .filter(entry => isLive(entry) && !entry.folders.some(folder => live.has(folder)))
    },

    folders: async owner => (await all(owner)).filter(isFolder),

    async foldersOf(owner, id) {
      const entry = await read(owner, id)
      if (!entry || isFolder(entry)) return []
      const folders = await Promise.all(entry.folders.map(folder => read(owner, folder)))
      return folders.filter(folder => folder !== undefined && isFolder(folder)).filter(isLive)
    },

    trash: async owner => (await all(owner)).filter(entry => !isLive(entry)),

    async save(owner, { id, name, folders, type, engine, kindVersion, savedAt }) {
      const current = await read(owner, id)
      if (current && (isFolder(current) || current.type !== type)) return undefined
      if (current?.engine !== undefined && current.engine !== engine) return undefined
      return write(owner, {
        id,
        name: name ?? current?.name ?? id,
        type,
        folders: folderIds([...(current?.folders ?? []), ...(await known(owner, folders))]),
        engine,
        ...(kindVersion === undefined ? {} : { kindVersion }),
        savedAt,
        ...(current?.deletedAt === undefined ? {} : { deletedAt: current.deletedAt }),
      })
    },

    async folder(owner, { id, name, parent }) {
      return (await read(owner, id)) ?? write(owner, { id, name, parent, type: 'folder' })
    },

    rename: (owner, id, name) => change(owner, id, entry => ({ ...entry, name })),

    move: moveFolder,

    async addToFolder(owner, id, folder) {
      const added = await known(owner, [folder])
      return changeDocument(owner, id, folders => [...folders, ...added])
    },

    removeFromFolder: (owner, id, folder) =>
      changeDocument(owner, id, folders => folders.filter(each => each !== folder)),

    remove: (owner, id, at) =>
      change(owner, id, entry => ({ ...entry, deletedAt: entry.deletedAt ?? at })),

    restore: (owner, id) => change(owner, id, without),

    async purge(owner, id) {
      const entry = await read(owner, id)
      // The folder goes first. From then, each list is correct: a folder that is absent shows
      // nothing, and its documents are in no folder. When `forget` stops, a second purge ends it.
      await target.delete(metaKey(owner, id))
      if (!entry || isFolder(entry)) await forget(owner, id)
    },
  }
}
