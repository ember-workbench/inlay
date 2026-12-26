// The rooms of the demo relay (ADR 0003). A room is anonymous: its name has a random id that the
// page makes. The relay keeps the time of the first join of each room, refuses the room after
// 24 hours, and purges its documents.
import type { PgQueryable } from '@dovetail-ts/server/postgres'
import type { RoomArchive } from './archive.ts'

/** The names of the rooms that the relay accepts. */
export const ROOM = /^inlay-demo:[a-z0-9-]{8,64}$/

/** The names of the documents in a room, for example `board-yjs`. */
export const DOC = /^[a-z0-9-]{1,40}$/

/** The time limit of a room, in ms: 24 hours. */
export const ROOM_LIFETIME_MS = 24 * 60 * 60 * 1000

/** The time after which the purge deletes the row of a room, in ms: 48 hours. */
export const ROOM_ROW_LIFETIME_MS = 2 * ROOM_LIFETIME_MS

/** The new rooms of 24 hours, for all the instances together. */
export const MAX_ROOMS = 10_000

/** The table of the rooms. The Dovetail tables come from `migrate` of `@dovetail-ts/server`. */
export const ROOMS_SCHEMA = [
  `create table if not exists inlay_relay_rooms (
    room text primary key,
    created_at timestamptz not null default now()
  )`,
  'create index if not exists inlay_relay_rooms_created on inlay_relay_rooms (created_at)',
  // A room with a share code of a meeting stays open until a day after the meeting (codes.ts).
  'alter table inlay_relay_rooms add column if not exists keep_until timestamptz',
]

/**
 * The rooms whose row can go: they are older than $1 and have no documents. Documents that are
 * still there wait for an archive that failed. Without the row, no purge finds them, and a client
 * can open the room again.
 */
const ENDED = `coalesce(keep_until, created_at) <= $1 and created_at <= $1
  and not exists (select 1 from dovetail_docs d where d.room = inlay_relay_rooms.room)`

export class Rooms {
  /** The time of the first join of each room that this instance saw, in ms. */
  readonly #created = new Map<string, number>()
  /** The end of each room that has a share code of a meeting, in ms. */
  readonly #keepUntil = new Map<string, number>()
  /** The old rooms that this instance purged. */
  readonly #purged = new Set<string>()

  /** The members of each room on this instance. */
  readonly #members = new Map<string, number>()

  readonly db: PgQueryable
  readonly now: () => number
  readonly maxRooms: number
  /** The archive of the meeting rooms (ADR 0009). Without it, the purge keeps nothing. */
  readonly archive: RoomArchive | undefined

  constructor(
    db: PgQueryable,
    now: () => number = Date.now,
    options: { maxRooms?: number; archive?: RoomArchive } = {},
  ) {
    this.db = db
    this.now = now
    this.maxRooms = options.maxRooms ?? MAX_ROOMS
    this.archive = options.archive
  }

  /**
   * The time after which the purge deletes the row of a room: 48 hours, or the end of the room
   * and the retention time of its archive. The row keeps the name refused, so a room name cannot
   * come back into an old archive.
   */
  get rowLifetime(): number {
    const archived = ROOM_LIFETIME_MS + (this.archive?.retentionMs ?? 0)
    return Math.max(ROOM_ROW_LIFETIME_MS, archived)
  }

  /** The rooms that this instance keeps in memory. */
  get size(): number {
    return this.#created.size
  }

  /** A member joins `room` on this instance. */
  enter(room: string): void {
    this.#members.set(room, (this.#members.get(room) ?? 0) + 1)
  }

