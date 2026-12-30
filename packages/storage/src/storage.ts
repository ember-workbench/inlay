// The storage (ADR 0008, ADR 0021): the rules of the catalog and the versions of the documents. The
// entries are in a `Catalog`, and the bytes are on a `BlobTarget`. A version of a document is:
//
//   <owner>/e/<id>/v/<time>-<random>.bin
//
// The owner is the first part of each key, and an owner and an id have no "/". So an operation
// of one owner never reads or writes a key of a different owner.
import { META } from '@inlay-ts/core'
import type { Kind, KindHandle } from '@inlay-ts/core'
import { blobCatalog } from './blob-catalog'
import { folderTree } from './catalog'
import type { Catalog } from './catalog'
import { isFolder, isKind, isLive, optionalNumber } from './entry'
import type { DocumentEntry, Entry, FolderEntry } from './entry'
import type { BlobTarget } from './target'

/** The parts of a Dovetail `DocHandle` that the storage uses. A `DocHandle` fits it. */
export interface StorableHandle extends KindHandle {
  /** The full state of the document. */
  encodeUpdate(): Uint8Array
  applyUpdate(update: Uint8Array, origin?: unknown): void
}

/** One stored version of a document. */
export interface Version {
  /** The time of the save, in ms, from the clock of the saver. */
  at: number
  /** The key of the bytes in the target. */
  key: string
}

export type StorageErrorCode =
  /** An owner or an id that is not 1 to 64 characters of a-z, 0-9 and "-". */
  | 'bad-id'
  /** A name that is not text, is empty, or has more than 200 characters. */
  | 'bad-name'
  /** No entry, no folder or no version. */
  | 'not-found'
  /** A folder where a document must be, a document where a folder must be, or a different kind. */
  | 'wrong-type'
  /** The handle is of a different engine than the stored document. */
  | 'wrong-engine'
  /** The document has no kind in `inlay:meta`. */
  | 'no-kind'
  /** The move puts a folder into itself or into a folder below it. */
  | 'loop'
  /** A delete with no undo of an entry that is not in the trash (`driveOf`). */
  | 'not-in-trash'

/** The error of a storage operation. `code` says which rule refused it. */
export class StorageError extends Error {
  constructor(
    readonly code: StorageErrorCode,
    message: string,
  ) {
    super(message)
    this.name = 'StorageError'
  }
}

export interface StorageOptions {
  /** The place of the entries. The default is `blobCatalog(target)`: files next to the bytes. */
  catalog?: Catalog
  /** The time now, in ms. The default is `Date.now`. */
  clock?: () => number
  /** A short random text of a-z and 0-9, for the key of a version. */
  random?: () => string
  /** The number of versions that a document keeps. The default is 20. */
  keep?: number
}

/** The entry of a saved document. Without a name, an entry keeps its own. */
export interface SaveOptions {
  id: string
  name?: string
  /**
   * The document goes into these folders. It also stays in the folders that it has:
   * `removeFromFolder` takes it out of one.
   */
  folders?: readonly string[]
}

