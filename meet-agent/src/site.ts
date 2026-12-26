// `inspect_site`: opens a public site in a headless Chromium and reads its colours (ADR 0011).
//
// The guard: the address must be public (`publicSiteAddress`), and the browser reaches the
// network only through `guardProxy`, which connects only to public addresses on ports 80 and
// 443. This includes WebRTC and the look-up of names. A load stops after 15 s.
import { lookup } from 'node:dns/promises'
import { once } from 'node:events'
import { createServer, request as httpRequest } from 'node:http'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { BlockList, connect, isIP } from 'node:net'
import type { AddressInfo } from 'node:net'
import type { Duplex } from 'node:stream'
import type { Browser } from 'playwright-core'

/** The colours of a site, as the model reads them. */
export interface SiteReport {
  url: string
  title: string
  description: string
  themeColour: string | null
  icon: string | null
  /** The colour custom properties of `:root`. */
  variables: { name: string; value: string }[]
  /** The main computed colours, the most used first, with the share of the area of the page. */
  colours: { hex: string; share: number; where: string }[]
  /** A JPEG of the first 1280 by 800 pixels, in base64. */
  screenshot: string | null
}

export interface SiteInspector {
  inspect(url: URL, signal: AbortSignal): Promise<SiteReport>
}

const PRIVATE = new BlockList()
for (const [network, prefix] of [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10],
  ['127.0.0.0', 8],
  ['169.254.0.0', 16],
  ['172.16.0.0', 12],
  ['192.0.0.0', 24],
  ['192.0.2.0', 24],
  ['192.168.0.0', 16],
  ['198.18.0.0', 15],
  ['198.51.100.0', 24],
  ['203.0.113.0', 24],
  ['224.0.0.0', 4],
  ['240.0.0.0', 4],
] as const)
  PRIVATE.addSubnet(network, prefix, 'ipv4')
for (const [network, prefix] of [
  // The unspecified address, the loopback, and the old form that carries an IPv4 address.
  ['::', 96],
  // Translation, NAT64, 6to4 and Teredo carry an IPv4 address, which can be a private one.
  ['::ffff:0:0:0', 96],
  ['2001::', 32],
  ['64:ff9b::', 96],
  ['64:ff9b:1::', 48],
  ['2002::', 16],
  ['100::', 64],
  ['2001:db8::', 32],
  ['fc00::', 7],
  ['fe80::', 10],
  ['fec0::', 10],
  ['ff00::', 8],
] as const)
  PRIVATE.addSubnet(network, prefix, 'ipv6')

/** True for an IP address that is not on the public internet. */
export function privateAddress(address: string): boolean {
  const family = isIP(address)
  if (family === 0) return true
  // A BlockList matches an IPv4 address with the IPv6 rule `::ffff:0:0/96`, so the mapped form is
  // read here.
  if (family === 6 && address.toLowerCase().startsWith('::ffff:')) {
    const v4 = address.slice(7)
    if (isIP(v4) === 4) return PRIVATE.check(v4, 'ipv4')
  }
  return PRIVATE.check(address, family === 4 ? 'ipv4' : 'ipv6')
}

export type Resolve = (host: string) => Promise<string[]>

const resolveAll: Resolve = async host =>
  (await lookup(host, { all: true, verbatim: true })).map(entry => entry.address)

/** The public addresses of `host`. Throws when the name has none, or has a private one. */
export async function publicAddresses(
  host: string,
  resolve: Resolve = resolveAll,
  blocked: (address: string) => boolean = privateAddress,
): Promise<string[]> {
  let addresses: string[]
  try {
    addresses = await resolve(host)
  } catch {
    throw new Error(`The site ${host} was not found.`)
  }
  if (addresses.length === 0) throw new Error(`The site ${host} was not found.`)
  if (addresses.some(blocked)) throw new Error(`The site ${host} is not a public site.`)
  return addresses
}

/** The data that the page script reads, before the screenshot. */
type PageData = Omit<SiteReport, 'url' | 'screenshot'>

