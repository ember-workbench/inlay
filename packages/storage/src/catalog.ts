// The port of the catalog (ADR 0021): the names, the folders and the trash of the entries of each
// owner. `createStorage` has the rules (the ids, the names, a loop of folders) and the versions, so
// an adapter has only the reads and the writes of the entries. A catalog never gets the bytes of a
// document.
import { MemoryMap, rankBetween, Records } from '@inlay-ts/core'
import type { Kind } from '@inlay-ts/core'
import { isLive } from './entry'
import type { DocumentEntry, Entry, FolderEntry } from './entry'

/** A new folder. */
export interface NewFolder {
  id: string
  name: string
  parent: string | null
}

/** The entry of a document at a save. */
export interface SavedDocument {
  id: string
  /** Without a name, an entry keeps its name, and a new entry gets its id as the name. */
  name?: string
  /** The document goes into these folders, and stays in the folders that it has. */
  folders: string[]
  type: Kind
  engine: string
  kindVersion?: number
  savedAt: number
}

/**
 * The place of the entries: files on a `BlobTarget`, or the tables of a database.
 *
 * - Each operation reads and writes only the entries of `owner`.
 * - A live folder shows under the root when its parent is absent or in the trash. In a loop of
 *   folders, the folder with the smallest id shows under the root. So no live entry is hidden.
 * - The lists have no fixed order: `createStorage` sorts them.
 * - The caller checks the owner, the ids and the names. `undefined` as the result of a change means
 *   that the catalog has no such entry, and that nothing changed.
 */
export interface Catalog {
  /** The entry `id`, in the trash or not, or undefined. */
  entry(owner: string, id: string): Promise<Entry | undefined>
  /**
   * The live entries of one folder: its documents and the folders that show in it. Null is the
   * root, which has folders only. A folder in the trash gives its documents.
   */
  list(owner: string, folder: string | null): Promise<Entry[]>
  /** The live documents that are in no live folder. */
  unfiled(owner: string): Promise<DocumentEntry[]>
  /** All the folders, in the trash or not. */
  folders(owner: string): Promise<FolderEntry[]>
  /** The live folders of a document. */
  foldersOf(owner: string, id: string): Promise<FolderEntry[]>
  /** The entries in the trash. */
  trash(owner: string): Promise<Entry[]>
  /**
   * Makes or updates the entry of a document. It leaves out a folder that is absent. Undefined when
   * the entry with this id is a folder, or a document of a different kind or engine.
   */
  save(owner: string, document: SavedDocument): Promise<DocumentEntry | undefined>
  /** Makes a folder. When an entry has this id, it changes nothing and gives that entry. */
  folder(owner: string, folder: NewFolder): Promise<Entry>
  rename(owner: string, id: string, name: string): Promise<Entry | undefined>
  /** Puts a folder into `parent`. The caller refuses a loop. */
  move(owner: string, id: string, parent: string | null): Promise<FolderEntry | undefined>
  /** Adds a document to a folder. When the folder is absent, the entry has no such folder. */
  addToFolder(owner: string, id: string, folder: string): Promise<DocumentEntry | undefined>
  /** Takes a document out of a folder. The document stays, also with no folder. */
  removeFromFolder(owner: string, id: string, folder: string): Promise<DocumentEntry | undefined>
  /** Puts one entry into the trash at the time `at`. An entry in the trash keeps its time. */
  remove(owner: string, id: string, at: number): Promise<Entry | undefined>
  /** Takes one entry out of the trash. */
  restore(owner: string, id: string): Promise<Entry | undefined>
  /**
   * Deletes one entry. The documents of a folder stay, and are not in it. The folders in it go to
   * the root. It can run again for an entry that is absent.
   */
  purge(owner: string, id: string): Promise<void>
}

/** A rank for each folder: the tree rule of `Records` needs one, and the storage sorts by name. */
const RANK = rankBetween(undefined, undefined)

/** The tree of `folders`, with the read rule of ADR 0001: an absent parent, and a parent loop. */
export function folderTree(folders: FolderEntry[]): Records {
  const map = new MemoryMap()
  for (const { id, parent } of folders) map.set(id, { id, rank: RANK, parent })
  return new Records(map)
}

/** The live folders of `folders` that show in `parent`. */
export function shownFolders(folders: FolderEntry[], parent: string | null): FolderEntry[] {
  const live = folders.filter(isLive)
  const ids = new Set(
    folderTree(live)
      .children(parent)
      .map(({ id }) => id),
  )
  return live.filter(({ id }) => ids.has(id))
}
