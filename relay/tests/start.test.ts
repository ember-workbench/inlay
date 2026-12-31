// The relay as `startRelay` makes it from the settings, on PGlite in place of a real Postgres.
import { after, before, describe, it, mock } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:net'
import type { AddressInfo, Server } from 'node:net'
import { inspect } from 'node:util'
import { RoomArchive } from '../src/archive.ts'
import { readEnv } from '../src/env.ts'
import type { Relay } from '../src/relay.ts'
import { relayOf } from '../src/start.ts'
import { database } from './helpers.ts'

const listen = (server: Server) =>
  new Promise<number>(done =>
    server.listen(0, '127.0.0.1', () => done((server.address() as AddressInfo).port)),
  )

describe('the relay of the settings', () => {
  // A meet server that closes each connection with no answer.
  const meet = createServer(socket => socket.destroy())
  const written = mock.method(console, 'error', () => {})
  let relay: Relay
  let port: number

  before(async () => {
    const env = readEnv({
      DATABASE_URL: 'postgres://localhost/relay',
      DATABASE_LISTEN_URL: 'postgres://localhost/relay',
      MEET_INDEX_URL: `http://127.0.0.1:${await listen(meet)}/`,
    })
    const db = await database()
    const archive = new RoomArchive(db, { maxBytes: 0, retentionMs: 0 })
    relay = await relayOf(env, { db, listener: db, archive })
    port = await listen(relay.http)
  })

  after(async () => {
    written.mock.restore()
    await relay.close()
    meet.close()
  })

  it('writes an error with its name, and its cause with the name and the code', async () => {
    const response = await fetch(`http://127.0.0.1:${port}/share/abc-defg-hjk`)
    assert.equal(response.status, 500)
    assert.equal(written.mock.callCount(), 1)
    const line = inspect(written.mock.calls[0]?.arguments[0], { depth: null })
    // Node 24.24 gives an error of `fetch` no frames, and then the name is in brackets. log.test.ts
    // checks the frames.
    assert.match(line, /^(TypeError: fetch failed\n +at |\[TypeError: fetch failed\] \{)/)
    assert.match(line, /\[cause\]: SocketError: other side closed\n +at [^]*code: 'UND_ERR_SOCKET'/)
  })
})
