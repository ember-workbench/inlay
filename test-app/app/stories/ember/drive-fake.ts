// A drive in memory, for the stories and the tests of `<Inlay::Drive>`. It keeps the rules that
// the screen shows: a document in folders, a trash, and a name that is not blank.
import type { Kind } from '@inlay-ts/core'
import type { DriveDocument, DriveEntry, DriveFolder, DriveSource } from '@inlay-ts/ember'

/** The kinds that the host of the samples can open. */
export const KINDS: Kind[] = ['whiteboard', 'board', 'sheet']

const isFolder = (entry: DriveEntry): entry is DriveFolder => entry.type === 'folder'

export class MemoryDrive implements DriveSource {
  /** The next request fails with this code. */
  failNext: string | undefined
  #entries = new Map<string, DriveEntry>()
  #next = 1

  constructor(entries: DriveEntry[] = []) {
    for (const entry of entries) this.#entries.set(entry.id, entry)
  }

  list = (folder: string | null = null) =>
    this.#answer(() =>
      this.#live(entry =>
        isFolder(entry)
          ? entry.parent === folder
          : folder !== null && entry.folders.includes(folder),
      ),
    )

  unfiled = () =>
    this.#answer(() =>
      this.#live((entry): entry is DriveDocument => !isFolder(entry) && entry.folders.length === 0),
    )

  trash = () =>
    this.#answer(() => [...this.#entries.values()].filter(entry => entry.deletedAt !== undefined))

  newDocument = (name: string, type: Kind, folder: string | null = null) =>
    this.#answer(() =>
      this.#keep<DriveDocument>({
        id: `new-${this.#next++}`,
        name: this.#name(name),
        type,
        folders: folder === null ? [] : [folder],
        savedAt: Date.parse('2027-01-14T12:00:00Z'),
      }),
    )

  newFolder = (name: string, parent: string | null = null) =>
    this.#answer(() =>
      this.#keep<DriveFolder>({
        id: `new-${this.#next++}`,
        name: this.#name(name),
        type: 'folder',
        parent,
      }),
    )

  rename = (id: string, name: string) =>
    this.#answer(() => this.#keep({ ...this.#need(id), name: this.#name(name) }))

  remove = (id: string) => this.#answer(() => this.#keep({ ...this.#need(id), deletedAt: 1 }))

  restore = (id: string) =>
    this.#answer(() => {
      const { deletedAt: _deletedAt, ...entry } = this.#need(id)
      return this.#keep(entry as DriveEntry)
    })

  purge = (id: string) => this.#answer(() => void this.#entries.delete(id))

  #answer<T>(work: () => T): Promise<T> {
    const code = this.failNext
    this.failNext = undefined
    return new Promise((resolve, reject) => {
      try {
        if (code !== undefined) throw Object.assign(new Error(code), { code })
        resolve(work())
      } catch (error) {
        reject(error as Error)
      }
    })
  }

  #live<E extends DriveEntry>(keep: (entry: DriveEntry) => entry is E): E[]
  #live(keep: (entry: DriveEntry) => boolean): DriveEntry[]
  #live(keep: (entry: DriveEntry) => boolean): DriveEntry[] {
    return [...this.#entries.values()].filter(entry => entry.deletedAt === undefined && keep(entry))
  }

  #keep<E extends DriveEntry>(entry: E): E {
    this.#entries.set(entry.id, entry)
    return entry
  }

  #need(id: string): DriveEntry {
    const entry = this.#entries.get(id)
    if (!entry) throw Object.assign(new Error('not-found'), { code: 'not-found' })
    return entry
  }

  #name(name: string): string {
    if (name.trim() === '') throw Object.assign(new Error('bad-name'), { code: 'bad-name' })
    return name
  }
}

const savedAt = Date.parse('2027-01-13T15:30:00Z')

/** Two folders, one inside the other, and three documents. One document is in a folder. */
export const sampleDrive = () =>
  new MemoryDrive([
    { id: 'offsite', name: 'Offsite', type: 'folder', parent: null },
    { id: 'day-two', name: 'Day two', type: 'folder', parent: 'offsite' },
    { id: 'ideas', name: 'Ideas', type: 'whiteboard', folders: ['offsite'], savedAt },
    { id: 'plan', name: 'The plan 会议', type: 'board', folders: [], savedAt },
    { id: 'budget', name: 'Budget', type: 'sheet', folders: [], savedAt },
  ])
