// The checks of a card and the writes of `Codes.create`, on a database that keeps each query.
import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import type { PgQueryable } from '@dovetail-ts/server/postgres'
import { Codes, MAX_AHEAD_MS, MAX_IMAGE_BYTES } from '../src/codes.ts'
import type { CodeCard } from '../src/codes.ts'
import { png } from './png.ts'

const NOW = Date.UTC(2026, 11, 20, 12)
const DAY = 24 * 60 * 60 * 1000
const CARD: CodeCard = {
  room: '3f0c2a4e-1b5d-4c6f-8a7b-9d0e1f2a3b4c',
  title: 'Weekly',
  brand: 'inlay',
  colours: { background: '#f4f1ea', foreground: '#0C1A3C', accent: '#0c1a3c' },
}
const TIME = { start: '2026-12-21T10:00', minutes: 45, zone: 'America/Los_Angeles' }

/** A database that answers with `rows`, or throws an answer that is an error. */
function fake(answers: ({ code: string }[] | Error)[] = [[{ code: 'abc-defg-hjk' }]]) {
  const queries: { text: string; params: unknown[] }[] = []
  const db = {
    query: async (text: string, params: unknown[] = []) => {
      queries.push({ text: text.trim().split('\n')[0]!.split(' (')[0]!, params })
      const rows = text.includes('inlay_relay_codes') ? answers.shift() : []
      if (rows instanceof Error) throw rows
      return { rows: rows ?? [] }
    },
  } as unknown as PgQueryable
  return { codes: new Codes(db, () => NOW), queries }
}

/** The reason of a refused card, or undefined. */
async function refused(more: object): Promise<string | undefined> {
  const { codes, queries } = fake()
  const made = await codes.create({ ...CARD, ...more })
  assert.equal(queries.length === 0, !made.ok)
  return made.ok ? undefined : made.error
}

const table = (cases: [name: string, more: object, error: string | undefined][]) => {
  for (const [name, more, error] of cases)
    it(`${error ? 'refuses' : 'takes'} ${name}`, async () => {
      assert.equal(await refused(more), error)
    })
}

describe('the text and the colours of a card', () => {
  const { colours } = CARD
  table([
    ['a plain card', {}, undefined],
    ['a room of 7 characters', { room: 'a'.repeat(7) }, 'The room is not a room of the relay.'],
    ['the longest title', { title: 'x'.repeat(200) }, undefined],
    ['a longer title', { title: 'x'.repeat(201) }, 'The title is too long.'],
    ['a title that is not text', { title: ['x'] }, 'The title is too long.'],
    ['the longest brand', { brand: 'x'.repeat(80) }, undefined],
    ['a longer brand', { brand: 'x'.repeat(81) }, 'The brand is too long.'],
    ['a brand that is not text', { brand: undefined }, 'The brand is too long.'],
    [
      'each character that the database can keep',
      { title: 'a\u0001\n\uffff \u{1f600}' },
      undefined,
    ],
    ['a title with U+0000', { title: 'a\0b' }, 'The title has a character that is not text.'],
    ['a brand with U+0000', { brand: '\0' }, 'The brand has a character that is not text.'],
    ['half a pair in a title', { title: 'a\ud83d' }, 'The title has a character that is not text.'],
    ['half a pair in a brand', { brand: '\ude00a' }, 'The brand has a character that is not text.'],
    [
      'the name of a colour',
      { colours: { ...colours, accent: 'red' } },
      'A colour is not a hex colour.',
    ],
    ['no colours', { colours: undefined }, 'A colour is not a hex colour.'],
    [
      'a colour in a list',
      { colours: { ...colours, foreground: ['#000000'] } },
      'A colour is not a hex colour.',
    ],
  ])
})

