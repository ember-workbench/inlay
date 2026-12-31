import assert from 'node:assert/strict'
import { createSocket } from 'node:dgram'
import { once } from 'node:events'
import { createServer, request } from 'node:http'
import type { AddressInfo } from 'node:net'
import { connect } from 'node:net'
import { test } from 'node:test'
import { chromium } from 'playwright-core'
import { browserInspector, guardProxy, privateAddress, publicAddresses } from '../src/site.ts'

test('private, loopback, link-local and special addresses are private', () => {
  for (const address of [
    '127.0.0.1',
    '10.1.2.3',
    '172.20.0.1',
    '192.168.1.1',
    '169.254.169.254',
    '100.64.0.1',
    '0.0.0.0',
    '::1',
    '::',
    'fd12:3456::1',
    'fe80::1',
    '::ffff:127.0.0.1',
    'not an address',
  ])
    assert.equal(privateAddress(address), true, address)
  for (const address of ['93.184.216.34', '1.1.1.1', '2606:4700::1111'])
    assert.equal(privateAddress(address), false, address)
})

test('a name with one private address is refused', async () => {
  const resolve = async (host: string) =>
    ({ 'ok.test': ['1.1.1.1'], 'mixed.test': ['1.1.1.1', '10.0.0.1'] })[host] ?? []
  assert.deepEqual(await publicAddresses('ok.test', resolve), ['1.1.1.1'])
  await assert.rejects(publicAddresses('mixed.test', resolve), /not a public site/)
  await assert.rejects(publicAddresses('none.test', resolve), /not found/)
})

/** A local site. `brand.test` and `inside.test` resolve to it; only `inside.test` is blocked. */
async function localSite() {
  const asked: string[] = []
  const site = createServer((req, res) => {
    asked.push(`${req.headers.host?.split(':')[0]}${req.url}`)
    if (req.headers.host?.startsWith('inside.test')) return res.writeHead(200).end('secret')
    if (req.url === '/away')
      return res.writeHead(302, { location: `http://inside.test:${port}/` }).end()
    res.writeHead(200, { 'content-type': 'text/html' }).end(`<!doctype html>
<html><head><title>Brand</title><meta name="theme-color" content="#1e40af">
<style>:root { --brand: #1e40af; --paper: rgb(250, 250, 249); --gap: 4px }
body { margin: 0; background: #fafaf9; color: #1c1917 }
header { height: 80px; background: #1e40af; color: #ffffff }
a.button { display: inline-block; padding: 12px; background: #f97316; color: #ffffff }</style>
</head><body><header>Brand</header><a class="button" href="#">Start</a></body></html>`)
  })
  // Also on 127.0.0.2, the address of `inside.test`: a browser that gets past the guard gets the
  // secret, and not a closed port.
  site.listen(0, '0.0.0.0')
  await once(site, 'listening')
  const { port } = site.address() as AddressInfo
  const resolve = async (host: string) =>
    ['brand.test', 'inside.test'].includes(host) ? ['127.0.0.1'] : []
  // The test stands for the internet: the loopback is public here, and `inside.test` is not.
  const insideResolve = async (host: string) =>
    host === 'inside.test' ? ['127.0.0.2'] : resolve(host)
  const blocked = (address: string) => address !== '127.0.0.1'
  return { site, port, resolve: insideResolve, blocked, asked }
}

test('the guard proxy forwards to a public address and refuses a blocked one', async () => {
  const { site, port, resolve, blocked } = await localSite()
  const proxy = await guardProxy({ resolve, blocked, ports: [port] })
  const proxyPort = Number(new URL(proxy.server).port)
  const get = (url: string) =>
    new Promise<number>((resolveGet, reject) => {
      request(
        { host: '127.0.0.1', port: proxyPort, path: url, headers: { host: new URL(url).host } },
        res => {
          res.resume()
          resolveGet(res.statusCode ?? 0)
        },
      )
        .on('error', reject)
        .end()
    })
  try {
    assert.equal(await get(`http://brand.test:${port}/`), 200)
    assert.equal(await get(`http://brand.test:${port + 1}/`), 403)
    assert.equal(await get(`http://inside.test:${port}/`), 403)
    assert.equal(await get(`http://127.0.0.2:${port}/`), 403)
    const tunnel = connect(proxyPort, '127.0.0.1')
    tunnel.write(`CONNECT inside.test:${port} HTTP/1.1\r\nHost: inside.test\r\n\r\n`)
    const [answer] = (await once(tunnel, 'data')) as [Buffer]
    assert.match(answer.toString(), /^HTTP\/1\.1 403/)
    tunnel.destroy()
  } finally {
    await proxy.close()
    site.close()
  }
})

