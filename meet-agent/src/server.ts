// The server of the setup agent (ADR 0011). `POST /turn` takes one turn of the meet page and
// streams the events of the agent as newline-delimited JSON. The server keeps no conversation.
import { createServer } from 'node:http'
import type { IncomingMessage, Server, ServerResponse } from 'node:http'
import { AgentProtocolError, parseAgentTurn } from '@inlay-ts/core'
import type { AgentEvent, AgentTurn, LinkPreview } from '@inlay-ts/core'
import { allowedOrigin } from '../../relay/src/origin.ts'
import { runTurn } from './agent.ts'
import type { Model, TurnOptions } from './agent.ts'
import type { SiteInspector } from './site.ts'
import { publicFetcher, publicWebAddress, unfurl } from './unfurl.ts'
import type { PageFetcher } from './unfurl.ts'

export interface AgentServerOptions {
  model: Model
  inspector: SiteInspector
  /** True for the `Origin` header of a page that can use the server. */
  allowed?: (origin: string | undefined) => boolean
  /** The most turns of one address in `windowMs`. Default 20. */
  turns?: number
  /** The most site loads of one address in `windowMs`. Default 6. */
  sites?: number
  /** Default 10 minutes. */
  windowMs?: number
  /** The most model tokens (in and out) of one UTC day. Default 2 000 000. */
  dailyTokens?: number
  /** The most model calls of one turn. Default 12. */
  calls?: number
  /** The longest time of one turn in ms. Default 2 minutes. */
  turnMs?: number
  /**
   * Trust the last address of `X-Forwarded-For`: the proxy of the host adds it (behind Railway).
   * A page can write the addresses before it, so they are not read. Default true.
   */
  forwarded?: boolean
  now?: () => number
  /** Gets each failure of the model, for the log. */
  onError?: (error: unknown) => void
  /** Gets a summary of each turn, for the log. It has no text of the host or of the agent. */
  onTurn?: (summary: TurnSummary) => void
  /** Gets the page of a link for `/unfurl`. A fetcher that reaches only public addresses without it. */
  fetcher?: PageFetcher
  /** The most new link previews for one client address in a window. 60 without it. */
  previews?: number
}

/** What one turn did: the tools that the model called, the tokens, and how the turn ended. */
export interface TurnSummary {
  tools: string[]
  tokens: number
  end: 'done' | 'error'
}

export interface AgentServer {
  http: Server
  close(): Promise<void>
}

/** The largest request: four images of 5 MB in base64, and the text. */
const MOST_BYTES = 28 * 1024 * 1024

/** Counts events of each key in a sliding window. */
class Window {
  readonly #times = new Map<string, number[]>()
  readonly most: number
  readonly ms: number
  readonly now: () => number

  constructor(most: number, ms: number, now: () => number) {
    this.most = most
    this.ms = ms
    this.now = now
  }

  /** Records one event and gives true, or gives false when the key has no events left. */
  take(key: string): boolean {
    const now = this.now()
    const times = (this.#times.get(key) ?? []).filter(time => now - time < this.ms)
    if (times.length >= this.most) {
      this.#times.set(key, times)
      return false
    }
    times.push(now)
    this.#times.set(key, times)
    if (this.#times.size > 10_000) this.#sweep(now)
    return true
  }

  #sweep(now: number) {
    for (const [key, times] of this.#times)
      if (times.every(time => now - time >= this.ms)) this.#times.delete(key)
  }
}

function clientAddress(request: IncomingMessage, forwarded: boolean): string {
  const header = request.headers['x-forwarded-for']
  const last = (Array.isArray(header) ? header.at(-1) : header)?.split(',').at(-1)?.trim()
  return (forwarded && last) || request.socket.remoteAddress || 'unknown'
}

async function readBody(request: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of request) {
    size += (chunk as Buffer).length
    if (size > MOST_BYTES) throw new AgentProtocolError('The turn is larger than 28 MB.')
    chunks.push(chunk as Buffer)
  }
  return Buffer.concat(chunks).toString('utf8')
}

/** Counts the tokens of each UTC day. */
class Budget {
  #day = ''
  #used = 0
  readonly most: number
  readonly now: () => number

  constructor(most: number, now: () => number) {
    this.most = most
    this.now = now
  }

  /** True when the day has tokens left. */
  left(): boolean {
    const today = new Date(this.now()).toISOString().slice(0, 10)
    if (today !== this.#day) {
      this.#day = today
      this.#used = 0
    }
    return this.#used < this.most
  }

  use(tokens: number): void {
    this.#used += tokens
  }
}

/** The work that is open: each has a time limit, and the close of the server stops it. */
class OpenWork {
  readonly #open = new Set<AbortController>()

