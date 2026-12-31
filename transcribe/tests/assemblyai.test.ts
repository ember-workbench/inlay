import assert from 'node:assert/strict'
import { once } from 'node:events'
import type { AddressInfo } from 'node:net'
import { test } from 'node:test'
import { WebSocketServer } from 'ws'
import { assemblyLive } from '../src/assemblyai.ts'

/** A fake service: it checks the key and the model, keeps the audio, and answers with turns. */
async function fakeService() {
  const server = new WebSocketServer({ port: 0 })
  await once(server, 'listening')
  const seen = { key: '', model: '', audio: Buffer.alloc(0), terminated: false }
  server.on('connection', (socket, request) => {
    seen.key = String(request.headers.authorization)
    seen.model = new URL(request.url!, 'http://x').searchParams.get('speech_model') ?? ''
    socket.on('message', (data, binary) => {
      if (!binary) {
        seen.terminated = String(data).includes('Terminate')
        return
      }
      seen.audio = Buffer.concat([seen.audio, data as Buffer])
      socket.send(JSON.stringify({ type: 'Turn', transcript: 'It is', end_of_turn: false }))
      socket.send(JSON.stringify({ type: 'Turn', transcript: 'It is Monday.', end_of_turn: true }))
    })
  })
  const url = `ws://localhost:${(server.address() as AddressInfo).port}`
  return { server, url, seen }
}

const until = async (check: () => boolean) => {
  for (let index = 0; index < 200 && !check(); index++)
    await new Promise(resolve => setTimeout(resolve, 5))
}

test('sends the audio as PCM with the key, and gives the words and the end of the turn', async () => {
  const { server, url, seen } = await fakeService()
  try {
    const said: [string, boolean][] = []
    const live = assemblyLive({ key: 'secret', url })(
      (text, final) => said.push([text, final]),
      () => said.push(['failed', false]),
    )
    // Audio before the session opens is kept, and sent when it opens.
    const audio = new Float32Array(1600).fill(0.5)
    audio.set([0, 1, -1, 2])
    live.push(audio)
    await until(() => said.length === 2)
    assert.deepEqual(said, [
      ['It is', false],
      ['It is Monday.', true],
    ])
    assert.equal(seen.key, 'secret')
    assert.equal(seen.model, 'assemblyai-stt-3-7-realtime-agent')
    assert.equal(seen.audio.length, 3200)
    // 16-bit samples, the low byte first. A sample past 1 stays at the edge.
    const samples = [0, 1, 2, 3, 4, 1599].map(at => seen.audio.readInt16LE(at * 2))
    assert.deepEqual(samples, [0, 32_767, -32_767, 32_767, 16_384, 16_384])
    live.end()
    await until(() => seen.terminated)
    assert.equal(seen.terminated, true)
    assert.equal(said.length, 2)
  } finally {
    server.close()
  }
})

test('says that it failed when the service refuses the session', async () => {
  const server = new WebSocketServer({ port: 0, verifyClient: () => false })
  await once(server, 'listening')
  try {
    let failed = false
    const url = `ws://localhost:${(server.address() as AddressInfo).port}`
    assemblyLive({ key: 'wrong', url })(
      () => undefined,
      () => (failed = true),
    )
    await until(() => failed)
    assert.equal(failed, true)
  } finally {
    server.close()
  }
})

test('a message of the service that is not an object is ignored', async () => {
  const service = new WebSocketServer({ port: 0 })
  await once(service, 'listening')
  service.on('connection', socket => {
    for (const message of ['null', '5', 'not JSON', '{"type":"Turn","transcript":5}'])
      socket.send(message)
    socket.send(JSON.stringify({ type: 'Turn', transcript: 'It is Monday.', end_of_turn: true }))
  })
  const url = `ws://localhost:${(service.address() as AddressInfo).port}`
  try {
    const text = await new Promise(resolve => {
      const live = assemblyLive({ key: 'secret', url })(
        said => {
          live.end()
          resolve(said)
        },
        () => resolve('failed'),
      )
    })
    assert.equal(text, 'It is Monday.')
  } finally {
    service.close()
  }
})
