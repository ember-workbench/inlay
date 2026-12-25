// A small typed client for the public routes of `createBookingHandler`, for the browser. It reads
// each response strictly: a body of a different shape is an error, not data.
import type { BookingErrorCode } from './errors'
import type { PageSummary } from './service'
import { visitorProblems } from './visitor'
import type { VisitorField } from './visitor'
import type { Instant, Slot, TimeRange, Visitor } from './types'

/** The codes of a `BookingClientError`. */
export type BookingClientErrorCode =
  | BookingErrorCode
  | 'NOT_FOUND'
  | 'METHOD_NOT_ALLOWED'
  | 'PAYLOAD_TOO_LARGE'
  | 'UNSUPPORTED_MEDIA_TYPE'
  | 'INTERNAL'
  /** The request did not get a response. */
  | 'NETWORK'
  /** The response is not one that the handler gives. */
  | 'BAD_RESPONSE'

const SERVER_CODES: ReadonlySet<string> = new Set([
  'INVALID_INPUT',
  'PAGE_NOT_FOUND',
  'SLOT_UNAVAILABLE',
  'SLOT_TAKEN',
  'IDEMPOTENCY_CONFLICT',
  'BOOKING_IN_PROGRESS',
  'RATE_LIMITED',
  'INVALID_PAGE',
  'CALENDAR_FAILED',
  'MEETING_FAILED',
  'NOT_FOUND',
  'METHOD_NOT_ALLOWED',
  'PAYLOAD_TOO_LARGE',
  'UNSUPPORTED_MEDIA_TYPE',
  'INTERNAL',
])

/**
 * An error of a request of the client. Its message is fixed text: it has no text from the
 * server.
 */
export class BookingClientError extends Error {
  readonly status: number
  /** For `INVALID_INPUT`: the name of the field, for example `visitor.email`. */
  readonly field?: string
  /** For `RATE_LIMITED`: the time to wait, from the `Retry-After` header. */
  readonly retryAfterMs?: number

  constructor(
    readonly code: BookingClientErrorCode,
    details: { status?: number; field?: string; retryAfterMs?: number; cause?: unknown } = {},
  ) {
    super(
      `The booking request failed: ${code}.`,
      details.cause === undefined ? undefined : { cause: details.cause },
    )
    this.name = 'BookingClientError'
    this.status = details.status ?? 0
    if (details.field !== undefined) this.field = details.field
    if (details.retryAfterMs !== undefined) this.retryAfterMs = details.retryAfterMs
  }
}

/** A booking, as the visitor gets it. */
export interface ClientBooking {
  id: string
  pageId: string
  start: Instant
  end: Instant
  /** The IANA time zone of the booking page. */
  timeZone: string
  /** The link of the meeting. Only an `http` or `https` link. */
  meetingUrl?: string
  meetingProvider?: string
}

/** The fetch function of the client. The global `fetch` has this shape. */
export type BookingFetch = (url: string, init?: RequestInit) => Promise<Response>

export interface BookingClientOptions {
  /**
   * The URL of the handler: its origin and its base path, for example
   * `https://example.com/booking`, or only the base path (`/booking`) in a browser.
   */
  baseUrl: string
  /** The global `fetch` without it. */
  fetch?: BookingFetch
}

export interface BookingClient {
  /** The title, the time zone and the slot length of a page. */
  page(pageId: string): Promise<PageSummary>
  /** The open slots of a page that start in `range`. */
  slots(pageId: string, range: TimeRange): Promise<Slot[]>
  /** Books the slot that starts at `start`. */
  book(
    pageId: string,
    start: Instant,
    visitor: Visitor,
    options?: { idempotencyKey?: string },
  ): Promise<ClientBooking>
  /** The fields that the server refuses, with the same rules as the server. */
  checkVisitor(visitor: Visitor): VisitorField[]
}

/** `url` when it is an `http` or `https` link, and `undefined` for each other value. */
export function safeMeetingUrl(url: unknown): string | undefined {
  if (typeof url !== 'string') return undefined
  let parsed: URL
  try {
    parsed = new URL(url)
  } catch {
    return undefined
  }
  return parsed.protocol === 'https:' || parsed.protocol === 'http:' ? parsed.href : undefined
}

const bad = (cause?: unknown): BookingClientError =>
  new BookingClientError('BAD_RESPONSE', cause === undefined ? {} : { cause })

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

