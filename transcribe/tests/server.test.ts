import assert from 'node:assert/strict'
import { once } from 'node:events'
import type { AddressInfo } from 'node:net'
import { test } from 'node:test'
import { WebSocket } from 'ws'
import { createTranscribeServer } from '../src/server.ts'
import type { TranscribeOptions } from '../src/server.ts'

const SITE = 'http://localhost:4200'
/** 1 s of audio as the bytes of 32-bit samples at 16 kHz. */
const bytes = (level: number) => Buffer.from(new Float32Array(16_000).fill(level).buffer)

/** A server with a decoder that reads the bytes as samples, and a model in memory. */
async function served(options: Partial<TranscribeOptions> = {}) {
  const languages: (string | undefined)[] = []
  const server = createTranscribeServer({
    decode: onAudio => ({
      // A copy: the samples must start at a multiple of 4 bytes.
      write: chunk => onAudio(new Float32Array(new Uint8Array(chunk).buffer)),
      end: () => undefined,
    }),
    recognizer: language => {
      languages.push(language)
      return audio => Promise.resolve(`heard ${audio.length}`)
    },
    ...options,
  })
  server.http.listen(0)
  await once(server.http, 'listening')
  const { port } = server.http.address() as AddressInfo
  return { server, languages, url: `ws://localhost:${port}`, http: `http://localhost:${port}` }
}

/** A client of the remote transcriber. `frames` has each text frame of the server. */
async function client(url: string, origin: string | null = SITE) {
  const socket = new WebSocket(url, origin === null ? {} : { origin })
  const frames: unknown[] = []
  socket.on('message', data => frames.push(JSON.parse(String(data))))
  const closed = new Promise<void>(resolve => socket.on('close', () => resolve()))
  // A refusal of the server is an error of the client.
  const opened = await new Promise<boolean>(resolve => {
    socket.on('open', () => resolve(true))
    socket.on('error', () => resolve(false))
  })
  return { socket, frames, closed, opened }
}

/** Waits until `done` is true. The time limit of the test ends a wait with no end. */
const until = async (done: () => boolean) => {
  while (!done()) await new Promise(resolve => setTimeout(resolve, 5))
}

const START = JSON.stringify({
  type: 'start',
  language: 'en-US',
  mimeType: 'audio/webm;codecs=opus',
})

test('gives a text that can change at the start of speech, then the final text of the sentence', async () => {
  const { server, languages, url } = await served()
  try {
    const { socket, frames, opened } = await client(url)
    assert.equal(opened, true)
    socket.send(START)
    socket.send(bytes(0.2))
    socket.send(bytes(0))
    await until(() => frames.length === 2)
    assert.deepEqual(frames, [
      { text: '…', final: false },
      { text: 'heard 32000', final: true },
    ])
    assert.deepEqual(languages, ['en'])
    socket.close()
  } finally {
    await server.close()
  }
})

test('with a live engine, the words come while the person speaks, then the final text', async () => {
  const pushed: number[] = []
  const { server, languages, url } = await served({
    live: language =>
      language === 'en'
        ? {
            push: audio => {
              pushed.push(audio.length)
              return audio[0] === 0
                ? { text: 'Hello there', final: true }
                : { text: 'Hello', final: false }
            },
            end: () => undefined,
          }
        : undefined,
  })
  try {
    const { socket, frames } = await client(url)
    socket.send(START)
    socket.send(bytes(0.2))
    socket.send(bytes(0))
    await until(() => frames.length === 2)
    assert.deepEqual(frames, [
      { text: 'Hello', final: false },
      { text: 'Hello there', final: true },
    ])
    // The live engine has the audio: Whisper does not read it.
    assert.deepEqual(languages, [])
    assert.deepEqual(pushed, [16_000, 16_000])
    socket.close()
  } finally {
    await server.close()
  }
})

test('a language with no live engine takes Whisper', async () => {
  const { server, languages, url } = await served({ live: () => undefined })
  try {
    const { socket, frames } = await client(url)
    socket.send(JSON.stringify({ type: 'start', language: 'fr' }))
    socket.send(bytes(0.2))
    socket.send(bytes(0))
    await until(() => frames.length === 2)
    assert.deepEqual(languages, ['fr'])
    socket.close()
  } finally {
    await server.close()
  }
})

test('refuses a page of an other site, and a client with no origin', async () => {
  const { server, url } = await served()
  try {
    assert.equal((await client(url, 'https://example.com')).opened, false)
    assert.equal((await client(url, null)).opened, false)
  } finally {
    await server.close()
  }
})

test('closes a connection that sends audio before the start frame, or a start frame that is not correct', async () => {
  const { server, url } = await served()
  try {
    const early = await client(url)
    early.socket.send(bytes(0.2))
    await early.closed
    const wrong = await client(url)
    wrong.socket.send(JSON.stringify({ type: 'start', language: '../etc' }))
    await wrong.closed
    // A language that Whisper does not know: a page cannot load a model for each code.
    const unknown = await client(url)
    unknown.socket.send(JSON.stringify({ type: 'start', language: 'zz-ZZ' }))
    await unknown.closed
    assert.deepEqual([...early.frames, ...wrong.frames, ...unknown.frames], [])
  } finally {
    await server.close()
  }
})

test('gives the model the language of the start frame, without its region', async () => {
  const { server, languages, url } = await served()
  try {
    const page = await client(url)
    page.socket.send(JSON.stringify({ type: 'start', language: 'pt-BR' }))
    await until(() => languages.length > 0)
    assert.deepEqual(languages, ['pt'])
    page.socket.close()
  } finally {
    await server.close()
  }
})

test('refuses a connection above the limit of one address', async () => {
  const { server, url } = await served({ perAddress: 1 })
  try {
    const first = await client(url)
    assert.equal(first.opened, true)
    assert.equal((await client(url)).opened, false)
    first.socket.close()
  } finally {
    await server.close()
  }
})

test('refuses a connection above the limit of open connections', async () => {
  const { server, url } = await served({ connections: 1 })
  try {
    const first = await client(url)
    assert.equal(first.opened, true)
    assert.equal((await client(url)).opened, false)
    first.socket.close()
  } finally {
    await server.close()
  }
})

test('closes the connection when the model fails', async () => {
  const { server, url } = await served({
    recognizer: () => () => Promise.reject(new Error('no model')),
  })
  try {
    const { socket, closed } = await client(url)
    socket.send(START)
    socket.send(bytes(0.2))
    socket.send(bytes(0))
    await closed
  } finally {
    await server.close()
  }
})

test('answers a health check', async () => {
  const { server, http } = await served()
  try {
    const response = await fetch(`${http}/health`)
    assert.equal(response.status, 200)
    assert.equal(await response.text(), 'ok')
  } finally {
    await server.close()
  }
})