/** Runs in the page. It must not use names from outside. */
function readPage(): PageData {
  const hex = (value: string): string | null => {
    const match = /rgba?\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)(?:[,\s/]+([\d.]+%?))?\s*\)/.exec(value)
    if (!match) return null
    const alpha =
      match[4] === undefined ? 1 : Number.parseFloat(match[4]) / (match[4].endsWith('%') ? 100 : 1)
    if (alpha < 0.5) return null
    return `#${[match[1], match[2], match[3]].map(part => Number(part).toString(16).padStart(2, '0')).join('')}`
  }
  const probe = document.createElement('span')
  document.body.append(probe)
  const asHex = (value: string): string | null => {
    probe.style.color = ''
    probe.style.color = value
    if (probe.style.color === '') return null
    return hex(getComputedStyle(probe).color)
  }
  const variables: { name: string; value: string }[] = []
  const root = getComputedStyle(document.documentElement)
  for (const sheet of Array.from(document.styleSheets)) {
    let rules: CSSRuleList
    try {
      rules = sheet.cssRules
    } catch {
      continue
    }
    for (const rule of Array.from(rules)) {
      if (
        !(rule instanceof CSSStyleRule) ||
        !/(^|,)\s*(:root|html)\s*(,|$)/.test(rule.selectorText)
      )
        continue
      for (const name of Array.from(rule.style)) {
        if (!name.startsWith('--') || variables.some(entry => entry.name === name)) continue
        const value = asHex(root.getPropertyValue(name).trim())
        if (value) variables.push({ name, value })
        if (variables.length >= 40) break
      }
    }
  }
  const area = new Map<string, { area: number; where: Set<string> }>()
  const count = (value: string, size: number, where: string) => {
    const colour = hex(value)
    if (!colour || size <= 0) return
    const entry = area.get(colour) ?? { area: 0, where: new Set<string>() }
    entry.area += size
    entry.where.add(where)
    area.set(colour, entry)
  }
  const page = window.innerWidth * window.innerHeight
  const selector =
    'body, header, nav, main, footer, section, a, button, h1, h2, [class*="btn"], [class*="button"]'
  for (const element of Array.from(document.querySelectorAll<HTMLElement>(selector)).slice(
    0,
    400,
  )) {
    const box = element.getBoundingClientRect()
    const visible = Math.max(0, Math.min(box.bottom, window.innerHeight) - Math.max(box.top, 0))
    const size = Math.min(visible * box.width, page)
    if (size <= 0 && element !== document.body) continue
    const style = getComputedStyle(element)
    const where = element.tagName.toLowerCase()
    count(style.backgroundColor, element === document.body ? page : size, `${where} background`)
    // Text and borders count less than a filled area.
    count(style.color, Math.min(size, 4000), `${where} text`)
  }
  const total = Array.from(area.values()).reduce((sum, entry) => sum + entry.area, 0) || 1
  const colours = Array.from(area.entries())
    .sort((a, b) => b[1].area - a[1].area)
    .slice(0, 12)
    .map(([colour, entry]) => ({
      hex: colour,
      share: Math.round((entry.area / total) * 100) / 100,
      where: Array.from(entry.where).slice(0, 3).join(', '),
    }))
  const meta = (name: string) =>
    document.querySelector<HTMLMetaElement>(`meta[name="${name}"], meta[property="${name}"]`)
      ?.content ?? ''
  const theme = meta('theme-color')
  const icon = document.querySelector<HTMLLinkElement>(
    'link[rel~="icon"], link[rel="apple-touch-icon"]',
  )
  const themeColour = theme ? asHex(theme) : null
  probe.remove()
  return {
    title: document.title.slice(0, 200),
    description: (meta('description') || meta('og:description')).slice(0, 300),
    themeColour,
    icon: icon?.href.slice(0, 500) ?? null,
    variables,
    colours,
  }
}

/** A proxy for the browser that connects only to public addresses. */
export interface GuardProxy {
  /** The address of the proxy, for `--proxy-server`. */
  server: string
  close(): Promise<void>
}

export interface GuardProxyOptions {
  resolve?: Resolve
  /** True for an address that the browser must not reach. Default `privateAddress`. */
  blocked?: (address: string) => boolean
  /** The ports that the browser can reach. Default 80 and 443. */
  ports?: number[]
}

/** Sends a request of the browser on to `target` at the address `ip`, and the answer back. */
function forward(request: IncomingMessage, response: ServerResponse, target: URL, ip: string) {
  const headers: Record<string, string | string[] | undefined> = {
    ...request.headers,
    host: target.host,
  }
  delete headers['proxy-connection']
  delete headers['proxy-authorization']
  const upstream = httpRequest(
    {
      host: ip,
      port: target.port || '80',
      method: request.method,
      path: target.pathname + target.search,
      headers,
    },
    reply => {
      try {
        response.writeHead(reply.statusCode ?? 502, reply.headers)
      } catch {
        // A site can answer with a status or a header that Node does not write.
        upstream.destroy()
        response.writeHead(502).end()
        return
      }
      reply.pipe(response)
    },
  )
  upstream.on('error', () =>
    response.headersSent ? response.destroy() : response.writeHead(502).end(),
  )
  request.pipe(upstream)
}

/**
 * Starts a proxy on the loopback interface. The browser sends each request through it: the pages,
 * the redirects, the files of a page and the WebSockets. The proxy resolves each name, refuses a
 * name with a private address, and connects to the address that it checked. So a redirect or a
 * second answer of the name server cannot take the browser to a private address.
 */
