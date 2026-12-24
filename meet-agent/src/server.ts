// The server of the setup agent (ADR 0011). `POST /turn` takes one turn of the meet page and
// streams the events of the agent as newline-delimited JSON. The server keeps no conversation.
import { createServer } from 'node:http'
import type { IncomingMessage, Server, ServerResponse } from 'node:http'
import { AgentProtocolError, parseAgentTurn } from '@inlay-ts/core'
import type { AgentEvent, LinkPreview } from '@inlay-ts/core'
import { allowedOrigin } from '../../relay/src/origin.ts'
import { runTurn } from './agent.ts'
import type { Model } from './agent.ts'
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

export function createAgentServer(options: AgentServerOptions): AgentServer {
  const allowed = options.allowed ?? allowedOrigin
  const now = options.now ?? Date.now
  const windowMs = options.windowMs ?? 10 * 60 * 1000
  const turns = new Window(options.turns ?? 20, windowMs, now)
  const sites = new Window(options.sites ?? 6, windowMs, now)
  const previews = new Window(options.previews ?? 60, windowMs, now)
  const fetcher = options.fetcher ?? publicFetcher()
  /** The previews so far, by address: null for a page that gives none. The oldest goes first. */
  const known = new Map<string, LinkPreview | null>()
  const dailyTokens = options.dailyTokens ?? 2_000_000
  const forwarded = options.forwarded ?? true
  const turnMs = options.turnMs ?? 2 * 60 * 1000
  let day = ''
  let used = 0
  const budgetLeft = () => {
    const today = new Date(now()).toISOString().slice(0, 10)
    if (today !== day) {
      day = today
      used = 0
    }
    return used < dailyTokens
  }

  const cors = (origin: string | undefined, response: ServerResponse) => {
    if (!origin) return
    response.setHeader('access-control-allow-origin', origin)
    response.setHeader('vary', 'origin')
  }

  /** A reply of one event, before the stream starts. */
  const refuse = (response: ServerResponse, status: number, message: string, fallback: boolean) => {
    const event: AgentEvent = { type: 'error', message, fallback }
    response
      .writeHead(status, { 'content-type': 'application/x-ndjson' })
      .end(`${JSON.stringify(event)}\n`)
  }

  const http = createServer((request, response) => {
    const origin = request.headers.origin
    if (request.url === '/health') {
      response.writeHead(200, { 'content-type': 'text/plain' }).end('ok')
      return
    }
    const path = (request.url ?? '/').split('?')[0]
    if (path !== '/turn' && path !== '/unfurl') {
      response.writeHead(404).end()
      return
    }
    if (!allowed(origin)) {
      response.writeHead(403).end()
      return
    }
    cors(origin, response)
    if (path === '/unfurl') {
      if (request.method !== 'GET') response.writeHead(405, { allow: 'GET' }).end()
      else void handleUnfurl(request, response)
      return
    }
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
    void handleTurn(request, response)
  })

  const open = new Set<AbortController>()

  /** `GET /unfurl?url=`: the preview of a link of the chat, as JSON. 404 for a page with none. */
  async function handleUnfurl(request: IncomingMessage, response: ServerResponse) {
    const json = (status: number, body: unknown) =>
      response
        .writeHead(status, {
          'content-type': 'application/json',
          'cache-control': status === 200 ? 'private, max-age=3600' : 'no-store',
        })
        .end(JSON.stringify(body))
    let address: string
    try {
      const asked = new URL(request.url ?? '/', 'http://localhost').searchParams.get('url') ?? ''
      address = publicWebAddress(asked).href
    } catch {
      json(400, { error: 'The address is not a public web address.' })
      return
    }
    if (!known.has(address)) {
      if (!previews.take(clientAddress(request, forwarded))) {
        json(429, { error: 'Too many links. Wait some minutes.' })
        return
      }
      const abort = new AbortController()
      open.add(abort)
      const timer = setTimeout(() => abort.abort(), 6000)
      try {
        known.set(address, await unfurl(address, fetcher, abort.signal))
      } catch {
        // A page that does not load has no preview. The reason is not for the client.
        known.set(address, null)
      } finally {
        clearTimeout(timer)
        open.delete(abort)
      }
      if (known.size > 500) known.delete(known.keys().next().value as string)
    }
    const preview = known.get(address)
    if (preview) json(200, preview)
    else json(404, { error: 'The page has no preview.' })
  }

  async function handleTurn(request: IncomingMessage, response: ServerResponse) {
    const address = clientAddress(request, forwarded)
    let body: string
    try {
      body = await readBody(request)
    } catch (error) {
      refuse(response, 413, (error as Error).message, false)
      request.resume()
      return
    }
    let turn
    try {
      turn = parseAgentTurn(JSON.parse(body))
    } catch (error) {
      const message = error instanceof AgentProtocolError ? error.message : 'The turn is not JSON.'
      refuse(response, 400, message, false)
      return
    }
    if (!budgetLeft()) {
      refuse(response, 503, 'The agent has used its budget for today.', true)
      return
    }
    if (!turns.take(address)) {
      refuse(response, 429, 'Too many messages. Wait some minutes.', true)
      return
    }
    const abort = new AbortController()
    open.add(abort)
    const timer = setTimeout(() => abort.abort(), turnMs)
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
      await runTurn(
        turn,
        {
          model: options.model,
          inspector: options.inspector,
          calls: options.calls ?? 12,
          allowSite: () => sites.take(address),
          signal: abort.signal,
          // Each call counts at once, so a turn that fails or stops still uses the budget.
          onUsage: tokens => {
            used += tokens
            summary.tokens += tokens
          },
          onTool: name => summary.tools.push(name),
        },
        emit,
      )
    } catch (error) {
      options.onError?.(error)
      emit({
        type: 'error',
        message: abort.signal.aborted
          ? 'The agent took too long.'
          : 'The agent is not available now.',
        fallback: true,
      })
    } finally {
      clearTimeout(timer)
      open.delete(abort)
      response.end()
      options.onTurn?.(summary)
    }
  }

  return {
    http,
    close: () =>
      new Promise(resolve => {
        for (const abort of open) abort.abort()
        http.close(() => resolve())
        http.closeIdleConnections()
      }),
  }
}