export interface Storage {
  /** Writes one version of the document of `handle`, and makes or updates its entry. */
  save(owner: string, handle: StorableHandle, options: SaveOptions): Promise<DocumentEntry>
  /**
   * Applies a version to `handle`: the newest one, or the newest one at the time `at` or before.
   * Give a new handle of the engine of the entry, because an update merges into a document.
   */
  load(owner: string, id: string, handle: StorableHandle, at?: number): Promise<DocumentEntry>
  /**
   * The bytes of a version, as `load` finds it, with no engine. They are an update of the engine of
   * the entry.
   */
  read(owner: string, id: string, at?: number): Promise<{ entry: DocumentEntry; bytes: Uint8Array }>
  /** The entry `id`, in the trash or not, or undefined. */
  entry(owner: string, id: string): Promise<Entry | undefined>
  /**
   * The live documents and folders in one folder, by name, then by id. Without a folder, or with
   * null, the folders of the root. `unfiled` gives the documents that are in no folder.
   */
  list(owner: string, folder?: string | null): Promise<Entry[]>
  /** The live documents that are in no live folder, by name, then by id. */
  unfiled(owner: string): Promise<DocumentEntry[]>
  /** The live folders of a document, by name, then by id. */
  foldersOf(owner: string, id: string): Promise<FolderEntry[]>
  /** The entries in the trash, by name, then by id. */
  trash(owner: string): Promise<Entry[]>
  /** The versions of a document, the oldest first. */
  versions(owner: string, id: string): Promise<Version[]>
  /** Makes a folder. For a folder that exists, it changes nothing and gives that folder. */
  folder(
    owner: string,
    folder: { id: string; name: string; parent?: string | null },
  ): Promise<FolderEntry>
  /** Adds a document to a folder. The document stays in its other folders. */
  addToFolder(owner: string, id: string, folder: string): Promise<DocumentEntry>
  /** Takes a document out of one folder. The document stays, also when it is in no folder then. */
  removeFromFolder(owner: string, id: string, folder: string): Promise<DocumentEntry>
  /** Puts a folder into a different folder, or into the root (null). */
  move(owner: string, id: string, parent: string | null): Promise<FolderEntry>
  rename(owner: string, id: string, name: string): Promise<Entry>
  /**
   * Puts one entry into the trash. The versions of a document stay. The documents of a folder stay
   * live, and `unfiled` gives each one that is in no other live folder.
   */
  remove(owner: string, id: string): Promise<Entry>
  /** Takes the entry out of the trash. A folder has its documents again. */
  restore(owner: string, id: string): Promise<Entry>
  /**
   * Deletes a document and all its versions, or one folder. The documents and the folders in a
   * folder stay. This has no undo.
   */
  purge(owner: string, id: string): Promise<void>
}

const ID = /^[a-z0-9-]{1,64}$/
const KEEP = 20

export function checkId(what: string, value: string): void {
  if (typeof value !== 'string' || !ID.test(value)) {
    throw new StorageError(
      'bad-id',
      `"${String(value)}" is not ${what}. Use 1 to 64 characters of a-z, 0-9 and "-".`,
    )
  }
}

/** The most characters in the name of an entry. */
export const NAME_LIMIT = 200

function checkName(name: unknown): void {
  if (typeof name !== 'string' || name.trim() === '' || name.length > NAME_LIMIT) {
    throw new StorageError(
      'bad-name',
      `The name of an entry is text of 1 to ${NAME_LIMIT} characters.`,
    )
  }
}

const notFound = (id: string): StorageError =>
  new StorageError('not-found', `The owner has no entry "${id}".`)

const noFolder = (id: string): StorageError =>
  new StorageError('not-found', `The owner has no folder "${id}".`)

/** The kind, the engine and the version of the document of `handle`. */
function kindOf(handle: StorableHandle): { type: Kind; engine: string; version?: number } {
  const type = handle.map(META).get('kind')
  if (!isKind(type)) {
    throw new StorageError('no-kind', 'The document has no kind. Make it with `createDoc`.')
  }
  const version = handle.map(META).get('version')
  return {
    type,
    engine: handle.engine.name,
    // A client writes the version, and it can write NaN. No catalog can read an entry with NaN.
    version: optionalNumber(version) ? version : undefined,
  }
}

const byName = (a: Entry, b: Entry): number =>
  a.name < b.name ? -1 : a.name > b.name ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0

/** Throws when a document of the kind `kind` and the engine `engine` cannot go into `current`. */
function checkSame(current: Entry | undefined, kind: Kind, engine: string): void {
  if (!current) return
  if (isFolder(current) || current.type !== kind) {
    throw new StorageError(
      'wrong-type',
      `The entry "${current.id}" is a "${current.type}", not a "${kind}".`,
    )
  }
  if (current.engine !== undefined && current.engine !== engine) {
    throw new StorageError(
      'wrong-engine',
      `The entry "${current.id}" is a "${current.engine}" document, not "${engine}".`,
    )
  }
}

