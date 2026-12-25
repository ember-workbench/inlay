// The fetcher of the link preview on a site of this computer: the request goes to the port of the
// site, because the fetcher itself connects to no private address.
import assert from 'node:assert/strict'
import { once } from 'node:events'
import http from 'node:http'
import type { RequestListener, RequestOptions } from 'node:http'
import { syncBuiltinESMExports } from 'node:module'
import type { AddressInfo } from 'node:net'
import { after, before, test } from 'node:test'
import { publicFetcher, publicWebAddress } from '../src/unfurl.ts'

const real = http.request
let answer: RequestListener = () => undefined
const asked: string[] = []
const site = http.createServer((request, response) => {
  asked.push(`${request.headers.host} ${request.url}`)
  answer(request, response)
})

before(async () => {
  site.listen(0, '127.0.0.1')
  await once(site, 'listening')
  const { port } = site.address() as AddressInfo
  http.request = ((url: URL, options: RequestOptions, reply: () => void) => {
    const { lookup: _lookup, headers, ...rest } = options
    const { host, pathname: path } = url
    const to = { ...rest, host: '127.0.0.1', port, path, headers: { ...headers, host } }
    return real(to, reply)
  }) as typeof http.request
  syncBuiltinESMExports()
})
after(() => {
  http.request = real
  syncBuiltinESMExports()
  site.closeAllConnections()
  site.close()
})

const fetchPage = (reply: RequestListener, address = 'http://a.test/') => {
  asked.length = 0
  answer = reply
  return publicFetcher()(new URL(address), AbortSignal.timeout(5000))
}
const html = { 'content-type': 'text/html; charset=utf-8' }

test('gives the text of a page, and says who asks', async () => {
  const page = await fetchPage((request, response) => {
    assert.equal(request.headers.accept, 'text/html')
    assert.equal(request.headers['user-agent'], 'InlayLinkPreview/1.0')
    response.writeHead(200, html).end('<title>é</title>')
  })
  assert.equal(page, '<title>é</title>')
})

test('follows 3 redirects, also to a path, and not a 4th one', async () => {
  const chain =
    (most: number): RequestListener =>
    (request, response) => {
      const at = Number(/\d+$/.exec(request.url ?? '')?.[0] ?? 0)
      if (at === most) response.writeHead(200, html).end('end')
      else response.writeHead(at === 0 ? 300 : 399, { location: `/${at + 1}` }).end()
    }
  assert.equal(await fetchPage(chain(3)), 'end')
  assert.deepEqual(asked, ['a.test /', 'a.test /1', 'a.test /2', 'a.test /3'])
  await assert.rejects(fetchPage(chain(4)), /too many redirects/)
  assert.equal(asked.length, 4)
})

test('refuses a redirect to an address that is not a public web address', async () => {
  for (const location of ['http://127.0.0.1/', 'http://b.test:8080/', 'file:///etc/passwd'])
    await assert.rejects(
      fetchPage((_, response) => response.writeHead(302, { location }).end()),
      /not a public web address/,
    )
  assert.equal(asked.length, 1)
})

test('refuses an answer that is not a page', async () => {
  const wrong: [number, Record<string, string>][] = [
    [404, html],
    [302, html],
    [400, { ...html, location: '/x' }],
    [200, { 'content-type': 'image/png' }],
    [200, {}],
  ]
  for (const [status, headers] of wrong)
    await assert.rejects(
      fetchPage((_, response) => response.writeHead(status, headers).end('x')),
      /The address gives no page/,
      String(status),
    )
  assert.equal(
    await fetchPage((_, response) =>
      response.writeHead(299, { 'content-type': 'application/xhtml+xml, HTML' }).end('x'),
    ),
    'x',
  )
})

test('stops at 512 KB', async () => {
  const page = await fetchPage((_, response) => {
    response.writeHead(200, html)
    const more = () => {
      while (!response.destroyed && response.write('a'.repeat(64 * 1024)));
      if (!response.destroyed) response.once('drain', more)
    }
    more()
  })
  assert.ok(page.length >= 512 * 1024 && page.length < 1024 * 1024, String(page.length))
})

test('gives the error of a connection, and stops with its signal', async () => {
  await assert.rejects(
    fetchPage(request => request.socket.destroy()),
    /socket hang up/,
  )
  answer = () => undefined
  const abort = new AbortController()
  const page = publicFetcher()(new URL('http://a.test/'), abort.signal)
  setTimeout(() => abort.abort(), 20)
  await assert.rejects(page, { name: 'AbortError' })
})

test('publicWebAddress gives the address of a public host, and refuses each other form', () => {
  for (const address of ['http://a.test/x?y#z', 'https://1.1.1.1/', 'https://[2606:4700::1111]/'])
    assert.equal(publicWebAddress(address).href, address)
  assert.equal(publicWebAddress('https://a.test:443/').href, 'https://a.test/')
  for (const address of [
    'http://a.localhost/',
    'http://intranet/',
    'http://user@a.test/',
    'http://:pass@a.test/',
    'http://a.test:81/',
    'ws://a.test/',
    'http://10.0.0.1/',
    '',
  ])
    assert.throws(() => publicWebAddress(address), /not a public web address/, address)
})
