import { after, before, describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { request } from 'node:http'
import type { AddressInfo } from 'node:net'
import { inspect } from 'node:util'
import type { PGlite } from '@electric-sql/pglite'
import { createRelay } from '../src/relay.ts'
import type { Relay } from '../src/relay.ts'
import { CODE } from '../src/codes.ts'
import { clock, database } from './helpers.ts'
import { png } from './png.ts'

const MEET = 'https://meet.inlay.ember-workbench.dev'
const ROOM_ID = '3f0c2a4e-1b5d-4c6f-8a7b-9d0e1f2a3b4c'
const INDEX = `<!doctype html><html><head><title>Join the meeting · Inlay Meet</title>
<meta property="og:title" content="Join the meeting · Inlay Meet" />
<meta property="og:url" content="${MEET}/" />
</head><body></body></html>`

const CARD = {
  room: ROOM_ID,
  title: 'Throughline <with> Tina & Devin',
  brand: 'throughline',
  time: { start: '2026-12-21T10:00', minutes: 45, zone: 'America/Los_Angeles' },
  start: Date.UTC(2026, 11, 21, 18),
  end: Date.UTC(2026, 11, 21, 18, 45),
  colours: { background: '#f4f1ea', foreground: '#0c1a3c', accent: '#0c1a3c' },
}

let db: PGlite
let relay: Relay
let port: number
const errors: unknown[] = []

before(async () => {
  db = await database()
  relay = await createRelay({
    db,
    listener: db,
    now: clock(Date.UTC(2026, 11, 20, 12)).now,
    meetOrigin: MEET,
    meetIndex: async () => INDEX,
    onError: error => errors.push(error),
  })
  await new Promise<void>(done => relay.http.listen(0, '127.0.0.1', done))
  port = (relay.http.address() as AddressInfo).port
})

after(() => relay.close())

function send(method: string, path: string, headers: Record<string, string> = {}, body?: string) {
  return new Promise<{ status: number; headers: Record<string, unknown>; body: Buffer }>(
    (resolve, reject) => {
      const req = request({ port, host: '127.0.0.1', path, method, headers }, res => {
        const chunks: Buffer[] = []
        res.on('data', chunk => chunks.push(chunk as Buffer))
        res.on('end', () =>
          resolve({
            status: res.statusCode ?? 0,
            headers: res.headers,
            body: Buffer.concat(chunks),
          }),
        )
      })
      req.on('error', reject)
      req.end(body)
    },
  )
}

const post = (card: object, origin = MEET) =>
  send(
    'POST',
    '/api/codes',
    { Origin: origin, 'content-type': 'application/json' },
    JSON.stringify(card),
  )

describe('share codes on the relay', () => {
  it('makes a code only for a page on the list', async () => {
    assert.equal((await post(CARD, 'https://evil.example')).status, 403)
    const made = await post({ ...CARD, image: png().toString('base64') })
    assert.equal(made.status, 200)
    assert.equal(made.headers['access-control-allow-origin'], MEET)
    const { code } = JSON.parse(made.body.toString()) as { code: string }
    assert.match(code, CODE)
    const again = await post(CARD)
    assert.equal(JSON.parse(again.body.toString()).code, code)
  })

  it('answers the preflight of a page on the list', async () => {
    const pre = await send('OPTIONS', '/api/codes', {
      Origin: MEET,
      'Access-Control-Request-Method': 'POST',
    })
    assert.equal(pre.status, 204)
    assert.equal(pre.headers['access-control-allow-origin'], MEET)
    assert.match(String(pre.headers['access-control-allow-headers']), /content-type/)
  })

  it('refuses a bad card with the reason', async () => {
    const bad = await post({ ...CARD, colours: { ...CARD.colours, accent: 'red' } })
    assert.equal(bad.status, 400)
    assert.equal(JSON.parse(bad.body.toString()).error, 'A colour is not a hex colour.')
    assert.equal((await send('POST', '/api/codes', { Origin: MEET }, '{oops')).status, 400)
  })

  it('gives the room and the card of a code, and 404 for an unknown code', async () => {
    const { code } = JSON.parse((await post(CARD)).body.toString()) as { code: string }
    const found = await send('GET', `/api/codes/${code}`, { Origin: MEET })
    assert.equal(found.status, 200)
    const info = JSON.parse(found.body.toString())
    assert.equal(info.room, ROOM_ID)
    assert.equal(info.title, CARD.title)
    assert.equal((await send('GET', '/api/codes/abc-defg-hjk', { Origin: MEET })).status, 404)
  })

  it('gives the room of a code only to a page on the list', async () => {
    const { code } = JSON.parse((await post(CARD)).body.toString()) as { code: string }
    const others: Record<string, string>[] = [{ Origin: 'https://evil.example' }, {}]
    for (const headers of others) {
      const refused = await send('GET', `/api/codes/${code}`, headers)
      assert.equal(refused.status, 403)
      assert.equal(refused.body.toString(), '')
    }
  })

  it('serves the card picture', async () => {
    const { code } = JSON.parse((await post(CARD)).body.toString()) as { code: string }
    const image = await send('GET', `/og/${code}.png`)
    assert.equal(image.status, 200)
    assert.equal(image.headers['content-type'], 'image/png')
    assert.deepEqual(image.body, png())
  })

  it('serves the page of a link with the card of the meeting in its head', async () => {
    const { code } = JSON.parse((await post(CARD)).body.toString()) as { code: string }
    const page = await send('GET', `/share/${code}`)
    assert.equal(page.status, 200)
    const html = page.body.toString()
    assert.match(html, /<title>Throughline &lt;with&gt; Tina &amp; Devin · Inlay Meet<\/title>/)
    assert.match(html, /property="og:title" content="Throughline &lt;with&gt; Tina &amp; Devin"/)
    assert.match(
      html,
      /property="og:description" content="Mon Dec 21, 10:00 to 10:45 AM Pacific · Join on Inlay Meet"/,
    )
    assert.ok(html.includes(`property="og:image" content="${MEET}/og/${code}.png"`))
    assert.ok(html.includes(`property="og:url" content="${MEET}/${code}"`))
    assert.ok(html.includes('name="twitter:card" content="summary_large_image"'))
    // The tags of the plain page are gone, so an app reads the card once.
    assert.equal(html.match(/og:title/g)?.length, 1)
  })

  it('shows a title with a dollar sign as it is', async () => {
    const title = "A $& B $' C $` D $1 E $$"
    const { code } = JSON.parse((await post({ ...CARD, title })).body.toString()) as {
      code: string
    }
    const html = (await send('GET', `/share/${code}`)).body.toString()
    const shown = title.replace('&', '&amp;')
    assert.ok(html.includes(`<title>${shown} · Inlay Meet</title>`), html)
    assert.ok(html.includes(`property="og:title" content="${shown}"`))
    assert.equal(html.match(/<title>/g)?.length, 1)
  })

  it('refuses a time that is not a date, so the page of the link always works', async () => {
    const { time: _time, ...card } = CARD
    for (const [start, end] of [
      [-1e300, 0],
      [-9e15, 0],
      [-9e15, -8.9e15],
      [-8.64e15, -8.6e15],
      [-7e13, -6.9e13],
    ]) {
      const bad = await post({ ...card, start, end })
      assert.equal(bad.status, 400, `${start}`)
      assert.equal(JSON.parse(bad.body.toString()).error, 'The time is wrong.')
    }
    assert.equal((await post({ ...card, start: null, end: null })).status, 400)
  })

  it('refuses a title that the database cannot keep, with no error', async () => {
    for (const title of ['Weekly\0', 'Weekly \ud83d']) {
      const bad = await post({ ...CARD, title })
      assert.equal(bad.status, 400)
      assert.equal(
        JSON.parse(bad.body.toString()).error,
        'The title has a character that is not text.',
      )
    }
    assert.deepEqual(errors, [])
  })

  it('reports an error of the database without the card and the room', async () => {
    await db.query(`alter table inlay_relay_codes add constraint no_brand
      check (card->>'brand' <> 'refused')`)
    const failed = await post({ ...CARD, brand: 'refused', room: 'a-different-room' })
    assert.equal(failed.status, 500)
    assert.equal(failed.body.toString(), '')
    assert.equal(errors.length, 1)
    const line = inspect(errors.pop(), { depth: null, showHidden: true })
    assert.match(line, /23514.*inlay_relay_codes.*no_brand/)
    assert.match(line, /\n +at /)
    for (const text of ['Throughline', "refused'", 'a-different-room'])
      assert.ok(!line.includes(text), line)
  })

  it('serves the plain page for an unknown code', async () => {
    const page = await send('GET', '/share/abc-defg-hjk')
    assert.equal(page.status, 404)
    assert.equal(page.body.toString(), INDEX)
  })
})
