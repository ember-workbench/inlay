import { beforeEach, describe, it } from 'node:test'
import assert from 'node:assert/strict'
import type { PGlite } from '@electric-sql/pglite'
import { CODE, Codes, MAX_AHEAD_MS, makeCode } from '../src/codes.ts'
import { ROOM_LIFETIME_MS, Rooms } from '../src/rooms.ts'
import { HOUR, clock, database } from './helpers.ts'
import { png } from './png.ts'

const ROOM_ID = '3f0c2a4e-1b5d-4c6f-8a7b-9d0e1f2a3b4c'
const ROOM = `inlay-demo:${ROOM_ID}`

const CARD = {
  room: ROOM_ID,
  title: 'Throughline with Tina and Devin',
  brand: 'throughline',
  time: { start: '2026-12-21T10:00', minutes: 45, zone: 'America/Los_Angeles' },
  start: Date.UTC(2026, 11, 21, 18),
  end: Date.UTC(2026, 11, 21, 18, 45),
  colours: { background: '#f4f1ea', foreground: '#0c1a3c', accent: '#0c1a3c' },
}

describe('makeCode', () => {
  it('makes a code of three groups, with no letter that looks like a digit', () => {
    for (let index = 0; index < 200; index++) {
      const code = makeCode()
      assert.match(code, CODE)
      assert.doesNotMatch(code, /[ilo]/)
    }
  })
})

describe('Codes', () => {
  let db: PGlite
  let codes: Codes
  let rooms: Rooms
  const time = clock(Date.UTC(2026, 11, 20, 12))

  beforeEach(async () => {
    db = await database()
    rooms = new Rooms(db, time.now)
    codes = new Codes(db, time.now)
    await codes.migrate()
  })

  it('gives a room one code, and the same code each time', async () => {
    const first = await codes.create(CARD)
    assert.ok(first.ok)
    assert.match(first.code, CODE)
    const again = await codes.create({ ...CARD, title: 'Throughline, moved' })
    assert.ok(again.ok)
    assert.equal(again.code, first.code)
    const found = await codes.find(first.code)
    assert.equal(found?.room, ROOM_ID)
    // The card follows the last version of the meeting.
    assert.equal(found?.title, 'Throughline, moved')
    assert.deepEqual(found?.time, CARD.time)
    assert.equal(await codes.find('abc-defg-hjk'), undefined)
  })

  it('keeps only the fields of a card', async () => {
    const more = { ...CARD, note: 'x'.repeat(1000), code: 'other', image: undefined }
    const colours = { ...CARD.colours, more: 'x' }
    const made = await codes.create({ ...more, colours, time: { ...CARD.time, more: 1 } } as never)
    assert.ok(made.ok)
    assert.deepEqual(await codes.find(made.code), { ...CARD, code: made.code, image: false })
    const { time: _time, start: _start, end: _end, ...plain } = CARD
    await codes.create(plain)
    assert.deepEqual(await codes.find(made.code), { ...plain, code: made.code, image: false })
  })

  it('keeps the card picture, and refuses one that is not a PNG of 1200 x 630', async () => {
    const made = await codes.create({ ...CARD, image: png() })
    assert.ok(made.ok)
    assert.deepEqual(await codes.image(made.code), png())
    const wrong = await codes.create({ ...CARD, image: png(800, 600) })
    assert.deepEqual(wrong, { ok: false, error: 'The picture is not a PNG of 1200 x 630.' })
    const text = await codes.create({ ...CARD, image: Buffer.from('<svg/>') })
    assert.equal(text.ok, false)
  })

  it('refuses a bad room, a bad colour, a long title, and a meeting too far ahead', async () => {
    const bad = [
      { ...CARD, room: 'x' },
      { ...CARD, colours: { ...CARD.colours, accent: 'red; background: url(x)' } },
      { ...CARD, title: 'x'.repeat(201) },
      { ...CARD, end: time.now() + MAX_AHEAD_MS + HOUR, start: time.now() + MAX_AHEAD_MS },
      { ...CARD, end: CARD.start - 1 },
    ]
    for (const card of bad) assert.equal((await codes.create(card)).ok, false, JSON.stringify(card))
  })

  it('keeps the room of a meeting open until a day after the meeting ends', async () => {
    assert.equal(await rooms.allow(ROOM), true)
    await codes.create(CARD)
    // Monday 18:45 UTC is the end. Without the code, the room ends 24 hours after its first join.
    time.advance(2 * ROOM_LIFETIME_MS)
    assert.equal(await new Rooms(db, time.now).allow(ROOM), true)
    time.advance(2 * ROOM_LIFETIME_MS)
    assert.equal(await new Rooms(db, time.now).allow(ROOM), false)
  })

  it('the purge deletes the code of a room that is gone, and no other code', async () => {
    const gone = await codes.create(CARD)
    const stays = await codes.create({ ...CARD, room: 'a-different-room' })
    assert.ok(gone.ok && stays.ok)
    await db.query('delete from inlay_relay_rooms where room = $1', [ROOM])
    await codes.purge()
    assert.equal(await codes.find(gone.code), undefined)
    assert.equal((await codes.find(stays.code))?.room, 'a-different-room')
  })

  it('makes the row of the room when the code comes before the first join', async () => {
    await codes.create(CARD)
    assert.equal(await rooms.allow(ROOM), true)
  })
})
