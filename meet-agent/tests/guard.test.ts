// The guard proxy with sites and browsers that do not follow the rules.
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { request } from 'node:http'
import type { IncomingMessage } from 'node:http'
import { connect, createServer } from 'node:net'
import type { AddressInfo, Socket } from 'node:net'
import { test } from 'node:test'
import type { Browser } from 'playwright-core'
import { browserInspector, guardProxy, privateAddress } from '../src/site.ts'
import type { GuardProxyOptions } from '../src/site.ts'

const open = () => false

/** Runs `check` with a site that answers each connection with `answer`, and a proxy to it. */
async function proxied(
  answer: (socket: Socket) => void,
  check: (at: { proxy: number; site: number; sockets: Socket[] }) => Promise<void>,
  options: GuardProxyOptions = {},
) {
  const sockets: Socket[] = []
  const site = createServer(socket => {
    socket.on('error', () => undefined)
    sockets.push(socket)
    answer(socket)
  })
  site.listen(0, '127.0.0.1')
  await once(site, 'listening')
  const { port } = site.address() as AddressInfo
  const proxy = await guardProxy({
    resolve: () => Promise.resolve(['127.0.0.1']),
    blocked: open,
    ports: [port],
    ...options,
  })
  const errors: unknown[] = []
  const keep = (error: unknown) => errors.push(error)
  process.on('uncaughtException', keep)
  process.on('unhandledRejection', keep)
  try {
    await check({ proxy: Number(new URL(proxy.server).port), site: port, sockets })
    await new Promise(resolve => setTimeout(resolve, 30))
    assert.deepEqual(errors, [])
  } finally {
    process.off('uncaughtException', keep)
    process.off('unhandledRejection', keep)
    for (const socket of sockets) socket.destroy()
    site.close()
    await proxy.close()
  }
}

const get = (proxy: number, path: string, headers: Record<string, string> = {}) =>
  new Promise<IncomingMessage>((resolve, reject) =>
    request({ host: '127.0.0.1', port: proxy, path, headers }, resolve).on('error', reject).end(),
  )
const text = async (response: IncomingMessage) => {
  let body = ''
  for await (const chunk of response) body += String(chunk)
  return body
}
/** The first bytes that the proxy answers to a CONNECT. */
async function tunnel(proxy: number, to: string, more = '') {
  const socket = connect(proxy, '127.0.0.1')
  socket.on('error', () => undefined)
  socket.write(`CONNECT ${to} HTTP/1.1\r\nHost: a\r\n\r\n${more}`)
  const [answer] = (await once(socket, 'data')) as [Buffer]
  return { socket, answer: answer.toString() }
}
const until = async (done: () => boolean) => {
  while (!done()) await new Promise(resolve => setTimeout(resolve, 2))
}

test('a site with a status that is not a status gets 502', () =>
  proxied(
    socket => socket.end('HTTP/1.1 099 Odd\r\nContent-Length: 0\r\n\r\n'),
    async ({ proxy, site }) => {
      assert.equal((await get(proxy, `http://a.test:${site}/`)).statusCode, 502)
    },
  ))

test('a browser that goes away while the name resolves does not stop the server', async () => {
  let asked = 0
  let answer: (addresses: string[]) => void = () => undefined
  const resolve = () => {
    asked += 1
    return new Promise<string[]>(done => (answer = done))
  }
  await proxied(
    () => undefined,
    async ({ proxy, site }) => {
      const socket = connect(proxy, '127.0.0.1')
      socket.on('error', () => undefined)
      socket.write(`CONNECT a.test:${site} HTTP/1.1\r\nHost: a\r\n\r\n`)
      await until(() => asked === 1)
      socket.resetAndDestroy()
      await new Promise(done => setTimeout(done, 20))
      answer(['127.0.0.1'])
    },
    { resolve },
  )
})

test('a tunnel to a site ends when the browser goes away', () =>
  proxied(
    () => undefined,
    async ({ proxy, site, sockets }) => {
      const { socket, answer } = await tunnel(proxy, `a.test:${site}`)
      assert.match(answer, /^HTTP\/1\.1 200/)
      await until(() => sockets.length === 1)
      const closed = once(sockets[0]!, 'close')
      sockets[0]!.resume()
      socket.resetAndDestroy()
      await closed
    },
  ))

test('IPv6 addresses that carry an IPv4 address, and site-local ones, are private', () => {
  for (const address of ['::7f00:1', '::127.0.0.1', '::ffff:0:7f00:1', '2001::1', 'fec0::1'])
    assert.equal(privateAddress(address), true, address)
  for (const address of ['2001:4860:4860::8888', '::ffff:808:808', '::ffff:8.8.8.8'])
    assert.equal(privateAddress(address), false, address)
})

/** A browser that keeps what the inspector does. `goto` waits until the browser closes. */
function fakeBrowser() {
  const calls: string[] = []
  let stop: (error: Error) => void = () => undefined
  const closed = new Promise<never>((_, reject) => (stop = reject))
  closed.catch(() => undefined)
  const page = { goto: () => (calls.push('goto'), closed) }
  const browser = {
    newContext: async () => ({ newPage: async () => page }),
    close: async () => {
      calls.push('close')
      stop(new Error('closed'))
    },
  } as unknown as Browser
  return { browser, calls }
}