export async function guardProxy(options: GuardProxyOptions = {}): Promise<GuardProxy> {
  const resolve = options.resolve ?? resolveAll
  const blocked = options.blocked ?? privateAddress
  const PORTS = new Set((options.ports ?? [80, 443]).map(String))
  const address = async (host: string): Promise<string | undefined> => {
    const bare = host.replace(/^\[|\]$/g, '')
    let found: string[]
    try {
      found = isIP(bare) ? [bare] : await resolve(bare)
    } catch {
      return undefined
    }
    if (found.length === 0 || found.some(blocked)) return undefined
    return found[0]
  }
  const server = createServer((request, response) => {
    void (async () => {
      let target: URL
      try {
        target = new URL(request.url ?? '')
      } catch {
        return response.writeHead(400).end()
      }
      const port = target.port || '80'
      const ip =
        target.protocol === 'http:' && PORTS.has(port) ? await address(target.hostname) : undefined
      if (!ip) return response.writeHead(403).end()
      forward(request, response, target, ip)
    })()
  })
  server.on('connect', (request: IncomingMessage, socket: Duplex, head: Buffer) => {
    // The browser can go away at each time, also before the proxy has the address.
    socket.on('error', () => socket.destroy())
    void (async () => {
      const match = /^(.+):(\d+)$/.exec(request.url ?? '')
      const ip = match && PORTS.has(match[2]!) ? await address(match[1]!) : undefined
      if (!match || !ip) {
        socket.end('HTTP/1.1 403 Forbidden\r\n\r\n')
        return
      }
      if (socket.destroyed) return
      const upstream = connect(Number(match[2]), ip, () => {
        socket.write('HTTP/1.1 200 Connection Established\r\n\r\n')
        if (head.length > 0) upstream.write(head)
        upstream.pipe(socket)
        socket.pipe(upstream)
      })
      upstream.on('error', () => socket.destroy())
      socket.on('close', () => upstream.destroy())
    })()
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const { port } = server.address() as AddressInfo
  return {
    server: `http://127.0.0.1:${port}`,
    close: () =>
      new Promise(resolveClose => {
        server.closeAllConnections()
        server.close(() => resolveClose())
      }),
  }
}

export interface BrowserInspectorOptions {
  /** Starts a browser with these arguments. */
  launch(args: string[]): Promise<Browser>
  resolve?: Resolve
  /** True for an address that the browser must not reach. Default `privateAddress`. */
  blocked?: (address: string) => boolean
  /** The ports that the browser can reach. Default 80 and 443. */
  ports?: number[]
  /** The longest time of one load in ms. Default 15 s. */
  timeoutMs?: number
}

/** Starts a browser that reaches the network only through `proxy`. */
const startBrowser = async (
  options: BrowserInspectorOptions,
  proxy: GuardProxy,
): Promise<Browser> =>
  options.launch([
    `--proxy-server=${proxy.server}`,
    // `<-loopback>` sends the names of the loopback through the proxy too, which refuses them.
    '--proxy-bypass-list=<-loopback>',
    // WebRTC uses the proxy too, or it does not connect. The headless shell of Chromium reads the
    // first name of this switch, and the full Chromium reads the second one.
    '--force-webrtc-ip-handling-policy=disable_non_proxied_udp',
    '--webrtc-ip-handling-policy=disable_non_proxied_udp',
    // The proxy looks up each name. The browser asks no name server.
    '--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1',
  ])

/** Opens `url` in a new context of `browser` and reads the page. */
async function loadReport(browser: Browser, url: URL, timeout: number): Promise<SiteReport> {
  const context = await browser.newContext({
    viewport: { width: 1280, height: 800 },
    acceptDownloads: false,
    serviceWorkers: 'block',
  })
  const page = await context.newPage()
  await page.goto(url.href, { waitUntil: 'load', timeout })
  await page.waitForTimeout(500)
  const data = await page.evaluate(readPage)
  const screenshot = await page.screenshot({ type: 'jpeg', quality: 60 })
  return { url: page.url(), ...data, screenshot: screenshot.toString('base64') }
}

/** The inspector with a headless Chromium. Each load has its own browser and its own proxy. */
export function browserInspector(options: BrowserInspectorOptions): SiteInspector {
  const resolve = options.resolve ?? resolveAll
  const blocked = options.blocked ?? privateAddress
  const timeoutMs = options.timeoutMs ?? 15_000
  return {
    async inspect(url, signal) {
      await publicAddresses(url.hostname, resolve, blocked)
      const proxy = await guardProxy({
        resolve,
        blocked,
        ...(options.ports ? { ports: options.ports } : {}),
      })
      // A browser that does not start leaves no proxy open.
      const browser = await startBrowser(options, proxy).catch(async (error: unknown) => {
        await proxy.close()
        throw error
      })
      const stop = () => void browser.close().catch(() => undefined)
      signal.addEventListener('abort', stop, { once: true })
      // The turn can stop while the browser starts, and then there is no event.
      if (signal.aborted) stop()
      const timer = setTimeout(stop, timeoutMs)
      try {
        return await loadReport(browser, url, timeoutMs)
      } catch (error) {
        if (signal.aborted) throw error
        throw new Error(
          `The site ${url.hostname} did not load in time, or it refused the browser.`,
          {
            cause: error,
          },
        )
      } finally {
        clearTimeout(timer)
        signal.removeEventListener('abort', stop)
        await browser.close().catch(() => undefined)
        await proxy.close()
      }
    },
  }
}
