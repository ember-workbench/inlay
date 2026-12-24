// The public HTTP part of the booking module, on the Fetch API (`Request` and `Response`). It has
// three routes. A request for any other path or method gets an error and reaches no operation.
import { BookingError } from './errors'
import type { BookingResult, BookingService } from './service'
import type { Instant, Visitor } from './types'

export interface BookingHandlerOptions {
  /** The path before the routes, for example `/booking`. Empty for the root. */
  basePath: string
  /**
   * The key of the client for the rate limit, for example its IP address. Only the host app
   * knows where the true address is: do not read a header that a client can set.
   */
  clientKey: (request: Request) => string
  /** The largest body of a booking request, in bytes. 8192 without it. */
  maxBodyBytes?: number
  /**
   * Gets each error with a status of 500 or more, for the server log. The `cause` of a booking
   * error can contain a secret of a port, so do not send it to a client.
   */
  onError?: (error: unknown) => void
}

const HTTP_ERRORS = {
  NOT_FOUND: { status: 404, message: 'No such route.' },
  METHOD_NOT_ALLOWED: { status: 405, message: 'This route does not accept this method.' },
  PAYLOAD_TOO_LARGE: { status: 413, message: 'The request body is too large.' },
  UNSUPPORTED_MEDIA_TYPE: { status: 415, message: 'The request body must be application/json.' },
  INTERNAL: { status: 500, message: 'The request failed.' },
} as const

const HEADERS = {
  'content-type': 'application/json; charset=utf-8',
  'cache-control': 'no-store',
  'x-content-type-options': 'nosniff',
}

const PAGE_ID = /^[A-Za-z0-9_-]{1,64}$/
// A date, a time and a zone: `2027-01-15T15:00:00Z` or `2027-01-15T10:00-05:00`.
const ISO = /^(\d{4})-(\d{2})-(\d{2})T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})$/

function json(status: number, body: unknown, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...HEADERS, ...headers } })
}

function httpError(code: keyof typeof HTTP_ERRORS, headers: Record<string, string> = {}): Response {
  const { status, message } = HTTP_ERRORS[code]
  return json(status, { error: { code, message } }, headers)
}

const invalid = (field: string): BookingError => new BookingError('INVALID_INPUT', { field })

/** The instant of an ISO time with a zone, or an `INVALID_INPUT` error for `field`. */
function instantOf(text: unknown, field: string): Instant {
  const match = typeof text === 'string' ? ISO.exec(text) : null
  const instant = match === null ? Number.NaN : Date.parse(match[0])
  // `Date.parse` moves 30 February to March. Refuse a day that the month does not have.
  if (match === null || Number.isNaN(instant) || Number(match[3]) > daysIn(match))
    throw invalid(field)
  return instant
}

function daysIn(match: RegExpExecArray): number {
  return new Date(Date.UTC(Number(match[1]), Number(match[2]), 0)).getUTCDate()
}

const iso = (instant: Instant): string => new Date(instant).toISOString()

/** A marker for a body that is larger than the limit. */
const TOO_LARGE = Symbol('too large')

/** The bytes of the body, or `TOO_LARGE`. It stops the read at the limit. */
async function readBody(request: Request, limit: number): Promise<Uint8Array | typeof TOO_LARGE> {
  const declared = request.headers.get('content-length')
  if (declared !== null && !(Number(declared) <= limit)) return TOO_LARGE
  if (request.body === null) return new Uint8Array()
  const reader = request.body.getReader()
  const chunks: Uint8Array[] = []
  let size = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    size += value.byteLength
    if (size > limit) {
      await reader.cancel()
      return TOO_LARGE
    }
    chunks.push(value)
  }
  return joined(chunks, size)
}

/** The bytes of `chunks` in one array of `size` bytes. */
function joined(chunks: readonly Uint8Array[], size: number): Uint8Array {
  const bytes = new Uint8Array(size)
  let offset = 0
  for (const chunk of chunks) {
    bytes.set(chunk, offset)
    offset += chunk.byteLength
  }
  return bytes
}

function parseBody(bytes: Uint8Array): { start: unknown; visitor: unknown } {
  let value: unknown
  try {
    value = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes))
  } catch {
    throw invalid('body')
  }
  if (typeof value !== 'object' || value === null || Array.isArray(value)) throw invalid('body')
  const { start, visitor, ...rest } = value as Record<string, unknown>
  if (Object.keys(rest).length > 0) throw invalid('body')
  return { start, visitor }
}

/**
 * Makes the public handler of a booking service. It has exactly three routes:
 *
 * - `GET {basePath}/pages/{pageId}` gives `{ page: { id, title, timeZone, slotMinutes,
 *   maxDaysAhead } }`.
 * - `GET {basePath}/pages/{pageId}/slots?from={ISO time}&to={ISO time}` gives
 *   `{ slots: [{ start, end }] }`.
 * - `POST {basePath}/pages/{pageId}/bookings` with the JSON body `{ start, visitor }` and an
 *   optional `Idempotency-Key` header gives `{ booking }` with the status 201.
 *
 * An error is `{ error: { code, message, field? } }`. The handler sets no CORS header, so a page
 * of a different origin cannot read a response or send a JSON body.
 */
