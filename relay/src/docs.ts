// The store of the documents of the relay. The content of a room is not trusted: the store
// refuses a document name that does not match `DOC`, and more documents in a room than the limit.
// `PostgresDocPersistence` limits the size of each document.
import type { DocPersistence } from '@dovetail-ts/server'
import type { PgQueryable } from '@dovetail-ts/server/postgres'
import { roomMark } from './log.ts'
import { Merger } from './merge.ts'
import { DOC } from './rooms.ts'
import type { Rooms } from './rooms.ts'

/** The end of the name of a Loro document of a demo page, for example `board-loro`. */
const LORO = '-loro'

export class LimitedDocs implements DocPersistence {
  /** The documents of each room that this instance saw. */
  readonly #docs = new Map<string, Set<string>>()

  readonly #merger = new Merger()
  /** The documents of each room that did not merge. The relay does not try them again. */
  readonly #unmerged = new Map<string, Set<string>>()
  /** Gets each merge that stopped, for the log. */
  onError: (error: unknown) => void = () => {}

  readonly store: DocPersistence
  readonly db: PgQueryable
  readonly maxDocsPerRoom: number
  readonly rooms: Rooms | undefined

  constructor(store: DocPersistence, db: PgQueryable, maxDocsPerRoom: number, rooms?: Rooms) {
    this.store = store
    this.db = db
    this.maxDocsPerRoom = maxDocsPerRoom
    this.rooms = rooms
  }

  /** The rooms that this instance keeps in memory. */
  get size(): number {
    return this.#docs.size
  }

  /** Forgets the documents of `room` in memory, when it has no members on this instance. */
  forget(room: string): void {
    this.#docs.delete(room)
    this.#unmerged.delete(room)
  }

  async append(room: string, doc: string, update: string): Promise<void> {
    if (!DOC.test(doc)) throw new Error(`The relay refuses the document name "${doc}".`)
    const docs = this.#docs.get(room) ?? new Set<string>()
    this.#docs.set(room, docs)
    // A new document: count the documents of the room in the database, for all the instances.
    if (!docs.has(doc)) {
      const { rows } = await this.db.query<{ doc: string }>(
        'select doc from dovetail_docs where room = $1',
        [room],
      )
      const stored = new Set(rows.map(row => row.doc))
      if (!stored.has(doc) && stored.size >= this.maxDocsPerRoom) {
        throw new Error(`A room of the relay keeps ${this.maxDocsPerRoom} documents.`)
      }
    }
    await this.store.append(room, doc, update)
    docs.add(doc)
  }

  /** A doc sync reads here: an old room (24 hours) gives nothing. */
  async load(room: string, doc: string): Promise<string[]> {
    if (!DOC.test(doc)) return []
    if (this.rooms && !(await this.rooms.allow(room))) return []
    const updates = await this.store.load(room, doc)
    return doc.endsWith(LORO) ? updates : this.#merged(room, doc, updates)
  }

  /**
   * The updates as one update, so a person who opens the document gets one message, and not one for
   * each edit. A document that does not merge, or that comes during a merge, stays as it is.
   */
  async #merged(room: string, doc: string, updates: string[]): Promise<string[]> {
    const unmerged = this.#unmerged.get(room) ?? new Set<string>()
    if (updates.length < 2 || unmerged.has(doc) || this.#merger.busy) return updates
    const update = await this.#merger.merge(updates).catch((cause: unknown) => {
      this.onError(new Error(`A document of the room ${roomMark(room)} did not merge.`, { cause }))
    })
    if (update) return [update]
    this.#unmerged.set(room, unmerged.add(doc))
    return updates
  }
}