  /** A member of `room` goes. After the last one, the instance forgets the room: true. */
  leave(room: string): boolean {
    const members = (this.#members.get(room) ?? 1) - 1
    if (members > 0) {
      this.#members.set(room, members)
      return false
    }
    this.#members.delete(room)
    this.#created.delete(room)
    this.#keepUntil.delete(room)
    this.#purged.delete(room)
    return true
  }

  /** Makes the table of the rooms when it is not there. */
  async migrate(): Promise<void> {
    for (const statement of ROOMS_SCHEMA) await this.db.query(statement)
  }

  /**
   * True when a client can join or write the room `room`: the name matches `ROOM`, and the room
   * is younger than 24 hours. The first join keeps the time. The relay calls it for each join and
   * each write, so it reads the database once for each room. An old room is purged.
   */
  async allow(room: string): Promise<boolean> {
    if (!ROOM.test(room)) return false
    const created = this.#created.get(room) ?? (await this.#open(room))
    if (created === undefined) return false
    if (this.#isOpen(room, created)) return true
    if (this.#purged.has(room)) return false
    // The room can have a share code since this instance read its row.
    await this.#readEnd(room)
    if (this.#isOpen(room, created)) return true
    if (!this.#purged.has(room)) {
      this.#purged.add(room)
      await this.purge(room)
    }
    return false
  }

  /** True before the 24 hours of the room and the end of its share code. */
  #isOpen(room: string, created: number): boolean {
    if (this.now() - created < ROOM_LIFETIME_MS) return true
    return this.now() < (this.#keepUntil.get(room) ?? 0)
  }

  /** The time of the first join of `room`, from its row or a new row. Undefined: no more rooms. */
  async #open(room: string): Promise<number | undefined> {
    // A new row only when the rooms of the last 24 hours are under the limit. The count is in
    // the same statement, so all the instances share it.
    const { rows } = await this.db.query<{
      created_at: Date | string
      keep_until: Date | string | null
    }>(
      `with inserted as (
         insert into inlay_relay_rooms (room, created_at)
         select $1, $2
         where (select count(*) from inlay_relay_rooms where created_at > $3) < $4
         on conflict (room) do nothing
         returning created_at, keep_until
       )
       select created_at, keep_until from inserted
       union all
       select created_at, keep_until from inlay_relay_rooms where room = $1`,
      [
        room,
        new Date(this.now()).toISOString(),
        new Date(this.now() - ROOM_LIFETIME_MS).toISOString(),
        this.maxRooms,
      ],
    )
    if (!rows[0]) return undefined
    const created = new Date(rows[0].created_at).getTime()
    this.#created.set(room, created)
    if (rows[0].keep_until) this.#keepUntil.set(room, new Date(rows[0].keep_until).getTime())
    return created
  }

  /** Reads the end of `room` that its share code gives. */
  async #readEnd(room: string): Promise<void> {
    const { rows } = await this.db.query<{ keep_until: Date | string | null }>(
      'select keep_until from inlay_relay_rooms where room = $1',
      [room],
    )
    const end = rows[0]?.keep_until
    if (end) this.#keepUntil.set(room, new Date(end).getTime())
  }

  /**
   * Deletes the documents of each room that is older than 24 hours, and the archive and the row
   * of each room that is older than `rowLifetime` and has no documents. Gives the count of rooms.
   */
  async purgeOld(): Promise<number> {
    const before = new Date(this.now() - ROOM_LIFETIME_MS).toISOString()
    const { rows } = await this.db.query<{ room: string }>(
      `select distinct d.room from dovetail_docs d
       join inlay_relay_rooms r on r.room = d.room
       where r.created_at <= $1 and (r.keep_until is null or r.keep_until <= $2)`,
      [before, new Date(this.now()).toISOString()],
    )
    for (const { room } of rows) await this.purge(room)
    const old = new Date(this.now() - this.rowLifetime).toISOString()
    if (this.archive) {
      const { rows: ended } = await this.db.query<{ room: string }>(
        `select room from inlay_relay_rooms where ${ENDED}`,
        [old],
      )
      await this.archive.remove(ended.map(({ room }) => room))
    }
    await this.db.query(`delete from inlay_relay_rooms where ${ENDED}`, [old])
    return rows.length
  }

  /**
   * Archives the meeting of `room`, then deletes its documents. The row of the room stays, so the
   * name stays refused: a new room needs a new random id. When the archive fails, the documents
   * stay for the next purge, so a failure of the database loses no meeting.
   */
  async purge(room: string): Promise<void> {
    if (this.archive) {
      try {
        await this.archive.archive(room)
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error)
        this.archive.logRoom(room, `the archive failed, and the documents stay. ${message}`)
        return
      }
    }
    await this.db.query('delete from dovetail_doc_updates where room = $1', [room])
    await this.db.query('delete from dovetail_docs where room = $1', [room])
  }
}
