// The branches of the server that a request with a wrong part reaches.
import assert from 'node:assert/strict'
import { once } from 'node:events'
import type { AddressInfo } from 'node:net'
import { test } from 'node:test'
import { WebSocket } from 'ws'
import { createTranscribeServer, SPEAK_MAX_CHARS } from '../src/server.ts'
import type { TranscribeOptions } from '../src/server.ts'

const SITE = 'http://localhost:4200'

/** Runs `check` on a server with a voice in memory, and closes the server. */
async function serve(
  options: Partial<TranscribeOptions>,
  check: (at: { port: number; said: string[]; languages: (string | undefined)[] }) => Promise<void>,
) {
  const said: string[] = []
  const languages: (string | undefined)[] = []
  const server = createTranscribeServer({
    decode: () => ({ write: () => undefined, end: () => undefined }),
    recognizer: language => {
      languages.push(language)
      return () => Promise.resolve('')
    },
    speaker: {
      voices: ['af_heart', 'am_michael'],
      speak: (text, voice, speed) => {
        said.push(`${voice} ${speed} ${text}`)
        return Promise.resolve({ samples: new Float32Array(1), rate: 24_000 })
      },
    },
    ...options,
  })
  server.http.listen(0)
  await once(server.http, 'listening')
  const { port } = server.http.address() as AddressInfo
  try {
    await check({ port, said, languages })
  } finally {
    await server.close()
  }
}

const speak = (port: number, body: unknown, method = 'POST') =>
  fetch(`http://localhost:${port}/speak`, {
    method,
    headers: { origin: SITE },
    ...(method === 'POST' ? { body: JSON.stringify(body) } : {}),
  }).then(response => response.status)

/** Opens a socket. Gives undefined when the server refuses it. */
async function open(port: number, headers: Record<string, string> = {}) {
  const socket = new WebSocket(`ws://localhost:${port}`, { origin: SITE, headers })
  const opened = await new Promise<boolean>(resolve => {
    socket.on('open', () => resolve(true))
    socket.on('error', () => resolve(false))
  })
  return opened ? socket : undefined
}

const FRAMES: [string, string][] = [
  ['text that is not JSON', 'start'],
  ['null', 'null'],
  ['a text', '"start"'],
  ['an other type', '{"type":"stop","language":"en"}'],
  ['a language that is a number', '{"type":"start","language":1}'],
  ['a language in a list', '{"type":"start","language":["en"]}'],
  ['a language with a wrong region', '{"type":"start","language":"en-@@"}'],
  ['an empty language', '{"type":"start","language":""}'],
]
for (const [name, frame] of FRAMES)
  test(`closes a connection with a start frame of ${name}`, () =>
    serve({}, async ({ port, languages }) => {
      const socket = await open(port)
      assert.ok(socket)
      const closed = once(socket, 'close')
      socket.send(frame)
      await closed
      assert.deepEqual(languages, [])
    }))

for (const frame of ['{"type":"start"}', '{"type":"start","language":null}'])
  test(`takes no language from ${frame}`, () =>
    serve({}, async ({ port, languages }) => {
      const socket = await open(port)
      assert.ok(socket)
      socket.send(frame)
      while (languages.length === 0) await new Promise(resolve => setTimeout(resolve, 5))
      assert.deepEqual(languages, [undefined])
      socket.close()
    }))

const WRONG: [string, unknown][] = [
  ['null', null],
  ['a text', 'Hi.'],
  ['no text', {}],
  ['a text that is a number', { text: 5 }],
  ['a voice that is a number', { text: 'Hi.', voice: 5 }],
  ['a speed under 0.5', { text: 'Hi.', speed: 0.49 }],
  ['a speed over 2', { text: 'Hi.', speed: 2.01 }],
  ['a speed that is a text', { text: 'Hi.', speed: '1' }],
  ['no speed', { text: 'Hi.', speed: null }],
]
for (const [name, body] of WRONG)
  test(`refuses a request to speak with ${name}`, () =>
    serve({}, async ({ port, said }) => {
      assert.equal(await speak(port, body), 400)
      assert.deepEqual(said, [])
    }))

