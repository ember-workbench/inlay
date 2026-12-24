// The catalog (ADR 0008): the owner, the folders, the versions and the trash, on top of a
// `BlobTarget`. An entry is a document or a folder. Its keys are:
//
//   <owner>/e/<id>/meta.json              the entry, as JSON
//   <owner>/e/<id>/v/<time>-<random>.bin  one version of a document
//
// The owner is the first part of each key, and an owner and an id have no "/". So an operation
// of one owner never reads or writes a key of a different owner.
import { KINDS, MemoryMap, META, rankBetween, Records } from '@inlay-ts/core'
import type { Kind, KindHandle } from '@inlay-ts/core'
import type { BlobTarget } from './target'

/** The parts of a Dovetail `DocHandle` that the storage uses. A `DocHandle` fits it. */
export interface StorableHandle extends KindHandle {
  /** The full state of the document. */
  encodeUpdate(): Uint8Array
  applyUpdate(update: Uint8Array, origin?: unknown): void
}

/** A document or a folder of an owner. */
export interface Entry {
  id: string
  name: string
  /** The id of the folder of the entry, or null for the root. */
  parent: string | null
  /** `folder`, or the kind of the document. */
  type: 'folder' | Kind
  /** The engine of the document. The bytes of one engine do not load into a different one. */
  engine?: string
  /** The version of the data model of the kind (`KIND_VERSION` at the save). */
  kindVersion?: number
  /** The time of the last save, in ms. */
  savedAt?: number
  /** The time when the entry went into the trash, in ms. Absent for a live entry. */
  deletedAt?: number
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
  /** The time now, in ms. The default is `Date.now`. */
  clock?: () => number
  /** A short random text of a-z and 0-9, for the key of a version. */
  random?: () => string
  /** The number of versions that a document keeps. The default is 20. */
  keep?: number
}

/** The place of a saved document. Without a name or a parent, an entry keeps its own. */
export interface SaveOptions {
  id: string
  name?: string
  parent?: string | null
}

export interface Storage {
  /** Writes one version of the document of `handle`, and makes or updates its entry. */
  save(owner: string, handle: StorableHandle, options: SaveOptions): Promise<Entry>
  /**
   * Applies a version to `handle`: the newest one, or the newest one at the time `at` or before.
   * Give a new handle of the engine of the entry, because an update merges into a document.
   */
  load(owner: string, id: string, handle: StorableHandle, at?: number): Promise<Entry>
  /** The entry `id`, in the trash or not, or undefined. */
  entry(owner: string, id: string): Promise<Entry | undefined>
  /** The live entries of one folder (null: the root), by name, then by id. */
  list(owner: string, parent?: string | null): Promise<Entry[]>
  /** The entries in the trash, by name, then by id. */
  trash(owner: string): Promise<Entry[]>
  /** The versions of a document, the oldest first. */
  versions(owner: string, id: string): Promise<Version[]>
  /** Makes a folder. For a folder that exists, it changes nothing and gives that folder. */
  folder(
    owner: string,
    folder: { id: string; name: string; parent?: string | null },
  ): Promise<Entry>
  move(owner: string, id: string, parent: string | null): Promise<Entry>
  rename(owner: string, id: string, name: string): Promise<Entry>
  /** Puts the entry into the trash. Its versions stay. */
  remove(owner: string, id: string): Promise<Entry>
  /** Takes the entry out of the trash. */
  restore(owner: string, id: string): Promise<Entry>
  /** Deletes the entry, each entry below it, and their versions. This has no undo. */
  purge(owner: string, id: string): Promise<void>
}

const ID = /^[a-z0-9-]{1,64}$/
const KEEP = 20
/** A rank for each entry: the tree rule of `Records` needs one, and the storage sorts by name. */
const RANK = rankBetween(undefined, undefined)

const encoder = new TextEncoder()
const decoder = new TextDecoder()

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

const isKind = (value: unknown): value is Kind => (KINDS as readonly unknown[]).includes(value)
const optionalNumber = (value: unknown): value is number | undefined =>
  value === undefined || (typeof value === 'number' && Number.isFinite(value))

const optionalText = (value: unknown): value is string | undefined =>
  value === undefined || typeof value === 'string'

/** The value of a JSON text, or undefined for bytes that are not JSON. */
function parseJson(bytes: Uint8Array): unknown {
  try {
    return JSON.parse(decoder.decode(bytes))
  } catch {
    return undefined
  }
}

/** True when each field of `value` has the type of the field of an `Entry`. */
function isEntry(value: { [field in keyof Entry]?: unknown }): value is Entry {
  const { name, parent, type, engine, kindVersion, savedAt, deletedAt } = value
  return (
    typeof name === 'string' &&
    (parent === null || typeof parent === 'string') &&
    (type === 'folder' || isKind(type)) &&
    optionalText(engine) &&
    [kindVersion, savedAt, deletedAt].every(optionalNumber)
  )
}