// The browser, as the other tests of the repo choose it: CHROME_BIN names a Chrome or a Chromium.
// Without it, the Google Chrome of the machine.
const chrome = process.env['CHROME_BIN']
const CHROME = chrome ? { executablePath: chrome } : { channel: 'chrome' }

test('the inspector reads the colours of a site, and a redirect cannot reach a blocked address', async () => {
  const { site, port, resolve, blocked, asked } = await localSite()
  const inspector = browserInspector({
    resolve,
    blocked,
    ports: [port],
    launch: args => chromium.launch({ ...CHROME, args }),
  })
  const signal = new AbortController().signal
  try {
    const report = await inspector.inspect(new URL(`http://brand.test:${port}/`), signal)
    assert.equal(report.title, 'Brand')
    assert.equal(report.themeColour, '#1e40af')
    assert.deepEqual(report.variables, [
      { name: '--brand', value: '#1e40af' },
      { name: '--paper', value: '#fafaf9' },
    ])
    const colours = report.colours.map(entry => entry.hex)
    assert.equal(colours[0], '#fafaf9')
    for (const hex of ['#1e40af', '#f97316', '#1c1917']) assert.ok(colours.includes(hex), hex)
    assert.ok(report.screenshot && report.screenshot.length > 1000)

    await inspector
      .inspect(new URL(`http://brand.test:${port}/away`), signal)
      .catch(() => undefined)
    // The browser got the redirect, and the site of the blocked address got no request.
    assert.ok(asked.includes('brand.test/away'))
    assert.deepEqual(
      asked.filter(address => address.startsWith('inside.test')),
      [],
    )
  } finally {
    site.close()
  }
})

test('the calls of a page, of its frames and of its popups send nothing past the proxy', async () => {
  let packets = 0
  const peer = createSocket('udp4').on('message', () => (packets += 1))
  peer.bind(0, '127.0.0.1')
  await once(peer, 'listening')
  const script = `const call = async view => {
    const connection = new view.RTCPeerConnection({
      iceServers: [{ urls: 'stun:127.0.0.1:${peer.address().port}' }],
    })
    connection.createDataChannel('data')
    await connection.setLocalDescription(await connection.createOffer())
  }
  const frame = document.body.appendChild(document.createElement('iframe'))
  Promise.all([window, frame.contentWindow, window.open('about:blank')].map(call))
    .then(() => (document.title = 'Started'))`
  const site = createServer((req, res) => {
    // The load of the page ends with this file, so the calls have a second.
    if (req.url === '/last.js') return void setTimeout(() => res.end(), 1000)
    res
      .writeHead(200, { 'content-type': 'text/html' })
      .end(`<!doctype html><body><script>${script}</script><script src="/last.js"></script></body>`)
  })
  site.listen(0, '127.0.0.1')
  await once(site, 'listening')
  const { port } = site.address() as AddressInfo
  const inspector = browserInspector({
    resolve: async () => ['127.0.0.1'],
    blocked: () => false,
    ports: [port],
    launch: args => chromium.launch({ ...CHROME, args }),
  })
  try {
    const url = new URL(`http://brand.test:${port}/`)
    const report = await inspector.inspect(url, new AbortController().signal)
    assert.equal(report.title, 'Started')
    assert.equal(packets, 0)
  } finally {
    site.close()
    peer.close()
  }
})

test('an IPv6 address that maps to an IPv4 network is private: NAT64 and 6to4', () => {
  assert.equal(privateAddress('64:ff9b::a00:1'), true)
  assert.equal(privateAddress('64:ff9b:1::1'), true)
  assert.equal(privateAddress('2002:a00:1::1'), true)
  assert.equal(privateAddress('2606:4700::1111'), false)
})