describe('the picture of a card', () => {
  const wrong = 'The picture is not a PNG of 1200 x 630.'
  const changed = (at: number) => {
    const image = png()
    image[at]! ^= 1
    return image
  }
  const long = (size: number) => Buffer.concat([png(), Buffer.alloc(size)]).subarray(0, size)
  table([
    ['a picture of the right size', { image: png() }, undefined],
    ['the largest picture', { image: long(MAX_IMAGE_BYTES) }, undefined],
    ['a larger picture', { image: long(MAX_IMAGE_BYTES + 1) }, wrong],
    ['the shortest picture', { image: png().subarray(0, 24) }, undefined],
    ['a shorter picture', { image: png().subarray(0, 23) }, wrong],
    ['a different signature', { image: changed(7) }, wrong],
    ['a different first chunk', { image: changed(12) }, wrong],
    ['a different width', { image: png(1201, 630) }, wrong],
    ['a different height', { image: png(1200, 631) }, wrong],
  ])
})

describe('the time of a card', () => {
  const start = NOW + DAY
  const at = (more: object) => ({ time: { ...TIME, ...more } })
  table([
    ['a time with no start in ms', at({}), undefined],
    ['the shortest meeting', at({ minutes: 1 }), undefined],
    ['the longest meeting', at({ minutes: 1440 }), undefined],
    ['a meeting of 0 minutes', at({ minutes: 0 }), 'The length is wrong.'],
    ['a longer meeting', at({ minutes: 1441 }), 'The length is wrong.'],
    ['half a minute', at({ minutes: 1.5 }), 'The length is wrong.'],
    ['a length that is text', at({ minutes: '45' }), 'The length is wrong.'],
    [
      'a start with seconds',
      at({ start: `${TIME.start}:00` }),
      'The start is not a date and a time.',
    ],
    ['a zone that is not there', at({ zone: 'Mars/Base' }), 'The zone is not a time zone.'],
    ['a start and an end', { start, end: start + 1 }, undefined],
    ['an end at the start', { start, end: start }, 'The meeting ends before it starts.'],
    ['a start with no end', { start }, 'The time is wrong.'],
    ['an end with no start', { end: start }, 'The time is wrong.'],
    ['the first time', { start: 0, end: 1 }, undefined],
    ['a start before the first time', { start: -1, end: 1 }, 'The time is wrong.'],
    ['a start that is text', { start: '1', end: start }, 'The time is wrong.'],
    ['the latest end', { start, end: NOW + MAX_AHEAD_MS }, undefined],
    [
      'a later end',
      { start, end: NOW + MAX_AHEAD_MS + 1 },
      'The meeting is more than 31 days ahead.',
    ],
  ])
})

describe('the writes of a new code', () => {
  it('keeps the room open until a day after the end', async () => {
    const { codes, queries } = fake()
    const end = NOW + DAY
    assert.deepEqual(await codes.create({ ...CARD, start: NOW, end }), {
      ok: true,
      code: 'abc-defg-hjk',
    })
    assert.equal(queries.length, 2)
    assert.deepEqual(queries[1]!.params, [
      `inlay-demo:${CARD.room}`,
      new Date(NOW).toISOString(),
      new Date(end + DAY).toISOString(),
    ])
  })

  it('changes no room for a card with no time', async () => {
    const { codes, queries } = fake()
    await codes.create(CARD)
    assert.equal(queries.length, 1)
    assert.equal(queries[0]!.params[3], null)
  })

  it('tries a new code when a different room has it, 5 times at most', async () => {
    const taken = () => new Error('duplicate key value violates "inlay_relay_codes_pkey"')
    const second = fake([taken(), [{ code: 'new-code-abc' }]])
    assert.deepEqual(await second.codes.create(CARD), { ok: true, code: 'new-code-abc' })
    assert.notEqual(second.queries[0]!.params[0], second.queries[1]!.params[0])
    const never = fake(Array.from({ length: 9 }, taken))
    assert.deepEqual(await never.codes.create({ ...CARD, start: NOW, end: NOW + 1 }), {
      ok: false,
      error: 'No new code. Try again.',
    })
    assert.equal(never.queries.length, 5)
  })

  it('gives each other error of the database', async () => {
    const { codes, queries } = fake([new Error('no connection')])
    await assert.rejects(codes.create(CARD), /no connection/)
    assert.equal(queries.length, 1)
  })
})