/** A storage of documents and folders: the bytes on `target`, and the entries in the catalog. */
export function createStorage(target: BlobTarget, options: StorageOptions = {}): Storage {
  const catalog = options.catalog ?? blobCatalog(target)
  const clock = options.clock ?? Date.now
  const random = options.random ?? (() => crypto.randomUUID().slice(0, 8))
  const keep = Math.max(1, Math.floor(options.keep ?? KEEP))

  const versionsKey = (owner: string, id: string) => `${owner}/e/${id}/v/`

  function checkIds(owner: string, id: string): void {
    checkId('an owner', owner)
    checkId('an entry id', id)
  }

  async function need(owner: string, id: string): Promise<Entry> {
    checkIds(owner, id)
    const entry = await catalog.entry(owner, id)
    if (!entry) throw notFound(id)
    return entry
  }

  async function needDocument(owner: string, id: string): Promise<DocumentEntry> {
    const entry = await need(owner, id)
    if (!isFolder(entry)) return entry
    throw new StorageError('wrong-type', `The entry "${id}" is a folder, not a document.`)
  }

  /** Throws when `id` is not a folder of the owner. */
  async function checkFolder(owner: string, id: string): Promise<void> {
    checkId('a folder id', id)
    const folder = await catalog.entry(owner, id)
    if (!folder) throw noFolder(id)
    if (!isFolder(folder)) {
      throw new StorageError('wrong-type', `The entry "${id}" is not a folder.`)
    }
  }

  /**
   * Throws when `parent` is the folder `id` or is below it. The check uses the folders that a
   * person sees. Two moves at the same time, or a restore, can still make a loop: the read rule of
   * the catalog opens it.
   */
  async function checkLoop(owner: string, id: string, parent: string): Promise<void> {
    const folders = await catalog.folders(owner)
    const tree = folderTree(folders.filter(folder => isLive(folder) || folder.id === id))
    for (let above: string | null = parent; above !== null; above = tree.parentOf(above)) {
      if (above !== id) continue
      throw new StorageError(
        'loop',
        `The folder "${id}" cannot go into itself or into a folder below it.`,
      )
    }
  }

  async function versions(owner: string, id: string): Promise<Version[]> {
    const start = versionsKey(owner, id)
    const keys = await target.list(start)
    return keys.flatMap(key => {
      const at = Number(key.slice(start.length).split('-')[0])
      return Number.isFinite(at) ? [{ at, key }] : []
    })
  }

  /**
   * The time of a save now. A version is never older than the newest one, also when the clock of
   * this process is behind. So a save is the version that the next load gives, and `prune` keeps
   * it.
   */
  async function nextTime(owner: string, id: string): Promise<number> {
    const newest = (await versions(owner, id)).at(-1)
    return Math.max(0, Math.floor(clock()), newest ? newest.at + 1 : 0)
  }

  /**
   * Deletes the versions before the last `keep` ones, and never the version `saved` of this save. A
   * newer version can be of a save that the catalog refuses, and that save deletes it.
   */
  async function prune(owner: string, id: string, saved: string): Promise<void> {
    const old = (await versions(owner, id)).slice(0, -keep).filter(({ key }) => key !== saved)
    // One after the other: the target can be one database connection, in a transaction.
    for (const { key } of old) await target.delete(key)
  }

  /** The bytes of the newest version of the document `id` at the time `at` or before. */
  async function bytesOf(owner: string, id: string, at?: number): Promise<Uint8Array> {
    const found = (await versions(owner, id)).filter(
      version => at === undefined || version.at <= at,
    )
    const version = found.at(-1)
    const bytes = version && (await target.get(version.key))
    if (!bytes) {
      throw new StorageError('not-found', `The entry "${id}" has no version to load.`)
    }
    return bytes
  }

  /** The entry of a change, or an error when a different person purged it before the change. */
  async function changed<E extends Entry>(id: string, change: Promise<E | undefined>): Promise<E> {
    const entry = await change
    if (!entry) throw notFound(id)
    return entry
  }

  return {
    async save(owner, handle, { id, name, folders = [] }) {
      checkIds(owner, id)
      if (name !== undefined) checkName(name)
      const { type, engine, version } = kindOf(handle)
      checkSame(await catalog.entry(owner, id), type, engine)
      for (const folder of folders) await checkFolder(owner, folder)

      const at = await nextTime(owner, id)
      // The time has a fixed length, so the order of the keys is the order of the times.
      const key = `${versionsKey(owner, id)}${String(at).padStart(15, '0')}-${random()}.bin`
      // The version goes first. When the write of the entry fails, no entry names bytes that
      // do not exist.
      await target.put(key, handle.encodeUpdate())
      const entry = await catalog.save(owner, {
        id,
        name,
        folders: [...folders],
        type,
        engine,
        kindVersion: version,
        savedAt: at,
      })
      if (!entry) {
        // A different person made an entry with this id after the check. This version is not a
        // version of that document, and as the newest one it would stop each load of it.
        await target.delete(key)
        checkSame(await catalog.entry(owner, id), type, engine)
        throw new StorageError('wrong-type', `The catalog refused the entry "${id}".`)
      }
      await prune(owner, id, key)
      return entry
    },

    async load(owner, id, handle, at) {
      const entry = await needDocument(owner, id)
      if (entry.engine !== handle.engine.name) {
        throw new StorageError(
          'wrong-engine',
          `The entry "${id}" is a "${entry.engine}" document. The handle is "${handle.engine.name}".`,
        )
      }
      handle.applyUpdate(await bytesOf(owner, id, at))
      const kind = handle.map(META).get('kind')
      if (kind !== entry.type) {
        throw new StorageError(
          'wrong-type',
          `The stored bytes of "${id}" are a "${String(kind)}", not a "${entry.type}".`,
        )
      }
      return entry
    },

    async read(owner, id, at) {
      const entry = await needDocument(owner, id)
      return { entry, bytes: await bytesOf(owner, id, at) }
    },

    async entry(owner, id) {
      checkIds(owner, id)
      return catalog.entry(owner, id)
    },

    async list(owner, folder = null) {
      checkId('an owner', owner)
      if (folder !== null) checkId('a folder id', folder)
      return (await catalog.list(owner, folder)).sort(byName)
    },

    async unfiled(owner) {
      checkId('an owner', owner)
      return (await catalog.unfiled(owner)).sort(byName)
    },

    async foldersOf(owner, id) {
      await needDocument(owner, id)
      return (await catalog.foldersOf(owner, id)).sort(byName)
    },

    async trash(owner) {
      checkId('an owner', owner)
      return (await catalog.trash(owner)).sort(byName)
    },

    async versions(owner, id) {
      await need(owner, id)
      return versions(owner, id)
    },

    async folder(owner, { id, name, parent = null }) {
      checkIds(owner, id)
      checkName(name)
      const current = await catalog.entry(owner, id)
      if (!current && parent !== null) await checkFolder(owner, parent)
      const entry = current ?? (await catalog.folder(owner, { id, name, parent }))
      if (isFolder(entry)) return entry
      throw new StorageError('wrong-type', `The entry "${id}" is a document, not a folder.`)
    },

    async addToFolder(owner, id, folder) {
      await needDocument(owner, id)
      await checkFolder(owner, folder)
      const entry = await changed(id, catalog.addToFolder(owner, id, folder))
      // A different person purged the folder after the check.
      if (!entry.folders.includes(folder)) throw noFolder(folder)
      return entry
    },

    async removeFromFolder(owner, id, folder) {
      checkId('a folder id', folder)
      await needDocument(owner, id)
      return changed(id, catalog.removeFromFolder(owner, id, folder))
    },

    async move(owner, id, parent) {
      if (!isFolder(await need(owner, id))) {
        throw new StorageError(
          'wrong-type',
          `The entry "${id}" is a document. Use "addToFolder" and "removeFromFolder".`,
        )
      }
      if (parent !== null) {
        await checkFolder(owner, parent)
        await checkLoop(owner, id, parent)
      }
      return changed(id, catalog.move(owner, id, parent))
    },

    async rename(owner, id, name) {
      checkName(name)
      checkIds(owner, id)
      return changed(id, catalog.rename(owner, id, name))
    },

    async remove(owner, id) {
      checkIds(owner, id)
      return changed(id, catalog.remove(owner, id, clock()))
    },

    async restore(owner, id) {
      checkIds(owner, id)
      return changed(id, catalog.restore(owner, id))
    },

    async purge(owner, id) {
      checkIds(owner, id)
      // The versions go before the entry. So when a delete fails, the entry stays, and the person
      // can purge it again. A folder has no versions.
      const entry = await catalog.entry(owner, id)
      if (!entry || !isFolder(entry)) {
        const keys = await target.list(versionsKey(owner, id))
        for (const key of keys) await target.delete(key)
      }
      await catalog.purge(owner, id)
    },
  }
}
