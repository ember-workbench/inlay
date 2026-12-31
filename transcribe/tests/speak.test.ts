import assert from 'node:assert/strict'
import { once } from 'node:events'
import { connect } from 'node:net'
import type { AddressInfo } from 'node:net'
import { test } from 'node:test'
import { createTranscribeServer, encodeWav, SPEAK_MAX_CHARS } from '../src/server.ts'
import type { TranscribeOptions } from '../src/server.ts'

const SITE = 'http://localhost:4200'

/** A server with a voice in memory: it gives one sample for each letter of the text. */
async function served(options: Partial<TranscribeOptions> = {}) {
  const said: { text: string; voice: string; speed: number }[] = []
  let busy = 0
  let overlap = false
  const server = createTranscribeServer({
    decode: () => ({ write: () => undefined, end: () => undefined }),
    recognizer: () => () => Promise.resolve(''),
    speaker: {
      voices: ['af_heart', 'am_michael'],
      async speak(text, voice, speed) {
        busy += 1
        if (busy > 1) overlap = true
        said.push({ text, voice, speed })
        await new Promise(resolve => setTimeout(resolve, 5))
        busy -= 1
        return { samples: new Float32Array(text.length).fill(0.5), rate: 24_000 }
      },
    },
    ...options,
  })
  server.http.listen(0)
  await once(server.http, 'listening')
  const { port } = server.http.address() as AddressInfo
  return { server, said, overlapped: () => overlap, url: `http://localhost:${port}/speak` }
}

const post = (url: string, body: unknown, origin: string | null = SITE) =>
  fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(origin ? { origin } : {}) },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  })

test('reads a text aloud as a WAV file of 16-bit samples, for a page of the list', async () => {
  const { server, said, url } = await served()
  const response = await post(url, { text: 'Hello there.', voice: 'am_michael' })
  assert.equal(response.status, 200)
  assert.equal(response.headers.get('content-type'), 'audio/wav')
  assert.equal(response.headers.get('access-control-allow-origin'), SITE)
  const wav = Buffer.from(await response.arrayBuffer())
  assert.equal(wav.toString('ascii', 0, 4), 'RIFF')
  assert.equal(wav.readUInt32LE(24), 24_000)
  assert.equal(wav.readUInt16LE(34), 16)
  assert.equal(wav.readUInt32LE(40), 'Hello there.'.length * 2)
  assert.deepEqual(said, [{ text: 'Hello there.', voice: 'am_michael', speed: 1 }])
  await server.close()
})

test('reads at the speed that the page asks for, from 0.5 to 2', async () => {
  const { server, said, url } = await served()
  assert.equal((await post(url, { text: 'Quick.', speed: 1.1 })).status, 200)
  assert.equal(said[0]?.speed, 1.1)
  assert.equal((await post(url, { text: 'Too fast.', speed: 3 })).status, 400)
  assert.equal((await post(url, { text: 'Not a number.', speed: 'fast' })).status, 400)
  assert.equal(said.length, 1)
  await server.close()
})

test('uses the first voice when the page names none', async () => {
  const { server, said, url } = await served()
  assert.equal((await post(url, { text: 'Hi.' })).status, 200)
  assert.equal(said[0]?.voice, 'af_heart')
  await server.close()
})

test('refuses a page that is not on the list, and a request with no page', async () => {
  const { server, said, url } = await served()
  assert.equal((await post(url, { text: 'Hi.' }, 'https://evil.example')).status, 403)
  assert.equal((await post(url, { text: 'Hi.' }, null)).status, 403)
  assert.deepEqual(said, [])
  await server.close()
})

test('answers the preflight of a page on the list', async () => {
  const { server, url } = await served()
  const response = await fetch(url, { method: 'OPTIONS', headers: { origin: SITE } })
  assert.equal(response.status, 204)
  assert.equal(response.headers.get('access-control-allow-origin'), SITE)
  assert.match(response.headers.get('access-control-allow-methods') ?? '', /POST/)
  assert.match(response.headers.get('access-control-allow-headers') ?? '', /content-type/)
  await server.close()
})

test('refuses an empty text, a long text, an unknown voice and a body that is not JSON', async () => {
  const { server, said, url } = await served()
  assert.equal((await post(url, { text: '  ' })).status, 400)
  assert.equal((await post(url, { text: 'a'.repeat(SPEAK_MAX_CHARS + 1) })).status, 400)
  assert.equal((await post(url, { text: 'Hi.', voice: 'nobody' })).status, 400)
  assert.equal((await post(url, 'not json')).status, 400)
  assert.deepEqual(said, [])
  await server.close()
})

