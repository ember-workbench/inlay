// The HTTP routes of the share links (codes.ts): make a code, read a code, the card picture, and
// the page of a link. The meet server (docs-app/meet/Caddyfile) sends `/<code>` and `/og/*` here.
import type { IncomingMessage, ServerResponse } from 'node:http'
import { allowedOrigin } from './origin.ts'
import { pathOf } from './path.ts'
import { CODE } from './codes.ts'
import type { CodeCard, CodeInfo, Codes } from './codes.ts'

/** The bytes of a POST body: the card and a picture of up to 300 KiB in base64. */
const MAX_BODY_BYTES = 512 * 1024

export interface ShareOptions {
  codes: Codes
  /** The site of the links, for example `https://meet.inlay.ember-workbench.dev`. */
  meetOrigin: string
  /** The `index.html` of the meet page. */
  meetIndex: () => Promise<string>
  onError: (error: unknown) => void
}

const escape = (value: string) =>
  value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

function cors(req: IncomingMessage, res: ServerResponse): boolean {
  const origin = req.headers.origin
  if (!allowedOrigin(origin)) return false
  res.setHeader('access-control-allow-origin', origin)
  res.setHeader('vary', 'Origin')
  return true
}

function json(res: ServerResponse, status: number, body: unknown) {
  res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body))
}

async function readBody(req: IncomingMessage): Promise<string | undefined> {
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of req) {
    size += (chunk as Buffer).length
    if (size > MAX_BODY_BYTES) return undefined
    chunks.push(chunk as Buffer)
  }
  return Buffer.concat(chunks).toString('utf8')
}

/** The card from a POST body, with the picture as bytes. Undefined for a body that is not JSON. */
function cardOf(body: string): CodeCard | undefined {
  try {
    const data = JSON.parse(body) as CodeCard & { image?: string }
    if (typeof data !== 'object' || data === null) return undefined
    const image = typeof data.image === 'string' ? Buffer.from(data.image, 'base64') : undefined
    return { ...data, image }
  } catch {
    return undefined
  }
}

/** `Mountain`: the name of the time in `zone`, as the setup page of the meet page writes it. */
function zoneName(zone: string, at: number): string {
  if (zone === 'UTC') return zone
  const name = new Intl.DateTimeFormat('en-US', { timeZone: zone, timeZoneName: 'longGeneric' })
    .formatToParts(at)
    .find(part => part.type === 'timeZoneName')?.value
  return name?.replace(/ (?:Standard )?Time$/, '') ?? zone
}

