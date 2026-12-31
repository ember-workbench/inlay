import { after, before, describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { request } from 'node:http'
import type { AddressInfo } from 'node:net'
import { checkAwareness, createRelay, LIMITS } from '../src/relay.ts'
import type { Relay } from '../src/relay.ts'
import { HOUR, clock, database } from './helpers.ts'

const GOOD = 'http://localhost:4200'
const ROOM = 'inlay-demo:abcd1234'
const SECRET = 'cron-secret-for-the-test'
const ICE = [{ urls: 'turn:turn.example.org:3478', username: 'demo', credential: 'secret' }]

let relay: Relay
let port: number
const time = clock()

before(async () => {
  const db = await database()
  relay = await createRelay({
    db,
    listener: db,
    cronSecret: SECRET,
    now: time.now,
    maxDocBytes: 4000,
    iceServers: ICE,
  })
  await new Promise<void>(done => relay.http.listen(0, '127.0.0.1', done))
  port = (relay.http.address() as AddressInfo).port
})

after(() => relay.close())

/** Sends an upgrade request with `origin`, and gives the status of the answer. */
function upgrade(origin: string | undefined, path = '/ws'): Promise<number> {
  return new Promise((resolve, reject) => {
    const req = request({
      port,
      host: '127.0.0.1',
      path,
      headers: {
        Connection: 'Upgrade',
        Upgrade: 'websocket',
        'Sec-WebSocket-Version': '13',
        'Sec-WebSocket-Key': 'dGhlIHNhbXBsZSBub25jZQ==',
        ...(origin ? { Origin: origin } : {}),
      },
    })
    req.on('upgrade', (res, socket) => {
      socket.destroy()
      resolve(res.statusCode ?? 0)
    })
    req.on('response', res => {
      res.resume()
      resolve(res.statusCode ?? 0)
    })
    req.on('error', reject)
    req.end()
  })
}

/** Sends a GET request, and gives the status, the headers and the body. */
function get(path: string, headers: Record<string, string> = {}) {
  return send('GET', path, headers)
}

/** Sends a request, and gives the status, the headers and the body. */
function send(method: string, path: string, headers: Record<string, string> = {}) {
  return new Promise<{ status: number; headers: Record<string, unknown>; body: string }>(
    (resolve, reject) => {
      const req = request({ port, host: '127.0.0.1', path, method, headers }, res => {
        let body = ''
        res.on('data', chunk => (body += chunk))
        res.on('end', () => resolve({ status: res.statusCode ?? 0, headers: res.headers, body }))
      })
      req.on('error', reject)
      req.end()
    },
  )
}

type Message = { type: string; [key: string]: unknown }

/**
 * A WebSocket client of the relay. `next` gives the next message of the server. `versions` are the
 * protocol versions of the `hello`: a call client sends `[1, 2]`.
 */
async function client(origin = GOOD, versions = [1], at = port) {
  const socket = new WebSocket(`ws://127.0.0.1:${at}/ws`, {
    headers: { Origin: origin },
  } as never)
  const inbox: Message[] = []
  const waiting: ((message: Message) => void)[] = []
  let closed: { code: number } | null = null
  socket.addEventListener('message', event => {
    const message = JSON.parse(String(event.data)) as Message
    const wait = waiting.shift()
    if (wait) wait(message)
    else inbox.push(message)
  })
  socket.addEventListener('close', event => (closed = { code: event.code }))
  await new Promise((resolve, reject) => {
    socket.addEventListener('open', resolve)
    socket.addEventListener('error', reject)
  })
  const send = (message: Message) => socket.send(JSON.stringify(message))
  const next = () =>
    new Promise<Message>(resolve => {
      const message = inbox.shift()
      if (message) resolve(message)
      else waiting.push(resolve)
    })
  send({ type: 'hello', versions, token: 'ana' })
  const welcome = await next()
  return { socket, send, next, welcome, closed: () => closed }
}

// A refused frame that gets no answer fails the test, and does not hang the run.
describe('the relay', { timeout: 20000 }, () => {
  it('refuses a WebSocket upgrade from an origin that is not on the list', async () => {
    assert.equal(await upgrade('https://evil.example'), 403)
    assert.equal(await upgrade(undefined), 403)
    assert.equal(await upgrade('http://127.0.0.1:4200'), 403)
    assert.equal(await upgrade(GOOD), 101)
    assert.equal(await upgrade('https://ember-workbench.dev'), 101)
  })

  it('answers 404 to each HTTP path but the purge, also with an origin on the list', async () => {
    for (const path of ['/', '/sse', '/notifications/read-all', '/ws', '/api/x']) {
      assert.equal((await get(path, { Origin: GOOD })).status, 404, path)
    }
    assert.equal((await send('POST', '/sse', { Origin: GOOD })).status, 404)
    assert.equal((await send('POST', '/notifications/read-all', { Origin: GOOD })).status, 404)
  })

  it('answers 404 to a WebSocket upgrade on a path that is not /ws', async () => {
    assert.equal(await upgrade(GOOD, '/'), 404)
    assert.equal(await upgrade(GOOD, '/sse'), 404)
    assert.equal(await upgrade(GOOD, '/ws'), 101)
  })

  it('answers 200 on the health check, with no Origin and no secret', async () => {
    const health = await get('/healthz')
    assert.equal(health.status, 200)
    assert.equal(health.body, 'ok')
  })

  it('runs the purge only with the cron secret', async () => {
    assert.equal((await get('/api/cron/purge')).status, 401)
    assert.equal((await get('/api/cron/purge', { Authorization: 'Bearer wrong' })).status, 401)
    const ok = await get('/api/cron/purge', { Authorization: `Bearer ${SECRET}` })
    assert.equal(ok.status, 200)
    assert.deepEqual(JSON.parse(ok.body), { purged: 0 })
  })

  it('answers 401 to the purge with a secret of the same length', async () => {
    const wrong = `Bearer ${SECRET.slice(0, -1)}x`
    assert.equal((await get('/api/cron/purge', { Authorization: wrong })).status, 401)
  })

  it('answers 401 to each purge when the relay has no cron secret', async () => {
    const db = await database()
    const open = await createRelay({ db, listener: db })
    try {
      await new Promise<void>(done => open.http.listen(0, '127.0.0.1', done))
      const url = `http://127.0.0.1:${(open.http.address() as AddressInfo).port}/api/cron/purge`
      assert.equal((await fetch(url)).status, 401)
      for (const Authorization of ['Bearer', 'Bearer undefined'])
        assert.equal((await fetch(url, { headers: { Authorization } })).status, 401, Authorization)
    } finally {
      await open.close()
    }
  })

  it('answers 500 when the purge fails, and purges the codes after the rooms', async () => {
    const db = await database()
    const errors: unknown[] = []
    const other = await createRelay({
      db,
      listener: db,
      cronSecret: SECRET,
      onError: error => errors.push(error),
    })
    await new Promise<void>(done => other.http.listen(0, '127.0.0.1', done))
    const at = (other.http.address() as AddressInfo).port
    const purge = () =>
      fetch(`http://127.0.0.1:${at}/api/cron/purge`, {
        headers: { Authorization: `Bearer ${SECRET}` },
      }).then(response => response.status)
    const calls: string[] = []
    try {
      other.rooms.purgeOld = async () => calls.push('rooms')
      other.codes.purge = async () => void calls.push('codes')
      assert.equal(await purge(), 200)
      assert.deepEqual(calls, ['rooms', 'codes'])
      other.codes.purge = () => Promise.reject(new Error('no codes'))
      assert.equal(await purge(), 500)
      other.rooms.purgeOld = () => Promise.reject(new Error('no rooms'))
      assert.equal(await purge(), 500)
      assert.deepEqual(errors.map(String), ['Error: no codes', 'Error: no rooms'])
    } finally {
      await other.close()
    }
  })

  it('forgets a room when its last member goes', async () => {
    const ana = await client()
    const room = 'inlay-demo:short-visit'
    const before = relay.rooms.size
    ana.send({ type: 'join', id: 'j1', room })
    assert.equal((await ana.next())['type'], 'ack')
    assert.equal(relay.rooms.size, before + 1)
    ana.socket.close()
    while (relay.rooms.size > before) await new Promise(done => setTimeout(done, 5))
  })

  it('gives each connection an anonymous user id of its own, not the token', async () => {
    const ana = await client()
    const ben = await client()
    const anaUser = (ana.welcome['user'] as { id: string }).id
    assert.match(anaUser, /^[0-9a-f-]{36}$/)
    assert.notEqual(anaUser, (ben.welcome['user'] as { id: string }).id)
    ana.socket.close()
    ben.socket.close()
  })

  it('refuses a room name that does not match, and joins a room that matches', async () => {
    const ana = await client()
    ana.send({ type: 'join', id: 'j1', room: 'inlay-demo:x' })
    assert.deepEqual(await ana.next(), {
      type: 'error',
      ref: 'j1',
      code: 'forbidden',
      message: 'You cannot join this room.',
    })
    ana.send({ type: 'join', id: 'j2', room: 'other:abcd1234' })
    assert.equal((await ana.next())['code'], 'forbidden')
    ana.send({ type: 'join', id: 'j3', room: ROOM })
    assert.equal((await ana.next())['type'], 'ack')
    ana.socket.close()
  })

  it('refuses a store write: the relay keeps documents only', async () => {
    const ana = await client()
    ana.send({ type: 'join', id: 'j1', room: ROOM })
    await ana.next()
    ana.send({
      type: 'write',
      id: 'w1',
      room: ROOM,
      op: { op: 'upsert', document: { data: { type: 'cards', id: '1', attributes: {} } } },
    })
    assert.equal((await ana.next())['type'], 'reject')
    ana.socket.close()
  })

  it('refuses a document name that does not match', async () => {
    const ana = await client()
    ana.send({ type: 'join', id: 'j1', room: ROOM })
    await ana.next()
    ana.send({ type: 'doc-update', room: ROOM, doc: '../secrets', update: 'AAAA' })
    assert.equal((await ana.next())['code'], 'invalid-message')
    ana.socket.close()
  })

  it('refuses an update after the document reaches its size limit', async () => {
    const ana = await client()
    ana.send({ type: 'join', id: 'j1', room: ROOM })
    await ana.next()
    const update = 'A'.repeat(1500)
    ana.send({ type: 'doc-update', room: ROOM, doc: 'big-yjs', update })
    ana.send({ type: 'doc-update', room: ROOM, doc: 'big-yjs', update })
    ana.send({ type: 'doc-update', room: ROOM, doc: 'big-yjs', update })
    const error = await ana.next()
    assert.equal(error['type'], 'error')
    ana.socket.close()
  })

  it('refuses more documents in one room than the limit', async () => {
    const ana = await client()
    const room = 'inlay-demo:many-docs'
    ana.send({ type: 'join', id: 'j1', room })
    await ana.next()
    for (let i = 0; i <= LIMITS.maxDocsPerRoom; i++) {
      ana.send({ type: 'doc-update', room, doc: `doc-${i}`, update: 'AAAA' })
    }
    assert.equal((await ana.next())['type'], 'error')
    ana.socket.close()
  })

  it('allows a drag: one update and one awareness frame for each pointer move at 60 Hz', async () => {
    const ana = await client()
    const room = 'inlay-demo:drag-test'
    ana.send({ type: 'join', id: 'j1', room })
    assert.equal((await ana.next())['type'], 'ack')
    for (let i = 0; i < 60; i++) {
      ana.send({ type: 'ping', id: `p${i}` })
      ana.send({ type: 'ping', id: `q${i}` })
    }
    for (let i = 0; i < 120; i++) assert.notEqual((await ana.next())['code'], 'rate-limited')
    ana.socket.close()
  })

  it('limits the rate of each connection', async () => {
    const ana = await client()
    // Three times the limit: on a slow machine the limit refills while the test sends.
    const count = LIMITS.maxMessagesPerSecond * 3
    for (let i = 0; i < count; i++) ana.send({ type: 'ping', id: `p${i}` })
    let limited = false
    for (let i = 0; i < count && !limited; i++) {
      const message = await ana.next()
      if (message['code'] === 'rate-limited') limited = true
    }
    assert.ok(limited)
    ana.socket.close()
  })

  it('refuses a write to a room after 24 hours, also on an open connection', async () => {
    const ana = await client()
    const room = 'inlay-demo:old-socket'
    ana.send({ type: 'join', id: 'j1', room })
    await ana.next()
    time.advance(24 * HOUR)
    ana.send({ type: 'doc-update', room, doc: 'poll-yjs', update: 'AAAA' })
    assert.equal((await ana.next())['code'], 'forbidden')
    ana.send({ type: 'join', id: 'j2', room })
    assert.equal((await ana.next())['code'], 'forbidden')
    ana.socket.close()
  })

  it('gives no content of a document after 24 hours, also on an open connection', async () => {
    const ana = await client()
    const room = 'inlay-demo:old-content'
    ana.send({ type: 'join', id: 'j1', room })
    assert.equal((await ana.next())['type'], 'ack')
    ana.send({ type: 'doc-update', room, doc: 'poll-yjs', update: 'AAAA' })
    const sync = async () => {
      ana.send({ type: 'doc-sync', room, doc: 'poll-yjs', step: 1, stateVector: '' })
      return (await ana.next())['update']
    }
    assert.equal(await sync(), 'AAAA')
    time.advance(24 * HOUR)
    assert.equal(await sync(), '')
    ana.socket.close()
  })

  it('refuses an awareness state over 2 KiB, or with a colour that is not a hex colour', async () => {
    const ana = await client()
    const room = 'inlay-demo:awareness'
    ana.send({ type: 'join', id: 'j1', room })
    assert.equal((await ana.next())['type'], 'ack')
    const big = { user: { name: 'Ana', color: '#1d4ed8' }, view: { text: 'x'.repeat(3000) } }
    ana.send({ type: 'awareness', id: 'a1', room, state: big })
    assert.equal((await ana.next())['code'], 'forbidden')
    const css = { user: { name: 'Ana', color: 'red;background:url(x)' } }
    ana.send({ type: 'awareness', id: 'a2', room, state: css })
    assert.equal((await ana.next())['code'], 'forbidden')
    ana.socket.close()
  })

  it('allows the state of a person who is not in the call: a user with no name', () => {
    const user = { id: 'connection' }
    assert.deepEqual(checkAwareness(user, { user: {}, person: 'ana' }), {
      user: { id: 'connection' },
      person: 'ana',
    })
  })

  it('refuses awareness in a room after 24 hours', async () => {
    const ana = await client()
    const room = 'inlay-demo:old-awareness'
    ana.send({ type: 'join', id: 'j1', room })
    await ana.next()
    time.advance(24 * HOUR)
    ana.send({ type: 'awareness', id: 'a1', room, state: { user: { color: '#1d4ed8' } } })
    assert.equal((await ana.next())['code'], 'forbidden')
    ana.socket.close()
  })

  it('speaks version 2 with a call client, and gives the ICE servers of the options', async () => {
    const ana = await client(GOOD, [1, 2])
    assert.equal(ana.welcome['version'], 2)
    assert.deepEqual(ana.welcome['iceServers'], ICE)
    const old = await client(GOOD, [1])
    assert.equal(old.welcome['version'], 1)
    assert.equal(old.welcome['iceServers'], undefined)
    ana.socket.close()
    old.socket.close()
  })

  it('relays a signal from one call client to an other in the same room', async () => {
    const room = 'inlay-demo:signal-test'
    const ana = await client(GOOD, [1, 2])
    const ben = await client(GOOD, [1, 2])
    for (const peer of [ana, ben]) {
      peer.send({ type: 'join', id: 'j1', room })
      assert.equal((await peer.next())['type'], 'ack')
    }
    const data = { description: { type: 'offer', sdp: 'v=0' } }
    ana.send({ type: 'signal', id: 'g1', room, to: ben.welcome['session'], data })
    const signal = await ben.next()
    assert.equal(signal['type'], 'signal')
    assert.equal(signal['room'], room)
    assert.equal(signal['from'], ana.welcome['session'])
    assert.deepEqual(signal['data'], data)
    ana.socket.close()
    ben.socket.close()
  })

  it('refuses a signal in a room that the sender did not join', async () => {
    const ana = await client(GOOD, [1, 2])
    ana.send({ type: 'signal', id: 'g1', room: 'inlay-demo:not-joined', to: 'x', data: {} })
    const error = await ana.next()
    assert.equal(error['ref'], 'g1')
    assert.equal(error['code'], 'not-joined')
    ana.socket.close()
  })

  it('relays a signal to a client of an other instance, on the Postgres bus', async () => {
    const db = await database()
    const first = await createRelay({ db, listener: db, now: time.now })
    const second = await createRelay({ db, listener: db, now: time.now })
    const ports = await Promise.all(
      [first, second].map(
        async other =>
          await new Promise<number>(done =>
            other.http.listen(0, '127.0.0.1', () =>
              done((other.http.address() as AddressInfo).port),
            ),
          ),
      ),
    )
    try {
      const room = 'inlay-demo:signal-bus'
      const ana = await client(GOOD, [1, 2], ports[0])
      const ben = await client(GOOD, [1, 2], ports[1])
      for (const peer of [ana, ben]) {
        peer.send({ type: 'join', id: 'j1', room })
        assert.equal((await peer.next())['type'], 'ack')
      }
      const data = { candidate: { candidate: 'candidate:1 1 udp 1 127.0.0.1 9 typ host' } }
      ana.send({ type: 'signal', id: 'g1', room, to: ben.welcome['session'], data })
      let signal = await ben.next()
      // Ben can first get the awareness or the presence of Ana. The signal comes after it.
      while (signal['type'] !== 'signal') signal = await ben.next()
      assert.equal(signal['from'], ana.welcome['session'])
      assert.deepEqual(signal['data'], data)
      ana.socket.close()
      ben.socket.close()
    } finally {
      await first.close()
      await second.close()
    }
  })
})

describe('a request with a path that is not a URL', { timeout: 20000 }, () => {
  const PATHS = ['//', '///', '//[', '/\\']

  it('gets 404, and the relay goes on', async () => {
    for (const path of PATHS) assert.equal((await get(path, { Origin: GOOD })).status, 404, path)
    for (const path of PATHS) assert.equal(await upgrade(GOOD, path), 404, path)
    assert.equal((await get('/healthz')).status, 200)
  })
})