test('speaks at the slowest and the fastest speed, the longest text, and a text without its spaces', () =>
  serve({}, async ({ port, said }) => {
    const long = 'a'.repeat(SPEAK_MAX_CHARS)
    assert.equal(await speak(port, { text: ' Hi. ', voice: null, speed: 0.5 }), 200)
    assert.equal(await speak(port, { text: long, voice: 'am_michael', speed: 2 }), 200)
    assert.deepEqual(said, ['af_heart 0.5 Hi.', `am_michael 2 ${long}`])
  }))

test('refuses a body over 8 KB, also when the text in it is short', () =>
  serve({}, async ({ port, said }) => {
    assert.equal(await speak(port, { text: 'Hi.', more: 'a'.repeat(8 * 1024) }), 400)
    assert.deepEqual(said, [])
  }))

test('keeps the WAV files of 32 short texts at most, of 24 characters or less', () =>
  serve({}, async ({ port, said }) => {
    for (let index = 0; index < 33; index++) await speak(port, { text: `${index}` })
    await speak(port, { text: '0' })
    assert.equal(said.length, 33)
    await speak(port, { text: '32' })
    assert.equal(said.length, 34)
  }))

test('a text of 24 characters is a short text, and one of 25 is not', () =>
  serve({}, async ({ port, said }) => {
    for (const length of [24, 24, 25, 25]) await speak(port, { text: 'a'.repeat(length) })
    assert.equal(said.length, 3)
  }))

test('refuses a method that is not POST', () =>
  serve({}, async ({ port }) => assert.equal(await speak(port, undefined, 'GET'), 405)))

test('answers 404 on a path that it does not have', () =>
  serve({}, async ({ port }) => {
    const response = await fetch(`http://localhost:${port}/other`)
    assert.equal(response.status, 404)
    assert.equal(await response.text(), '')
  }))

test('answers 503 when too many texts wait for the voice', async () => {
  const ready: (() => void)[] = []
  const speaker = {
    voices: ['af_heart'],
    speak: () =>
      new Promise<{ samples: Float32Array; rate: number }>(resolve =>
        ready.push(() => resolve({ samples: new Float32Array(1), rate: 24_000 })),
      ),
  }
  await serve({ speaker }, async ({ port }) => {
    // No text is ready, so the first answer is the refusal of the ninth request.
    const answers = Array.from({ length: 9 }, (_, index) => speak(port, { text: `Text ${index}` }))
    assert.equal(await Promise.race(answers), 503)
    let left = 8
    while (left > 0) {
      const go = ready.shift()
      if (go) {
        go()
        left -= 1
      } else await new Promise(resolve => setTimeout(resolve, 1))
    }
    assert.equal((await Promise.all(answers)).filter(status => status === 200).length, 8)
    // The queue has room again.
    const again = speak(port, { text: 'Okay.' })
    while (ready.length === 0) await new Promise(resolve => setTimeout(resolve, 1))
    ready.shift()?.()
    assert.equal(await again, 200)
  })
})

test('answers 500 when the voice fails, and tries a short text again', async () => {
  let calls = 0
  const speaker = {
    voices: ['af_heart'],
    speak: () => {
      calls += 1
      return calls === 1
        ? Promise.reject(new Error('no voice'))
        : Promise.resolve({ samples: new Float32Array(1), rate: 24_000 })
    },
  }
  await serve({ speaker }, async ({ port }) => {
    assert.equal(await speak(port, { text: 'Okay.' }), 500)
    assert.equal(await speak(port, { text: 'Okay.' }), 200)
    assert.equal(calls, 2)
  })
})

test('counts the last address of X-Forwarded-For behind a proxy only', async () => {
  const from = (address: string) => ({ 'x-forwarded-for': `9.9.9.9, ${address}` })
  await serve({ perAddress: 1, forwarded: true }, async ({ port }) => {
    const first = await open(port, from('1.1.1.1'))
    assert.ok(first)
    assert.equal(await open(port, from('1.1.1.1')), undefined)
    assert.ok(await open(port, from('2.2.2.2')))
    first.close()
    await once(first, 'close')
    let again: WebSocket | undefined
    while (!again) again = await open(port, from('1.1.1.1'))
  })
  await serve({ perAddress: 1 }, async ({ port }) => {
    assert.ok(await open(port, from('1.1.1.1')))
    assert.equal(await open(port, from('2.2.2.2')), undefined)
  })
})

test('closes a connection after its longest time', () =>
  serve({ sessionMs: 20 }, async ({ port }) => {
    const socket = await open(port)
    assert.ok(socket)
    await once(socket, 'close')
  }))