  /** Starts a work of `ms` at most. `end` frees it. */
  start(ms: number): { abort: AbortController; end: () => void } {
    const abort = new AbortController()
    this.#open.add(abort)
    const timer = setTimeout(() => abort.abort(), ms)
    return {
      abort,
      end: () => {
        clearTimeout(timer)
        this.#open.delete(abort)
      },
    }
  }

  stop(): void {
    for (const abort of this.#open) abort.abort()
  }
}

/** A reply of one event, before the stream starts. */
function refuse(response: ServerResponse, status: number, message: string, fallback: boolean) {
  const event: AgentEvent = { type: 'error', message, fallback }
  response
    .writeHead(status, { 'content-type': 'application/x-ndjson' })
    .end(`${JSON.stringify(event)}\n`)
}

/** What the routes use. */
interface Routes {
  options: AgentServerOptions
  turnMs: number
  forwarded: boolean
  allowed: (origin: string | undefined) => boolean
  turns: Window
  sites: Window
  budget: Budget
  work: OpenWork
  previews: Previews
}

/** The previews of links, with a limit of new links for each client address. */
class Previews {
  /** The previews so far, by address: null for a page that gives none. The oldest goes first. */
  readonly #known = new Map<string, LinkPreview | null>()
  readonly limit: Window
  readonly fetcher: PageFetcher
  readonly work: OpenWork

  constructor(limit: Window, fetcher: PageFetcher, work: OpenWork) {
    this.limit = limit
    this.fetcher = fetcher
    this.work = work
  }

