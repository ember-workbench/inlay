// The archive of a meeting room (ADR 0009, D5). Before the purge deletes the documents of a room,
// the relay saves its meeting and the documents of the meeting into `@inlay-ts/storage`. The
// owner is the id of the room, which the relay serves: a client never names it. A person with
// the link of the room can already read these documents live, so the archive adds no reader.
import type { PgQueryable } from '@dovetail-ts/server/postgres'
import { PostgresDocPersistence } from '@dovetail-ts/server/postgres'
import { yjsEngine } from '@dovetail-ts/crdt-yjs'
import { archiveMeeting, createStorage } from '@inlay-ts/storage'
import type { MeetingArchive, Storage } from '@inlay-ts/storage'
import { PostgresTarget, migrateStorage } from '@inlay-ts/storage/postgres'

type YjsHandle = ReturnType<ReturnType<typeof yjsEngine>['create']>

/** The document of the meet page that holds the meeting. */
export const MEETING_DOC = 'meeting'

/** The bytes of the archive of one room: 5 MB (ADR 0009). */
export const MAX_ROOM_BYTES = 5 * 1024 * 1024

const PREFIX = 'inlay-demo:'

/** The owner of the archive of `room`: the id after `inlay-demo:`. It matches `checkId`. */
export function ownerOf(room: string): string {
  return room.slice(PREFIX.length)
}

export interface RoomArchiveOptions {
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
  readonly db: PgQueryable
  readonly target: PostgresTarget
  readonly storage: Storage
  readonly docs: PostgresDocPersistence
  readonly maxBytes: number
  readonly maxRoomBytes: number
  readonly retentionMs: number
  readonly log: (line: string) => void
  readonly engine = yjsEngine()

  constructor(db: PgQueryable, options: RoomArchiveOptions) {
    this.db = db
    this.target = new PostgresTarget(db)
    this.storage = createStorage(this.target, options.now ? { clock: options.now } : {})
    this.docs = new PostgresDocPersistence(db)
    this.maxBytes = options.maxBytes
    this.maxRoomBytes = options.maxRoomBytes ?? MAX_ROOM_BYTES
    this.retentionMs = options.retentionMs
    this.log = options.log ?? (line => console.warn(line))
  }

  /** Makes the table of the archives when it is not there. */
  async migrate(): Promise<void> {
    await migrateStorage(this.db)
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
      if ((await this.#bytes()) >= this.maxBytes) {
        this.log(`The archives are at their limit of ${this.maxBytes} bytes: ${room} is not kept.`)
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
        this.log(`${room}: ${doc} is not kept. ${reason}`)
      }
      return archive
    } finally {
      for (const handle of handles) handle.destroy()
    }
  }

  /**
   * Deletes the archives of `rooms` in one statement: the daily purge can end many rooms. A key of
   * `@inlay-ts/storage` starts with the owner and a slash (ADR 0008).
   */
  async remove(rooms: readonly string[]): Promise<void> {
    if (rooms.length === 0) return
    await this.db.query(
      "delete from inlay_storage_blobs where split_part(key, '/', 1) = any($1::text[])",
      [rooms.map(ownerOf)],
    )
  }

  /** The Yjs meeting of `room`, or undefined when the room has none that the relay can read. */
  async #meeting(room: string, open: (doc: string) => Promise<YjsHandle | undefined>) {
    let meeting: YjsHandle | undefined
    try {
      meeting = await open(MEETING_DOC)
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      this.log(`${room}: the meeting is not a Yjs document, and it is not kept. ${message}`)
      return undefined
    }
    // The key of the kind in `inlay:meta` of `@inlay-ts/core` (META).
    if (meeting && meeting.map('inlay:meta').get('kind') !== 'meeting') {
      this.log(`${room}: the document meeting is not a meeting, and it is not kept.`)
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

  async #bytes(): Promise<number> {
    const { rows } = await this.db.query<{ n: string | number | null }>(
      'select coalesce(sum(octet_length(bytes)), 0) as n from inlay_storage_blobs',
    )
    return Number(rows[0]?.n ?? 0)
  }
}