test('reads one text at a time, so the voice does not slow the transcripts more', async () => {
  const { server, said, overlapped, url } = await served()
  const answers = await Promise.all(['One.', 'Two.', 'Three.'].map(text => post(url, { text })))
  assert.deepEqual(
    answers.map(answer => answer.status),
    [200, 200, 200],
  )
  assert.equal(said.length, 3)
  assert.equal(overlapped(), false)
  await server.close()
})

test('has no voice route without a voice', async () => {
  const { server, url } = await served({ speaker: undefined })
  assert.equal((await post(url, { text: 'Hi.' })).status, 404)
  await server.close()
})

test('a WAV file has 16-bit samples, and a sample past the edge stays at the edge', () => {
  const wav = encodeWav(new Float32Array([0, 1, -1, 2, -2]), 16_000)
  assert.equal(wav.length, 44 + 10)
  assert.equal(wav.readInt16LE(44), 0)
  assert.equal(wav.readInt16LE(46), 32_767)
  assert.equal(wav.readInt16LE(48), -32_768)
  assert.equal(wav.readInt16LE(50), 32_767)
  assert.equal(wav.readInt16LE(52), -32_768)
})

test('renders a short word one time, and gives it from memory after that', async () => {
  const { server, said, url } = await served()
  try {
    for (let index = 0; index < 3; index++) {
      const response = await post(url, { text: 'Okay.', voice: 'af_heart', speed: 1.1 })
      assert.equal(response.status, 200)
      assert.equal(Buffer.from(await response.arrayBuffer()).readUInt32LE(40), 'Okay.'.length * 2)
    }
    assert.deepEqual(said, [{ text: 'Okay.', voice: 'af_heart', speed: 1.1 }])
    // A long text is a reply: it is rendered each time.
    const reply = 'Monday at ten works for both of you.'
    await post(url, { text: reply }).then(response => response.arrayBuffer())
    await post(url, { text: reply }).then(response => response.arrayBuffer())
    assert.equal(said.filter(entry => entry.text === reply).length, 2)
  } finally {
    await server.close()
  }
})

test('renders the short words of the page when it starts', async () => {
  const { server, said, url } = await served({
    preload: [{ text: 'Okay.', voice: 'af_heart', speed: 1.1 }],
  })
  try {
    await new Promise(resolve => setTimeout(resolve, 50))
    assert.deepEqual(said, [{ text: 'Okay.', voice: 'af_heart', speed: 1.1 }])
    await post(url, { text: 'Okay.', voice: 'af_heart', speed: 1.1 }).then(r => r.arrayBuffer())
    assert.equal(said.length, 1)
  } finally {
    await server.close()
  }
})

test('a request that ends before its body does not reach the voice', async () => {
  const said: string[] = []
  const server = createTranscribeServer({
    decode: () => ({ write: () => undefined, end: () => undefined }),
    recognizer: () => () => Promise.resolve(''),
    speaker: {
      voices: ['af_heart'],
      speak: text => {
        said.push(text)
        return Promise.resolve({ samples: new Float32Array(1), rate: 24_000 })
      },
    },
  })
  const rejected: unknown[] = []
  const reject = (error: unknown) => rejected.push(error)
  process.on('unhandledRejection', reject)
  server.http.listen(0)
  await once(server.http, 'listening')
  const { port } = server.http.address() as AddressInfo
  try {
    const page = connect(port, 'localhost')
    await once(page, 'connect')
    const arrived = once(server.http, 'request')
    page.write(
      'POST /speak HTTP/1.1\r\nhost: a\r\norigin: http://localhost:4200\r\ncontent-length: 100\r\n\r\n{',
    )
    const [request] = (await arrived) as [NodeJS.EventEmitter]
    const ended = new Promise(resolve => request.once('close', resolve))
    page.destroy()
    await ended
    await new Promise(resolve => setTimeout(resolve, 20))
    assert.deepEqual(rejected, [])
    assert.deepEqual(said, [])
    assert.equal((await fetch(`http://localhost:${port}/health`)).status, 200)
  } finally {
    process.off('unhandledRejection', reject)
    await server.close()
  }
})
