// The archive of a meeting room (ADR 0009, D5). Before the purge deletes the documents of a room,
// the relay saves its meeting and the documents of the meeting into `@inlay-ts/storage`. The
// owner is the id of the room, which the relay serves: a client never names it. A person with
// the link of the room can already read these documents live, so the archive adds no reader.
import type { PgQueryable } from '@dovetail-ts/server/postgres'
import { PostgresDocPersistence } from '@dovetail-ts/server/postgres'
import { yjsEngine } from '@dovetail-ts/crdt-yjs'
import { archiveMeeting, createStorage } from '@inlay-ts/storage'
import type { MeetingArchive, Storage } from '@inlay-ts/storage'
import { postgresStore } from './archive-store.ts'
import type { ArchiveStore } from './archive-store.ts'
import { copyOf, roomMark, textOf } from './log.ts'

type YjsHandle = ReturnType<ReturnType<typeof yjsEngine>['create']>

/** The document of the meet page that holds the meeting. */
export const MEETING_DOC = 'meeting'

/** The bytes of the archive of one room: 5 MB (ADR 0009). */
export const MAX_ROOM_BYTES = 5 * 1024 * 1024

/** The characters of a line in the log. */
const MAX_LINE = 300

const PREFIX = 'inlay-demo:'

/** The owner of the archive of `room`: the id after `inlay-demo:`. It matches `checkId`. */
export function ownerOf(room: string): string {
  return room.slice(PREFIX.length)
}

/** `text` with the mark of each of `rooms` in place of its id. */
function markRooms(text: string, rooms: readonly string[]): string {
  // The longest id first: an id can be the start of a different id.
  return rooms
    .toSorted((a, b) => b.length - a.length)
    .reduce((marked, room) => marked.replaceAll(ownerOf(room), () => roomMark(room)), text)
}

export interface RoomArchiveOptions {
  /** The place of the archives. The default is the table of `@inlay-ts/storage` in `db`. */
  store?: ArchiveStore
  /** The bytes of all archives together (`INLAY_ARCHIVE_MAX_BYTES`). */
  maxBytes: number
  /** The bytes of the archive of one room. `MAX_ROOM_BYTES` without it. */
  maxRoomBytes?: number
  /** The time that an archive stays after its room ends (`INLAY_ARCHIVE_RETENTION_DAYS`). */
  retentionMs: number
  /** Gets each line about a skipped archive or document. Default: `console.warn`. */
  log?: (line: string) => void
  now?: () => number
}

export class RoomArchive {
  readonly store: ArchiveStore
  readonly storage: Storage
  readonly docs: PostgresDocPersistence
  readonly maxBytes: number
  readonly maxRoomBytes: number
  readonly retentionMs: number
  readonly log: (line: string) => void
  readonly engine = yjsEngine()

  constructor(db: PgQueryable, options: RoomArchiveOptions) {
    this.store = options.store ?? postgresStore(db)
    this.storage = createStorage(this.store.target, options.now ? { clock: options.now } : {})
    this.docs = new PostgresDocPersistence(db)
    this.maxBytes = options.maxBytes
    this.maxRoomBytes = options.maxRoomBytes ?? MAX_ROOM_BYTES
    this.retentionMs = options.retentionMs
    this.log = options.log ?? (line => console.warn(line))
  }

  /** Logs `text` as one line of `MAX_LINE` characters or fewer, with the mark of `room`. */
  logRoom(room: string, text: string): void {
    const line = `Room ${roomMark(room)}: ${markRooms(text, [room])}`
    this.log(line.replace(/[\s\p{Cc}]+/gu, ' ').slice(0, MAX_LINE))
  }

  /** Makes the tables of the archives when they are not there. */
  async migrate(): Promise<void> {
    await this.store.migrate()
  }

  /**
   * Saves the meeting of `room` and its documents. Null when the room has no meeting, or when
   * all archives are at their limit. A client writes the bytes of the room, so a `meeting` that
   * is not a Yjs meeting (bad bytes, Loro, another kind) counts as no meeting: the purge then
   * deletes it. Throws only when the storage fails: the caller then keeps the documents of the
   * room for the next purge.
   */
  async archive(room: string): Promise<MeetingArchive | null> {
    // Each Yjs handle has an awareness with a timer, so each one is destroyed at the end.
    const handles: YjsHandle[] = []
    const open = async (doc: string) => {
      const handle = await this.#handle(room, doc)
      if (handle) handles.push(handle)
      return handle
    }
    try {
      const meeting = await this.#meeting(room, open)
      if (!meeting) return null
      if ((await this.store.bytes()) >= this.maxBytes) {
        this.logRoom(room, `not kept. The archives are at their limit of ${this.maxBytes} bytes.`)
        return null
      }
      let bytes = meeting.encodeUpdate().byteLength
      const archive = await archiveMeeting(this.storage, ownerOf(room), meeting, {
        id: MEETING_DOC,
        open: async doc => {
          const handle = await open(doc)
          if (!handle) return undefined
          bytes += handle.encodeUpdate().byteLength
          if (bytes > this.maxRoomBytes) {
            throw new Error(`The archive of a room keeps ${this.maxRoomBytes} bytes.`)
          }
          return handle
        },
      })
      for (const { doc, reason } of archive.skipped) {
        this.logRoom(room, `${doc} is not kept. ${reason}`)
      }
      return archive
    } finally {
      for (const handle of handles) handle.destroy()
    }
  }

  /** Deletes the archives of `rooms`. The daily purge can end many rooms. */
  async remove(rooms: readonly string[]): Promise<void> {
    if (rooms.length === 0) return
    try {
      await this.store.remove(rooms.map(ownerOf))
    } catch (error) {
      // An error has the mark of a room too, as a line of the log has.
      throw copyOf(error, text => markRooms(text, rooms))
    }
  }

  /** The Yjs meeting of `room`, or undefined when the room has none that the relay can read. */
  async #meeting(room: string, open: (doc: string) => Promise<YjsHandle | undefined>) {
    let meeting: YjsHandle | undefined
    try {
      meeting = await open(MEETING_DOC)
    } catch (error) {
      this.logRoom(room, `the meeting is not a Yjs document, and it is not kept. ${textOf(error)}`)
      return undefined
    }
    // The key of the kind in `inlay:meta` of `@inlay-ts/core` (META).
    if (meeting && meeting.map('inlay:meta').get('kind') !== 'meeting') {
      this.logRoom(room, 'the document meeting is not a meeting, and it is not kept.')
      return undefined
    }
    return meeting
  }

  /** The document `doc` of `room` from its stored updates, or undefined when it has none. */
  async #handle(room: string, doc: string): Promise<YjsHandle | undefined> {
    const updates = await this.docs.load(room, doc)
    if (updates.length === 0) return undefined
    const handle = this.engine.create()
    try {
      for (const update of updates) handle.applyUpdate(Buffer.from(update, 'base64'))
    } catch (error) {
      handle.destroy()
      throw error
    }
    return handle
  }
}