/** The object in the field `name` of `body`, or undefined. */
function recordIn(body: unknown, name: string): Record<string, unknown> | undefined {
  const value = isRecord(body) ? body[name] : undefined
  return isRecord(value) ? value : undefined
}

function text(value: unknown): string {
  if (typeof value !== 'string') throw bad()
  return value
}

function count(value: unknown): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0) throw bad()
  return value
}

function instant(value: unknown): Instant {
  const parsed = typeof value === 'string' ? Date.parse(value) : Number.NaN
  if (Number.isNaN(parsed)) throw bad()
  return parsed
}

function pageOf(body: unknown): PageSummary {
  const page = recordIn(body, 'page')
  if (page === undefined) throw bad()
  const { id, title, timeZone, slotMinutes, maxDaysAhead } = page
  return {
    id: text(id),
    title: text(title),
    timeZone: text(timeZone),
    slotMinutes: count(slotMinutes),
    maxDaysAhead: count(maxDaysAhead),
  }
}

function slotsOf(body: unknown): Slot[] {
  if (!isRecord(body) || !Array.isArray(body.slots)) throw bad()
  return body.slots.map((slot: unknown) => {
    if (!isRecord(slot)) throw bad()
    return { start: instant(slot.start), end: instant(slot.end) }
  })
}

function bookingOf(body: unknown): ClientBooking {
  const booking = recordIn(body, 'booking')
  if (booking === undefined) throw bad()
  const { id, pageId, start, end, timeZone, meetingUrl, meetingProvider } = booking
  const link = safeMeetingUrl(meetingUrl)
  return {
    id: text(id),
    pageId: text(pageId),
    start: instant(start),
    end: instant(end),
    timeZone: text(timeZone),
    ...(link === undefined ? {} : { meetingUrl: link }),
    ...(typeof meetingProvider === 'string' ? { meetingProvider } : {}),
  }
}

/** The error of a response with a status that is not 2xx. */
async function errorOf(response: Response): Promise<BookingClientError> {
  let body: unknown
  try {
    body = await response.json()
  } catch (cause) {
    return bad(cause)
  }
  const error = recordIn(body, 'error')
  const code = error?.code
  if (typeof code !== 'string' || !SERVER_CODES.has(code)) return bad()
  const field = typeof error?.field === 'string' ? error.field : undefined
  return new BookingClientError(code as BookingClientErrorCode, {
    status: response.status,
    ...(field === undefined ? {} : { field }),
    ...retryAfterOf(response.headers),
  })
}

/** The time to wait, from a `Retry-After` header with a number of seconds. */
function retryAfterOf(headers: Headers): { retryAfterMs?: number } {
  const seconds = Number(headers.get('retry-after'))
  const valid = headers.has('retry-after') && Number.isFinite(seconds) && seconds >= 0
  return valid ? { retryAfterMs: seconds * 1000 } : {}
}

/** Makes a client for the public routes of `createBookingHandler`. */
export function createBookingClient(options: BookingClientOptions): BookingClient {
  const base = options.baseUrl.replace(/\/+$/, '')
  const send: BookingFetch = options.fetch ?? ((url, init) => fetch(url, init))
  const pagePath = (pageId: string) => `${base}/pages/${encodeURIComponent(pageId)}`

  async function call<T>(url: string, init: RequestInit, read: (body: unknown) => T): Promise<T> {
    let response: Response
    try {
      response = await send(url, { ...init, credentials: 'same-origin' })
    } catch (cause) {
      throw new BookingClientError('NETWORK', { cause })
    }
    if (!response.ok) throw await errorOf(response)
    let body: unknown
    try {
      body = await response.json()
    } catch (cause) {
      throw bad(cause)
    }
    return read(body)
  }

  return {
    page: pageId => call(pagePath(pageId), { method: 'GET' }, pageOf),

    slots: (pageId, range) => {
      const query = new URLSearchParams({
        from: new Date(range.start).toISOString(),
        to: new Date(range.end).toISOString(),
      })
      return call(`${pagePath(pageId)}/slots?${query.toString()}`, { method: 'GET' }, slotsOf)
    },

    book: (pageId, start, visitor, bookOptions = {}) =>
      call(
        `${pagePath(pageId)}/bookings`,
        {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            ...(bookOptions.idempotencyKey === undefined
              ? {}
              : { 'idempotency-key': bookOptions.idempotencyKey }),
          },
          body: JSON.stringify({ start: new Date(start).toISOString(), visitor }),
        },
        bookingOf,
      ),

    checkVisitor: visitor => visitorProblems(visitor),
  }
}