  /** The preview of `address`, null for none, or undefined when `client` has no links left. */
  async get(address: string, client: () => string): Promise<LinkPreview | null | undefined> {
    if (!this.#known.has(address)) {
      if (!this.limit.take(client())) return undefined
      this.#known.set(address, await this.#load(address))
      if (this.#known.size > 500) this.#known.delete(this.#known.keys().next().value as string)
    }
    return this.#known.get(address) ?? null
  }

  async #load(address: string): Promise<LinkPreview | null> {
    const { abort, end } = this.work.start(6000)
    try {
      return await unfurl(address, this.fetcher, abort.signal)
    } catch {
      // A page that does not load has no preview. The reason is not for the client.
      return null
    } finally {
      end()
    }
  }
}

function sendJson(response: ServerResponse, status: number, body: unknown): void {
  response
    .writeHead(status, {
      'content-type': 'application/json',
      'cache-control': status === 200 ? 'private, max-age=3600' : 'no-store',
    })
    .end(JSON.stringify(body))
}

/** `GET /unfurl?url=`: the preview of a link of the chat, as JSON. 404 for a page with none. */
async function handleUnfurl(request: IncomingMessage, response: ServerResponse, routes: Routes) {
  let address: string
  try {
    const asked = new URL(request.url ?? '/', 'http://localhost').searchParams.get('url') ?? ''
    address = publicWebAddress(asked).href
  } catch {
    sendJson(response, 400, { error: 'The address is not a public web address.' })
    return
  }
  const client = () => clientAddress(request, routes.forwarded)
  const preview = await routes.previews.get(address, client)
  if (preview === undefined)
    sendJson(response, 429, { error: 'Too many links. Wait some minutes.' })
  else if (preview) sendJson(response, 200, preview)
  else sendJson(response, 404, { error: 'The page has no preview.' })
}

/** The turn in the body of `request`, or undefined after a refusal. */
async function readTurn(
  request: IncomingMessage,
  response: ServerResponse,
): Promise<AgentTurn | undefined> {
  let body: string
  try {
    body = await readBody(request)
  } catch (error) {
    refuse(response, 413, (error as Error).message, false)
    request.resume()
    return undefined
  }
  try {
    return parseAgentTurn(JSON.parse(body))
  } catch (error) {
    const message = error instanceof AgentProtocolError ? error.message : 'The turn is not JSON.'
    refuse(response, 400, message, false)
    return undefined
  }
}

/** `POST /turn`: checks the turn and the limits, then streams the events of the agent. */
async function handleTurn(request: IncomingMessage, response: ServerResponse, routes: Routes) {
  const address = clientAddress(request, routes.forwarded)
  const turn = await readTurn(request, response)
  if (!turn) return
  if (!routes.budget.left()) {
    refuse(response, 503, 'The agent has used its budget for today.', true)
    return
  }
  if (!routes.turns.take(address)) {
    refuse(response, 429, 'Too many messages. Wait some minutes.', true)
    return
  }
  await streamTurn(turn, response, routes, address)
}

/** The options of a turn that count its tokens and its tools in `summary`. */
const turnOptions = ({ options, budget }: Routes, summary: TurnSummary): TurnOptions => ({
  model: options.model,
  inspector: options.inspector,
  calls: options.calls ?? 12,
  // Each call counts at once, so a turn that fails or stops still uses the budget.
  onUsage: tokens => {
    budget.use(tokens)
    summary.tokens += tokens
  },
  onTool: name => summary.tools.push(name),
})

/** Runs a turn of the client `address`, and streams its events. */
async function streamTurn(
  turn: AgentTurn,
  response: ServerResponse,
  routes: Routes,
  address: string,
) {
  const { options, work } = routes
  const { abort, end } = work.start(routes.turnMs)
  response.on('close', () => {
    if (!response.writableFinished) abort.abort()
  })
  response.writeHead(200, {
    'content-type': 'application/x-ndjson',
    'cache-control': 'no-store',
    'x-accel-buffering': 'no',
  })
  const summary: TurnSummary = { tools: [], tokens: 0, end: 'error' }
  const emit = (event: AgentEvent) => {
    if (event.type === 'done' || event.type === 'error') summary.end = event.type
    if (!response.writableEnded) response.write(`${JSON.stringify(event)}\n`)
  }
  try {
    const limits = { allowSite: () => routes.sites.take(address), signal: abort.signal }
    await runTurn(turn, { ...turnOptions(routes, summary), ...limits }, emit)
  } catch (error) {
    options.onError?.(error)
    const message = abort.signal.aborted
      ? 'The agent took too long.'
      : 'The agent is not available now.'
    emit({ type: 'error', message, fallback: true })
  } finally {
    end()
    response.end()
    options.onTurn?.(summary)
  }
}

/** The answer to each method of `/turn`. */
function answerTurn(request: IncomingMessage, response: ServerResponse, routes: Routes): void {
  if (request.method === 'OPTIONS') {
    response
      .writeHead(204, {
        'access-control-allow-methods': 'POST',
        'access-control-allow-headers': 'content-type',
        'access-control-max-age': '600',
      })
      .end()
    return
  }
  if (request.method !== 'POST') {
    response.writeHead(405, { allow: 'POST, OPTIONS' }).end()
    return
  }
  void handleTurn(request, response, routes)
}

/** The answer to a request of a path that the pages use, after the check of the page. */
function answerPage(request: IncomingMessage, response: ServerResponse, routes: Routes): void {
  const origin = request.headers.origin
  if (!routes.allowed(origin)) {
    response.writeHead(403).end()
    return
  }
  if (origin) {
    response.setHeader('access-control-allow-origin', origin)
    response.setHeader('vary', 'origin')
  }
  if (pathOf(request) === '/turn') answerTurn(request, response, routes)
  else if (request.method !== 'GET') response.writeHead(405, { allow: 'GET' }).end()
  else void handleUnfurl(request, response, routes)
}

const pathOf = (request: IncomingMessage) => (request.url ?? '/').split('?')[0]

function answer(request: IncomingMessage, response: ServerResponse, routes: Routes): void {
  if (request.url === '/health') {
    response.writeHead(200, { 'content-type': 'text/plain' }).end('ok')
    return
  }
  const path = pathOf(request)
  if (path === '/turn' || path === '/unfurl') answerPage(request, response, routes)
  else response.writeHead(404).end()
}

/** The limits of one client address: its turns, and the sites that its turns load. */
const limitsOf = (options: AgentServerOptions, window: (most: number) => Window) => ({
  turns: window(options.turns ?? 20),
  sites: window(options.sites ?? 6),
})

/** The routes of a server with `options`, each limit with its default. */
function routesOf(options: AgentServerOptions): Routes {
  const now = options.now ?? Date.now
  const windowMs = options.windowMs ?? 10 * 60 * 1000
  const window = (most: number) => new Window(most, windowMs, now)
  const work = new OpenWork()
  return {
    options,
    turnMs: options.turnMs ?? 2 * 60 * 1000,
    forwarded: options.forwarded ?? true,
    allowed: options.allowed ?? allowedOrigin,
    ...limitsOf(options, window),
    budget: new Budget(options.dailyTokens ?? 2_000_000, now),
    work,
    previews: new Previews(
      window(options.previews ?? 60),
      options.fetcher ?? publicFetcher(),
      work,
    ),
  }
}

export function createAgentServer(options: AgentServerOptions): AgentServer {
  const routes = routesOf(options)
  const http = createServer((request, response) => answer(request, response, routes))
  return {
    http,
    close: () =>
      new Promise(resolve => {
        routes.work.stop()
        http.close(() => resolve())
        http.closeIdleConnections()
      }),
  }
}