/** The entry in the bytes of a `meta.json`, or undefined when they are not the entry `id`. */
function parseEntry(id: string, bytes: Uint8Array | undefined): Entry | undefined {
  if (!bytes) return undefined
  const value = parseJson(bytes)
  if (typeof value !== 'object' || value === null) return undefined
  if ((value as Partial<Entry>).id !== id || !isEntry(value)) return undefined
  const { name, parent, type, engine, kindVersion, savedAt, deletedAt } = value
  // `JSON.stringify` leaves out the fields that are undefined.
  return JSON.parse(
    JSON.stringify({ id, name, parent, type, engine, kindVersion, savedAt, deletedAt }),
  ) as Entry
}

const byName = (a: Entry, b: Entry): number =>
  a.name < b.name ? -1 : a.name > b.name ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0

/** Throws when a document of the kind `kind` and the engine `engine` cannot go into `current`. */
function checkSame(current: Entry | undefined, kind: Kind, engine: string): void {
  if (!current) return
  if (current.type !== kind) {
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

/** The entry of a save: a name or a parent that the save does not give stays as it is. */
function savedEntry(
  { id, name, parent }: SaveOptions,
  current: Entry | undefined,
  saved: { type: Kind; engine: string; version: unknown; at: number },
): Entry {
  const { type, engine, version, at } = saved
  return {
    id,
    name: name ?? current?.name ?? id,
    parent: parent === undefined ? (current?.parent ?? null) : parent,
    type,
    engine,
    ...(typeof version === 'number' ? { kindVersion: version } : {}),
    savedAt: at,
    ...(current?.deletedAt === undefined ? {} : { deletedAt: current.deletedAt }),
  }
}

/** A catalog of documents and folders on `target`. */
export function createStorage(target: BlobTarget, options: StorageOptions = {}): Storage {
  const clock = options.clock ?? Date.now
  const random = options.random ?? (() => crypto.randomUUID().slice(0, 8))
  const keep = Math.max(1, Math.floor(options.keep ?? KEEP))

  const prefix = (owner: string, id: string) => `${owner}/e/${id}/`
  const metaKey = (owner: string, id: string) => `${prefix(owner, id)}meta.json`

  const read = async (owner: string, id: string): Promise<Entry | undefined> =>
    parseEntry(id, await target.get(metaKey(owner, id)))

  async function need(owner: string, id: string): Promise<Entry> {
    checkId('an owner', owner)
    checkId('an entry id', id)
    const entry = await read(owner, id)
    if (!entry) throw notFound(id)
    return entry
  }

  async function write(owner: string, entry: Entry): Promise<Entry> {
    await target.put(metaKey(owner, entry.id), encoder.encode(JSON.stringify(entry)))
    return entry
  }

  /** Throws when `parent` is not null and not a folder of the owner. */
  async function checkParent(owner: string, parent: string | null): Promise<void> {
    if (parent === null) return
    checkId('a folder id', parent)
    const folder = await read(owner, parent)
    if (!folder) throw new StorageError('not-found', `The owner has no folder "${parent}".`)
    if (folder.type !== 'folder') {
      throw new StorageError('wrong-type', `The entry "${parent}" is not a folder.`)
    }
  }

  // shortcut: one read for each entry of the owner, which is slow for thousands of entries.
  // When an owner has that many, give the target an optional index (ADR 0008, Consequences).
  async function all(owner: string): Promise<Entry[]> {
    checkId('an owner', owner)
    const keys = (await target.list(`${owner}/e/`)).filter(key => key.endsWith('/meta.json'))
    const entries = await Promise.all(
      keys.map(async key => parseEntry(key.split('/')[2]!, await target.get(key))),
    )
    return entries.filter(entry => entry !== undefined)
  }

  /** The tree of the entries, with the read rule of ADR 0001 (an orphan, a parent loop). */
  function tree(entries: Entry[]): Records {
    const map = new MemoryMap()
    for (const { id, parent } of entries) map.set(id, { id, rank: RANK, parent })
    return new Records(map)
  }

  async function versions(owner: string, id: string): Promise<Version[]> {
    const start = `${prefix(owner, id)}v/`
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

  /** Deletes the versions before the last `keep` ones. */
  async function prune(owner: string, id: string): Promise<void> {
    const old = (await versions(owner, id)).slice(0, -keep)
    await Promise.all(old.map(({ key }) => target.delete(key)))
  }

  const patch = async (owner: string, id: string, change: (entry: Entry) => Entry) =>
    write(owner, change(await need(owner, id)))

  return {
    async save(owner, handle, { id, name, parent }) {
      checkId('an owner', owner)
      checkId('an entry id', id)
      if (name !== undefined) checkName(name)
      const kind = handle.map(META).get('kind')
      if (!isKind(kind)) {
        throw new StorageError('no-kind', 'The document has no kind. Make it with `createDoc`.')
      }
      const current = await read(owner, id)
      checkSame(current, kind, handle.engine.name)
      if (parent !== undefined) await checkParent(owner, parent)

      const at = await nextTime(owner, id)
      // The time has a fixed length, so the order of the keys is the order of the times.
      const stamp = String(at).padStart(15, '0')
      // The version goes first. When the write of the entry fails, no entry names bytes that
      // do not exist.
      await target.put(`${prefix(owner, id)}v/${stamp}-${random()}.bin`, handle.encodeUpdate())
      const version = handle.map(META).get('version')
      const saved = { type: kind, engine: handle.engine.name, version, at }
      const entry = await write(owner, savedEntry({ id, name, parent }, current, saved))
      await prune(owner, id)
      return entry
    },

    async load(owner, id, handle, at) {
      const entry = await need(owner, id)
      if (entry.type === 'folder') {
        throw new StorageError('wrong-type', `The entry "${id}" is a folder, not a document.`)
      }
      if (entry.engine !== handle.engine.name) {
        throw new StorageError(
          'wrong-engine',
          `The entry "${id}" is a "${entry.engine}" document. The handle is "${handle.engine.name}".`,
        )
      }
      const found = (await versions(owner, id)).filter(
        version => at === undefined || version.at <= at,
      )
      const version = found.at(-1)
      const bytes = version && (await target.get(version.key))
      if (!bytes) {
        throw new StorageError('not-found', `The entry "${id}" has no version to load.`)
      }
      handle.applyUpdate(bytes)
      const kind = handle.map(META).get('kind')
      if (kind !== entry.type) {
        throw new StorageError(
          'wrong-type',
          `The stored bytes of "${id}" are a "${String(kind)}", not a "${entry.type}".`,
        )
      }
      return entry
    },

    async entry(owner, id) {
      checkId('an owner', owner)
      checkId('an entry id', id)
      return read(owner, id)
    },

    async list(owner, parent = null) {
      const entries = await all(owner)
      const byId = new Map(entries.map(entry => [entry.id, entry]))
      return tree(entries)
        .children(parent)
        .map(record => byId.get(record.id)!)
        .filter(entry => entry.deletedAt === undefined)
        .sort(byName)
    },

    async trash(owner) {
      return (await all(owner)).filter(entry => entry.deletedAt !== undefined).sort(byName)
    },

    async versions(owner, id) {
      await need(owner, id)
      return versions(owner, id)
    },

    async folder(owner, { id, name, parent = null }) {
      checkId('an owner', owner)
      checkId('an entry id', id)
      checkName(name)
      const current = await read(owner, id)
      if (current?.type === 'folder') return current
      if (current) {
        throw new StorageError('wrong-type', `The entry "${id}" is a document, not a folder.`)
      }
      await checkParent(owner, parent)
      return write(owner, { id, name, parent, type: 'folder' })
    },

    async move(owner, id, parent) {
      const entry = await need(owner, id)
      await checkParent(owner, parent)
      if (entry.type === 'folder' && parent !== null) {
        const parents = tree(await all(owner))
        for (let above: string | null = parent; above !== null; above = parents.parentOf(above)) {
          if (above === id) {
            throw new StorageError(
              'loop',
              `The folder "${id}" cannot go into itself or into a folder below it.`,
            )
          }
        }
      }
      return write(owner, { ...entry, parent })
    },

    async rename(owner, id, name) {
      checkName(name)
      return patch(owner, id, entry => ({ ...entry, name }))
    },

    remove: (owner, id) =>
      patch(owner, id, entry => ({ ...entry, deletedAt: entry.deletedAt ?? clock() })),

    restore: (owner, id) => patch(owner, id, ({ deletedAt: _deletedAt, ...entry }) => entry),

    async purge(owner, id) {
      checkId('an entry id', id)
      const entries = tree(await all(owner))
      const ids = [id]
      for (const next of ids) ids.push(...entries.children(next).map(record => record.id))
      // The deepest entry goes first, and the versions of an entry go before the entry. So when
      // a delete fails, each entry that stays still has its folder and its versions.
      for (const each of ids.reverse()) {
        const keys = await target.list(prefix(owner, each))
        const meta = metaKey(owner, each)
        await Promise.all(keys.filter(key => key !== meta).map(key => target.delete(key)))
        await target.delete(meta)
      }
    },
  }
}
