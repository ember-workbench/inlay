// The share codes of the meet page: `kqz-mwtr-pfa` names one room, so a share link is short.
// The code also keeps the card of the meeting (the title, the time, the colours and a picture), so
// a link in a chat app shows the meeting. A room with a code stays open until a day after the end
// of its meeting, so a calendar invite of next week works.
import { randomInt } from 'node:crypto'
import type { PgQueryable } from '@dovetail-ts/server/postgres'
import { ROOM, ROOM_LIFETIME_MS } from './rooms.ts'

/** The form of a code. Each group has letters only, and no `i`, `l` or `o`. */
export const CODE = /^[a-hj-km-np-z]{3}-[a-hj-km-np-z]{4}-[a-hj-km-np-z]{3}$/

const LETTERS = 'abcdefghjkmnpqrstuvwxyz'

/** The latest end of a meeting with a code: 31 days ahead, so a demo room cannot stay forever. */
export const MAX_AHEAD_MS = 31 * 24 * 60 * 60 * 1000

/** The bytes of a card picture. */
export const MAX_IMAGE_BYTES = 300 * 1024

const HEX = /^#[0-9a-f]{6}$/i

/** A new random code. */
export function makeCode(): string {
  const group = (size: number) =>
    Array.from({ length: size }, () => LETTERS[randomInt(LETTERS.length)]).join('')
  return `${group(3)}-${group(4)}-${group(3)}`
}

/** The card of a meeting, as the page sends it. */
export interface CodeCard {
  /** The id of the room, without `inlay-demo:`. */
  room: string
  title: string
  brand: string
  /** The time as the meeting keeps it, for the page of the link. */
  time?: { start: string; minutes: number; zone: string } | undefined
  /** The start and the end, in ms. */
  start?: number | undefined
  end?: number | undefined
  colours: { background: string; foreground: string; accent: string }
  /** A PNG of 1200 x 630 for the card. */
  image?: Buffer | undefined
}

/** What a link gives: the room and the card, without the picture. */
export type CodeInfo = Omit<CodeCard, 'image'> & { code: string; image: boolean }

export type CodeResult = { ok: true; code: string } | { ok: false; error: string }

export const CODES_SCHEMA = [
  `create table if not exists inlay_relay_codes (
    code text primary key,
    room text not null unique,
    card jsonb not null,
    image bytea,
    created_at timestamptz not null default now()
  )`,
]

/** True for a PNG of 1200 x 630: the signature, then the IHDR chunk with the size. */
function isCardPng(image: Buffer): boolean {
  const signature = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]
  if (image.length < 24 || image.length > MAX_IMAGE_BYTES) return false
  if (signature.some((byte, index) => image[index] !== byte)) return false
  if (image.toString('ascii', 12, 16) !== 'IHDR') return false
  return image.readUInt32BE(16) === 1200 && image.readUInt32BE(20) === 630
}

function validZone(zone: string): boolean {
  try {
    new Intl.DateTimeFormat('en', { timeZone: zone })
    return true
  } catch {
    return false
  }
}

/** Why the colours are refused, or undefined. Each goes into a style, so it must be a hex. */
function coloursProblem(colours: CodeCard['colours'] | undefined): string | undefined {
  const { background, foreground, accent } = colours ?? {}
  const all = [background, foreground, accent]
  return all.every(colour => typeof colour === 'string' && HEX.test(colour))
    ? undefined
    : 'A colour is not a hex colour.'
}

/** The largest time of a `Date`, in ms. */
const MAX_TIME = 8.64e15

/** True for a time from 1970 on. The database refuses the ISO text of a year before the year 1. */
const isTime = (value: unknown): value is number =>
  typeof value === 'number' && value >= 0 && value <= MAX_TIME

/** Why the time as the meeting keeps it is refused, or undefined. */
function localTimeProblem({ start, minutes, zone }: NonNullable<CodeCard['time']>) {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(start)) return 'The start is not a date and a time.'
  if (!Number.isInteger(minutes) || minutes < 1 || minutes > 24 * 60) return 'The length is wrong.'
  return validZone(zone) ? undefined : 'The zone is not a time zone.'
}

/** Why the time is refused, or undefined. */
function timeProblem(card: CodeCard, now: number): string | undefined {
  const local = card.time ? localTimeProblem(card.time) : undefined
  if (local) return local
  const { start, end } = card
  if (start === undefined && end === undefined) return undefined
  if (!isTime(start) || !isTime(end)) return 'The time is wrong.'
  if (end <= start) return 'The meeting ends before it starts.'
  if (end > now + MAX_AHEAD_MS) return 'The meeting is more than 31 days ahead.'
  return undefined
}

