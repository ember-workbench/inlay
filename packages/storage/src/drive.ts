// The storage of one owner, as a screen uses it (ADR 0009). The owner is bound, so a caller cannot
// name one. `driveOf` makes it on a storage, and `createDriveClient` makes it over HTTP.
import { StorageError } from './storage'
import type { Storage } from './storage'
import type { DocumentEntry, Entry, FolderEntry } from './entry'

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
  /** Deletes an entry of the trash. This has no undo. It refuses an entry that is not there. */
  purge(id: string): Promise<void>
}

/** The drive of `owner` on `storage`. The owner comes from the auth of the host. */
export function driveOf(storage: Storage, owner: string): Drive {
  return {
    list: (folder = null) => storage.list(owner, folder),
    unfiled: () => storage.unfiled(owner),
    trash: () => storage.trash(owner),
    foldersOf: id => storage.foldersOf(owner, id),
    versions: async id => (await storage.versions(owner, id)).map(({ at }) => at),
    content: async (id, at) => (await storage.read(owner, id, at)).bytes,
    newFolder: (name, parent = null) =>
      storage.folder(owner, { id: crypto.randomUUID(), name, parent }),
    addToFolder: (id, folder) => storage.addToFolder(owner, id, folder),
    removeFromFolder: (id, folder) => storage.removeFromFolder(owner, id, folder),
    move: (id, parent) => storage.move(owner, id, parent),
    rename: (id, name) => storage.rename(owner, id, name),
    remove: id => storage.remove(owner, id),
    restore: id => storage.restore(owner, id),
    purge: async id => {
      const entry = await storage.entry(owner, id)
      if (!entry) throw new StorageError('not-found', `The owner has no entry "${id}".`)
      if (entry.deletedAt === undefined)
        throw new StorageError('not-in-trash', `The entry "${id}" is not in the trash.`)
      await storage.purge(owner, id)
    },
  }
}
