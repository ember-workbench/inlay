// The storage of one owner, as a screen uses it (ADR 0009). The owner is bound, so a caller cannot
// name one. `driveOf` makes it on a storage, and `createDriveClient` makes it over HTTP.
import { createDoc } from '@inlay-ts/core'
import type { Kind } from '@inlay-ts/core'
import { StorageError } from './storage'
import type { StorableHandle, Storage } from './storage'
import type { DocumentEntry, Entry, FolderEntry } from './entry'

/** A handle of an engine. The drive destroys it after the work: a Yjs handle keeps a timer. */
export interface LiveHandle extends StorableHandle {
  destroy?(): void
}

/**
 * The live documents, which the host keeps: the state that the people in a room edit. A version in
 * the storage is a copy of it at one time.
 */
export interface LiveDocuments {
  /** The state of the document `id` now, in a new handle. An empty handle when there is none. */
  open(id: string): Promise<LiveHandle>
  /** Keeps the first state of a new document. */
  start(id: string, update: Uint8Array): Promise<void>
  /** Deletes the state. This has no undo. */
  delete(id: string): Promise<void>
}

export interface Drive {
  /** The live documents and folders in one folder. Without a folder, the folders of the root. */
  list(folder?: string | null): Promise<Entry[]>
  /** The live documents that are in no live folder. */
  unfiled(): Promise<DocumentEntry[]>
  /** The entries in the trash. */
  trash(): Promise<Entry[]>
  /** The live folders of a document. */
  foldersOf(id: string): Promise<FolderEntry[]>
  /** The times of the versions of a document, in ms, the oldest first. */
  versions(id: string): Promise<number[]>
  /** The bytes of the newest version, or of the newest one at the time `at` or before. */
  content(id: string, at?: number): Promise<Uint8Array>
  /** Makes an empty live document with a new id, and its first version. */
  newDocument(name: string, type: Kind, folder?: string | null): Promise<DocumentEntry>
  /** Saves the live state of a document as its newest version. */
  saveVersion(id: string): Promise<DocumentEntry>
  /** Makes a folder with a new id. */
  newFolder(name: string, parent?: string | null): Promise<FolderEntry>
  addToFolder(id: string, folder: string): Promise<DocumentEntry>
  removeFromFolder(id: string, folder: string): Promise<DocumentEntry>
  /** Puts a folder into a different folder, or into the root (null). */
  move(id: string, parent: string | null): Promise<FolderEntry>
  rename(id: string, name: string): Promise<Entry>
  /** Puts an entry into the trash. */
  remove(id: string): Promise<Entry>
  /** Takes an entry out of the trash. */
  restore(id: string): Promise<Entry>
  /** Deletes an entry of the trash, with its live state. This has no undo. It refuses an entry that is not there. */
  purge(id: string): Promise<void>
}

/**
 * The drive of `owner` on `storage`. The owner comes from the auth of the host.
 *
 * `newDocument`, `saveVersion` and `purge` write in more than one place. A host that keeps the
 * entries, the bytes and the live documents in one database runs each of them in one transaction,
 * with a lock on the entry. Without it, a save at the same time as a purge can bring the
 * document back, and a purge that fails can leave a document with no live state.
 */
export function driveOf(storage: Storage, owner: string, live: LiveDocuments): Drive {
  async function need(id: string): Promise<Entry> {
    const entry = await storage.entry(owner, id)
    if (!entry) throw new StorageError('not-found', `The owner has no entry "${id}".`)
    return entry
  }

  async function withLive<T>(id: string, work: (handle: LiveHandle) => Promise<T>): Promise<T> {
    const handle = await live.open(id)
    try {
      return await work(handle)
    } finally {
      handle.destroy?.()
    }
  }

  return {
    list: (folder = null) => storage.list(owner, folder),
    unfiled: () => storage.unfiled(owner),
    trash: () => storage.trash(owner),
    foldersOf: id => storage.foldersOf(owner, id),
    versions: async id => (await storage.versions(owner, id)).map(({ at }) => at),
    content: async (id, at) => (await storage.read(owner, id, at)).bytes,
    newDocument: (name, type, folder = null) => {
      const id = crypto.randomUUID()
      return withLive(id, async handle => {
        createDoc(handle, type)
        // The live state comes first: nobody must open an entry that has none.
        await live.start(id, handle.encodeUpdate())
        try {
          const folders = folder === null ? [] : [folder]
          return await storage.save(owner, handle, { id, name, folders })
        } catch (error) {
          // The entry can be there: then it keeps its live state. A cleanup that fails, as in a
          // transaction that is aborted, does not hide the first error.
          const undo = async () => {
            if (!(await storage.entry(owner, id))) await live.delete(id)
          }
          await undo().catch(() => undefined)
          throw error
        }
      })
    },
    saveVersion: async id => {
      // A save makes an entry that is absent, so look first.
      if ((await need(id)).deletedAt !== undefined)
        throw new StorageError('not-found', `The entry "${id}" is in the trash.`)
      return withLive(id, handle => storage.save(owner, handle, { id }))
    },
    newFolder: (name, parent = null) =>
      storage.folder(owner, { id: crypto.randomUUID(), name, parent }),
    addToFolder: (id, folder) => storage.addToFolder(owner, id, folder),
    removeFromFolder: (id, folder) => storage.removeFromFolder(owner, id, folder),
    move: (id, parent) => storage.move(owner, id, parent),
    rename: (id, name) => storage.rename(owner, id, name),
    remove: id => storage.remove(owner, id),
    restore: id => storage.restore(owner, id),
    purge: async id => {
      const entry = await need(id)
      if (entry.deletedAt === undefined)
        throw new StorageError('not-in-trash', `The entry "${id}" is not in the trash.`)
      // The entry goes last. When a delete fails, it stays in the trash, and a new try finds it.
      await live.delete(id)
      await storage.purge(owner, id)
    },
  }
}