/** The card as the relay keeps it: only the fields that `problem` checks, and not the room. */
function cardJson({ title, brand, time, start, end, colours }: CodeCard): string {
  const { background, foreground, accent } = colours
  return JSON.stringify({
    title,
    brand,
    time: time && { start: time.start, minutes: time.minutes, zone: time.zone },
    start,
    end,
    colours: { background, foreground, accent },
  })
}

/** Why a text is refused, or undefined. The database keeps no U+0000 and no half of a pair. */
function textProblem(name: string, text: unknown, limit: number): string | undefined {
  if (typeof text !== 'string' || text.length > limit) return `The ${name} is too long.`
  if (text.includes('\0') || !text.isWellFormed())
    return `The ${name} has a character that is not text.`
  return undefined
}

/** Why the card is refused, or undefined. */
function problem(card: CodeCard, now: number): string | undefined {
  if (!ROOM.test(`inlay-demo:${card.room}`)) return 'The room is not a room of the relay.'
  const text = textProblem('title', card.title, 200) ?? textProblem('brand', card.brand, 80)
  if (text) return text
  if (card.image && !isCardPng(card.image)) return 'The picture is not a PNG of 1200 x 630.'
  return coloursProblem(card.colours) ?? timeProblem(card, now)
}

export class Codes {
  readonly db: PgQueryable
  readonly now: () => number

  constructor(db: PgQueryable, now: () => number = Date.now) {
    this.db = db
    this.now = now
  }

  async migrate(): Promise<void> {
    for (const statement of CODES_SCHEMA) await this.db.query(statement)
  }

  /**
   * The code of the room of `card`: its code, or a new one. The card follows the last call, so a
   * link shows the meeting as it is now. With an end, the room stays open until a day after it.
   */
  async create(card: CodeCard): Promise<CodeResult> {
    const why = problem(card, this.now())
    if (why) return { ok: false, error: why }
    const json = cardJson(card)
    let code: string | undefined
    for (let attempt = 0; attempt < 5 && !code; attempt++) code = await this.#write(card, json)
    if (!code) return { ok: false, error: 'No new code. Try again.' }
    if (card.end !== undefined) {
      const until = new Date(card.end + ROOM_LIFETIME_MS).toISOString()
      await this.db.query(
        `insert into inlay_relay_rooms (room, created_at, keep_until) values ($1, $2, $3)
         on conflict (room) do update set keep_until = excluded.keep_until`,
        [`inlay-demo:${card.room}`, new Date(this.now()).toISOString(), until],
      )
    }
    return { ok: true, code }
  }

  /** Writes the card with a new code, and gives the code of its room. Undefined: try again. */
  async #write({ room, image }: CodeCard, json: string): Promise<string | undefined> {
    const { rows } = await this.db
      .query<{ code: string }>(
        `insert into inlay_relay_codes (code, room, card, image)
         values ($1, $2, $3::jsonb, $4)
         on conflict (room) do update
           set card = excluded.card, image = coalesce(excluded.image, inlay_relay_codes.image)
         returning code`,
        [makeCode(), room, json, image ?? null],
      )
      .catch((error: unknown) => {
        // Another room has the same new code: try a new one.
        if (/inlay_relay_codes_pkey|duplicate key/.test(String(error))) return { rows: [] }
        throw error
      })
    return rows[0]?.code
  }

  /** The room and the card of `code`, or undefined. */
  async find(code: string): Promise<CodeInfo | undefined> {
    if (!CODE.test(code)) return undefined
    const { rows } = await this.db.query<{ room: string; card: unknown; image: boolean }>(
      'select room, card, image is not null as image from inlay_relay_codes where code = $1',
      [code],
    )
    const row = rows[0]
    if (!row) return undefined
    const card = (typeof row.card === 'string' ? JSON.parse(row.card) : row.card) as CodeCard
    return { ...card, code, room: row.room, image: row.image }
  }

  /** The card picture of `code`, or undefined. */
  async image(code: string): Promise<Buffer | undefined> {
    if (!CODE.test(code)) return undefined
    const { rows } = await this.db.query<{ image: Uint8Array | null }>(
      'select image from inlay_relay_codes where code = $1',
      [code],
    )
    const image = rows[0]?.image
    return image ? Buffer.from(image) : undefined
  }

  /** Deletes the codes whose room is gone. */
  async purge(): Promise<void> {
    await this.db.query(
      `delete from inlay_relay_codes c where not exists
         (select 1 from inlay_relay_rooms r where r.room = 'inlay-demo:' || c.room)`,
    )
  }
}
