import { module, test } from 'qunit'
import { DEFAULT_LIVERY } from '@inlay-ts/core'
import { cardWhen, createCode, findCode, shareCard } from 'docs-app/components/demo/meet-share'

const ROOM = '3f0c2a4e-1b5d-4c6f-8a7b-9d0e1f2a3b4c'
const LIVERY = {
  ...DEFAULT_LIVERY,
  brand: 'throughline',
  background: '#f4f1ea',
  foreground: '#0c1a3c',
  accent: '#0c1a3c',
}
const MEETING = {
  title: 'Throughline with Tina and Devin',
  time: { start: '2026-12-21T10:00', minutes: 45, zone: 'America/Los_Angeles' },
}

/** A fetch that answers `status` with `body`, and keeps each request. */
function fakeFetch(status: number, body: unknown) {
  const calls: { url: string; init?: RequestInit | undefined }[] = []
  const fetcher = (async (url: string, init?: RequestInit) => {
    calls.push({ url, init })
    return new Response(JSON.stringify(body), { status })
  }) as typeof fetch
  return { fetcher, calls }
}

module('Unit | meet share', function () {
  test('the card has the title, the time and the colours of the meeting', function (assert) {
    const card = shareCard(ROOM, MEETING, LIVERY)
    assert.strictEqual(card.title, 'Throughline with Tina and Devin')
    assert.strictEqual(card.brand, 'throughline')
    assert.strictEqual(card.start, Date.UTC(2026, 11, 21, 18))
    assert.strictEqual(card.end, Date.UTC(2026, 11, 21, 18, 45))
    assert.deepEqual(card.colours, {
      background: '#f4f1ea',
      foreground: '#0c1a3c',
      accent: '#0c1a3c',
    })
    assert.strictEqual(cardWhen(card), 'Mon Dec 21, 10:00 to 10:45 AM Pacific')
  })

  test('a room with no setup has a plain card with no time', function (assert) {
    const card = shareCard(
      ROOM,
      { title: '', time: undefined },
      { ...DEFAULT_LIVERY, accent: 'teal' },
    )
    assert.strictEqual(card.title, 'Inlay Meet')
    assert.strictEqual(card.start, undefined)
    assert.strictEqual(cardWhen(card), '')
    assert.strictEqual(card.colours.accent, '#34d399', 'a colour that is not hex gets the default')
  })

  test('createCode sends the card and the picture, and gives the code', async function (assert) {
    const { fetcher, calls } = fakeFetch(200, { code: 'kqz-mwtr-pfa' })
    const code = await createCode(
      'https://relay',
      shareCard(ROOM, MEETING, LIVERY),
      'AAAA',
      fetcher,
    )
    assert.strictEqual(code, 'kqz-mwtr-pfa')
    assert.strictEqual(calls[0]?.url, 'https://relay/api/codes')
    const sent = JSON.parse(String(calls[0]?.init?.body)) as { room: string; image: string }
    assert.strictEqual(sent.room, ROOM)
    assert.strictEqual(sent.image, 'AAAA')
  })

  test('createCode fails with the reason of the relay', async function (assert) {
    const { fetcher } = fakeFetch(400, { error: 'A colour is not a hex colour.' })
    await assert.rejects(
      createCode('https://relay', shareCard(ROOM, MEETING, LIVERY), undefined, fetcher),
      /A colour is not a hex colour/,
    )
  })

  test('findCode gives the room, or undefined for an unknown code', async function (assert) {
    const found = fakeFetch(200, { code: 'kqz-mwtr-pfa', room: ROOM })
    assert.strictEqual((await findCode('https://relay', 'kqz-mwtr-pfa', found.fetcher))?.room, ROOM)
    const missing = fakeFetch(404, { error: 'No such link.' })
    assert.strictEqual(await findCode('https://relay', 'abc-defg-hjk', missing.fetcher), undefined)
  })
})