test('a turn that stops while the browser starts does not wait for the load', async () => {
  const { browser } = fakeBrowser()
  const abort = new AbortController()
  const inspector = browserInspector({
    resolve: () => Promise.resolve(['1.1.1.1']),
    launch: async () => {
      abort.abort()
      return browser
    },
    timeoutMs: 5000,
  })
  const started = Date.now()
  await assert.rejects(inspector.inspect(new URL('https://a.test/'), abort.signal), /closed/)
  assert.ok(Date.now() - started < 2000)
})

test('a load stops after its time, and names the site', async () => {
  const { browser, calls } = fakeBrowser()
  const inspector = browserInspector({
    resolve: () => Promise.resolve(['1.1.1.1']),
    launch: async () => browser,
    timeoutMs: 20,
  })
  const signal = new AbortController().signal
  await assert.rejects(
    inspector.inspect(new URL('https://a.test/x'), signal),
    /^Error: The site a\.test did not load in time/,
  )
  assert.deepEqual(calls, ['goto', 'close', 'close'])
})

test('a turn that stops during a load gives the error of the browser', async () => {
  const { browser } = fakeBrowser()
  const abort = new AbortController()
  const inspector = browserInspector({
    resolve: () => Promise.resolve(['1.1.1.1']),
    launch: async () => browser,
  })
  const report = inspector.inspect(new URL('https://a.test/'), abort.signal)
  setTimeout(() => abort.abort(), 20)
  await assert.rejects(report, /^Error: closed$/)
})

test('the browser starts with the proxy for its pages and calls, and looks up no name', async () => {
  let args: string[] = []
  const inspector = browserInspector({
    resolve: () => Promise.resolve(['1.1.1.1']),
    launch: given => {
      args = given
      return Promise.reject(new Error('no browser'))
    },
  })
  const signal = new AbortController().signal
  await assert.rejects(inspector.inspect(new URL('https://a.test/'), signal), /no browser/)
  assert.match(args[0]!, /^--proxy-server=http:\/\/127\.0\.0\.1:\d+$/)
  assert.deepEqual(args.slice(1), [
    '--proxy-bypass-list=<-loopback>',
    '--force-webrtc-ip-handling-policy=disable_non_proxied_udp',
    '--webrtc-ip-handling-policy=disable_non_proxied_udp',
    '--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1',
  ])
})

test('a browser that does not start gives its error', async () => {
  const inspector = browserInspector({
    resolve: () => Promise.resolve(['1.1.1.1']),
    launch: () => Promise.reject(new Error('no browser')),
  })
  const signal = new AbortController().signal
  await assert.rejects(inspector.inspect(new URL('https://a.test/'), signal), /no browser/)
})

test('the proxy sends the request on without its own headers, and streams the answer', () => {
  let sent = ''
  return proxied(
    socket =>
      socket.on('data', data => {
        sent += String(data)
        socket.end('HTTP/1.1 201 Made\r\nX-Site: yes\r\nContent-Length: 2\r\n\r\nok')
      }),
    async ({ proxy, site }) => {
      const response = await get(proxy, `http://a.test:${site}/p?q=1`, {
        'proxy-connection': 'keep-alive',
        'proxy-authorization': 'x',
        'x-page': 'yes',
      })
      assert.equal(response.statusCode, 201)
      assert.equal(response.headers['x-site'], 'yes')
      assert.equal(await text(response), 'ok')
      assert.match(sent, /^GET \/p\?q=1 HTTP\/1\.1\r\n/)
      assert.match(sent, /x-page: yes/i)
      assert.match(sent, new RegExp(`host: a.test:${site}`, 'i'))
      assert.doesNotMatch(sent, /proxy-/i)
    },
  )
})

test('the proxy refuses an address that is not a URL, https in plain text, and a closed site', async () => {
  await proxied(
    socket => socket.destroy(),
    async ({ proxy, site }) => {
      assert.equal((await get(proxy, '/no-url')).statusCode, 400)
      assert.equal((await get(proxy, `https://a.test:${site}/`)).statusCode, 403)
      assert.equal((await get(proxy, 'http://a.test/')).statusCode, 403)
      assert.equal((await get(proxy, `http://a.test:${site}/`)).statusCode, 502)
      assert.match((await tunnel(proxy, 'a.test:1')).answer, /^HTTP\/1\.1 403/)
      assert.match((await tunnel(proxy, 'a.test')).answer, /^HTTP\/1\.1 403/)
    },
  )
  await proxied(
    () => undefined,
    async ({ proxy, site }) =>
      assert.equal((await get(proxy, `http://a.test:${site}/`)).statusCode, 403),
    { resolve: () => Promise.reject(new Error('no name')) },
  )
  await proxied(
    () => undefined,
    async ({ proxy, site }) =>
      assert.equal((await get(proxy, `http://a.test:${site}/`)).statusCode, 403),
    { resolve: () => Promise.resolve([]) },
  )
})

test('a tunnel gives the bytes that came with the CONNECT to the site, in both directions', () => {
  let sent = ''
  return proxied(
    socket =>
      socket.on('data', data => {
        sent += String(data)
        socket.write('pong')
      }),
    async ({ proxy, site }) => {
      const { socket, answer } = await tunnel(proxy, `a.test:${site}`, 'ping')
      assert.match(answer, /^HTTP\/1\.1 200/)
      if (!answer.endsWith('pong')) await once(socket, 'data')
      assert.equal(sent, 'ping')
      socket.destroy()
    },
  )
})