export function createBookingHandler(
  service: BookingService,
  options: BookingHandlerOptions,
): (request: Request) => Promise<Response> {
  const base = options.basePath.replace(/\/+$/, '')
  if (base !== '' && !base.startsWith('/'))
    throw new TypeError('createBookingHandler: basePath must be empty or start with "/".')
  const maxBodyBytes = options.maxBodyBytes ?? 8192
  const prefix = `${base}/pages/`

  function clientKeyOf(request: Request): string {
    const key = options.clientKey(request)
    if (typeof key !== 'string' || key === '')
      throw new TypeError('createBookingHandler: clientKey gave no key.')
    return key.slice(0, 200)
  }

  async function slots(request: Request, url: URL, pageId: string): Promise<Response> {
    const one = (name: string): unknown => {
      const values = url.searchParams.getAll(name)
      return values.length === 1 ? values[0] : undefined
    }
    const range = { start: instantOf(one('from'), 'from'), end: instantOf(one('to'), 'to') }
    const found = await service.listSlots(pageId, range, { clientKey: clientKeyOf(request) })
    return json(200, { slots: found.map(slot => ({ start: iso(slot.start), end: iso(slot.end) })) })
  }

  async function summary(request: Request, pageId: string): Promise<Response> {
    const page = await service.pageSummary(pageId, { clientKey: clientKeyOf(request) })
    return json(200, {
      page: {
        id: page.id,
        title: page.title,
        timeZone: page.timeZone,
        slotMinutes: page.slotMinutes,
        maxDaysAhead: page.maxDaysAhead,
      },
    })
  }

  async function book(request: Request, pageId: string): Promise<Response> {
    const type = (request.headers.get('content-type') ?? '').split(';')[0] ?? ''
    if (type.trim().toLowerCase() !== 'application/json') return httpError('UNSUPPORTED_MEDIA_TYPE')
    const clientKey = clientKeyOf(request)
    const bytes = await readBody(request, maxBodyBytes)
    if (bytes === TOO_LARGE) return httpError('PAYLOAD_TOO_LARGE')
    const body = parseBody(bytes)
    const start = instantOf(body.start, 'start')
    const idempotencyKey = request.headers.get('idempotency-key')
    // The body is from a stranger. The service checks each field of the visitor.
    const result = await service.book(pageId, start, body.visitor as Visitor, {
      clientKey,
      ...(idempotencyKey === null ? {} : { idempotencyKey }),
    })
    return json(201, { booking: bookingBody(result) })
  }

  /** Runs a route that accepts one method. */
  const only = (method: string, request: Request, run: () => Promise<Response>) =>
    request.method === method ? run() : httpError('METHOD_NOT_ALLOWED', { allow: method })

  async function answer(request: Request): Promise<Response> {
    const url = new URL(request.url)
    if (!url.pathname.startsWith(prefix)) return httpError('NOT_FOUND')
    const [pageId = '', route, ...more] = url.pathname.slice(prefix.length).split('/')
    if (!PAGE_ID.test(pageId) || more.length > 0) return httpError('NOT_FOUND')
    if (route === undefined) return only('GET', request, () => summary(request, pageId))
    if (route === 'slots') return only('GET', request, () => slots(request, url, pageId))
    if (route === 'bookings') return only('POST', request, () => book(request, pageId))
    return httpError('NOT_FOUND')
  }

  return async function handle(request) {
    try {
      return await answer(request)
    } catch (error) {
      const known = error instanceof BookingError
      if (!known || error.status >= 500) options.onError?.(error)
      return known ? errorBody(error) : httpError('INTERNAL')
    }
  }
}

/** A booking as the visitor gets it. Each field by name, so no other field can pass. */
const bookingBody = (result: BookingResult) => ({
  id: result.bookingId,
  pageId: result.pageId,
  start: iso(result.start),
  end: iso(result.end),
  timeZone: result.timeZone,
  ...(result.meetingUrl === undefined ? {} : { meetingUrl: result.meetingUrl }),
  ...(result.meetingProvider === undefined ? {} : { meetingProvider: result.meetingProvider }),
})

/** The response of an error of the booking module. */
function errorBody({ code, message, field, retryAfterMs, status }: BookingError): Response {
  const headers: Record<string, string> = {}
  if (retryAfterMs !== undefined)
    headers['retry-after'] = String(Math.max(1, Math.ceil(retryAfterMs / 1000)))
  return json(
    status,
    { error: { code, message, ...(field === undefined ? {} : { field }) } },
    headers,
  )
}