/** `Mon Dec 21, 10:00 to 10:45 AM Pacific · Join on Inlay Meet` */
export function cardDescription(info: Pick<CodeInfo, 'start' | 'time'>): string {
  const join = 'Join on Inlay Meet'
  if (info.start === undefined || !info.time) return join
  const { zone, minutes } = info.time
  const write = (at: number, options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat('en-US', { timeZone: zone, ...options }).format(at)
  const clock = (at: number) => write(at, { hour: 'numeric', minute: '2-digit' })
  const start = info.start
  const day = `${write(start, { weekday: 'short' })} ${write(start, { month: 'short', day: 'numeric' })}`
  const from = clock(start)
  const to = clock(start + minutes * 60_000)
  // `10:00 AM` and `10:45 AM` give `10:00 to 10:45 AM`.
  const first = from.slice(-2) === to.slice(-2) ? from.slice(0, -3) : from
  return `${day}, ${first} to ${to} ${zoneName(zone, start)} · ${join}`
}

/** The meet page with the card of `info` in its head, in the place of the tags of the plain page. */
export function sharePage(index: string, info: CodeInfo, meetOrigin: string): string {
  const title = escape(info.title || 'Join the meeting')
  const url = `${meetOrigin}/${info.code}`
  const tags = [
    `<title>${title} · Inlay Meet</title>`,
    `<meta property="og:type" content="website" />`,
    `<meta property="og:site_name" content="Inlay Meet" />`,
    `<meta property="og:title" content="${title}" />`,
    `<meta property="og:description" content="${escape(cardDescription(info))}" />`,
    `<meta property="og:url" content="${escape(url)}" />`,
    ...(info.image
      ? [
          `<meta property="og:image" content="${escape(`${meetOrigin}/og/${info.code}.png`)}" />`,
          `<meta property="og:image:width" content="1200" />`,
          `<meta property="og:image:height" content="630" />`,
          `<meta name="twitter:card" content="summary_large_image" />`,
        ]
      : [`<meta name="twitter:card" content="summary" />`]),
  ].join('\n    ')
  return (
    index
      .replace(/<meta\s+(?:property|name)="(?:og|twitter):[^"]*"[^>]*>\s*/g, '')
      // A function: a text has patterns, so a title with `$&` would change the page.
      .replace(/<title>[^<]*<\/title>/, () => tags)
  )
}

type Route = (
  req: IncomingMessage,
  res: ServerResponse,
  match: RegExpExecArray,
  options: ShareOptions,
) => Promise<void> | void

/** POST makes a code (OPTIONS is its preflight). Only a page on the list of the relay. */
const makeRoute: Route = (req, res, _match, { codes }) => {
  if (!cors(req, res)) return void res.writeHead(403).end()
  if (req.method === 'OPTIONS') {
    res.setHeader('access-control-allow-methods', 'POST, GET')
    res.setHeader('access-control-allow-headers', 'content-type')
    return void res.writeHead(204).end()
  }
  if (req.method !== 'POST') return void res.writeHead(405).end()
  return readBody(req).then(async body => {
    const card = body === undefined ? undefined : cardOf(body)
    if (!card) return json(res, 400, { error: 'The body is not a card.' })
    const made = await codes.create(card)
    json(res, made.ok ? 200 : 400, made.ok ? { code: made.code } : { error: made.error })
  })
}

/** GET the room and the card of a code. */
const readRoute: Route = async (req, res, match, { codes }) => {
  if (!cors(req, res)) return void res.writeHead(403).end()
  const info = await codes.find(match[1]!)
  json(res, info ? 200 : 404, info ?? { error: 'No such link.' })
}

/** GET the card picture. */
const imageRoute: Route = async (_req, res, match, { codes }) => {
  const bytes = await codes.image(match[1]!)
  if (!bytes) return void res.writeHead(404).end()
  res
    .writeHead(200, { 'content-type': 'image/png', 'cache-control': 'public, max-age=300' })
    .end(bytes)
}

/** GET the page of a link: the meet page with the card in its head. */
const pageRoute: Route = async (_req, res, match, options) => {
  const code = match[1]!
  const [index, info] = await Promise.all([
    options.meetIndex(),
    CODE.test(code) ? options.codes.find(code) : undefined,
  ])
  const headers = { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-cache' }
  if (!info) return void res.writeHead(404, headers).end(index)
  res.writeHead(200, headers).end(sharePage(index, info, options.meetOrigin))
}

/** Each route: its path, the methods that it answers, and its handler. */
const ROUTES: readonly [RegExp, readonly string[], Route][] = [
  [/^\/api\/codes$/, ['POST', 'OPTIONS', 'GET', 'PUT', 'DELETE'], makeRoute],
  [/^\/api\/codes\/([^/]+)$/, ['GET'], readRoute],
  [/^\/og\/([^/]+)\.png$/, ['GET'], imageRoute],
  [/^\/share\/([^/]+)$/, ['GET'], pageRoute],
]

/**
 * Answers a request of the share routes: true when it did. `/api/codes` (POST), `/api/codes/<code>`,
 * `/og/<code>.png` and `/share/<code>`.
 */
export function handleShare(
  req: IncomingMessage,
  res: ServerResponse,
  options: ShareOptions,
): boolean {
  const path = pathOf(req)
  for (const [pattern, methods, route] of ROUTES) {
    const match = pattern.exec(path)
    if (!match || !methods.includes(req.method ?? 'GET')) continue
    Promise.resolve(route(req, res, match, options)).catch((error: unknown) => {
      options.onError(error)
      if (!res.headersSent) res.writeHead(500).end()
    })
    return true
  }
  return false
}

/** The `index.html` of the meet page from `url`, kept for a minute. */
export function cachedIndex(url: string, now: () => number = Date.now): () => Promise<string> {
  let kept: { html: string; at: number } | undefined
  return async () => {
    if (kept && now() - kept.at < 60_000) return kept.html
    const response = await fetch(url)
    if (!response.ok) throw new Error(`The meet page answered ${response.status}.`)
    kept = { html: await response.text(), at: now() }
    return kept.html
  }
}
