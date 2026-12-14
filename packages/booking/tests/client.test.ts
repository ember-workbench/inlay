import { beforeEach, describe, expect, it } from 'vitest'
import fc from 'fast-check'
import {
  BookingClientError,
  createBookingClient,
  createBookingHandler,
  createBookingService,
  createMemoryRateLimiter,
  safeMeetingUrl,
  visitorProblems,
} from '../src/index.ts'
import type { BookingClient, BookingLimits, Visitor } from '../src/index.ts'
import { FakeCalendar, FakeMeetings, MemoryBookingStore, manualClock } from '../src/testing.ts'
// The client type of `<Inlay::BookingPage>`. The addon types the client structurally.
import type { BookingPageClient } from '../../ember/src/booking.ts'
import { HOUR, at, page } from './fixtures.ts'

const NOW = at('2027-01-14T12:00:00Z')
const TEN = at('2027-01-15T15:00:00Z')
const BASE = 'https://book.example/booking'
const friday = { start: at('2027-01-15T00:00:00Z'), end: at('2027-01-16T00:00:00Z') }
const ada: Visitor = { name: 'Ada Lovelace', email: 'ada@example.com', note: 'Hello' }

let store: MemoryBookingStore
let calendar: FakeCalendar
let meetings: FakeMeetings
let client: BookingClient
let requests: Request[]

/** A client that talks to a real handler, with the ports in memory. */
function build(limits: Partial<BookingLimits> = {}): void {
  const service = createBookingService({
    calendar,
    meetings,
    store,
    now: manualClock(NOW).now,
    limits: {
      limiter: createMemoryRateLimiter(),
      bookPerClient: { limit: 100, windowMs: HOUR },
      bookPerPage: { limit: 100, windowMs: HOUR },
      ...limits,
    },
    newId: () => 'booking-1',
  })
  const handle = createBookingHandler(service, { basePath: '/booking', clientKey: () => 'c' })
  client = createBookingClient({
    baseUrl: BASE,
    fetch: (url, init) => {
      const request = new Request(url, init)
      requests.push(request.clone())
      return handle(request)
    },
  })
}

beforeEach(() => {
  requests = []
  store = new MemoryBookingStore([page()])
  calendar = new FakeCalendar()
  meetings = new FakeMeetings()
  build()
})

/** The error that `run` rejects with. */
async function failure(run: Promise<unknown>): Promise<BookingClientError> {
  try {
    await run
  } catch (error) {
    if (error instanceof BookingClientError) return error
    throw error
  }
  throw new Error('no error')
}

/** A client on a fetch function that gives `response` to each request. */
const answering = (response: () => Response | Promise<Response>): BookingClient =>
  createBookingClient({ baseUrl: BASE, fetch: async () => response() })

const jsonResponse = (status: number, body: unknown, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', ...headers },
  })

describe('page', () => {
  it('gives the summary of the page', async () => {
    expect(await client.page('intro')).toEqual({
      id: 'intro',
      title: 'Intro call',
      timeZone: 'America/New_York',
      slotMinutes: 60,
      maxDaysAhead: 365,
    })
    expect(requests.map(request => `${request.method} ${request.url}`)).toEqual([
      `GET ${BASE}/pages/intro`,
    ])
  })

  it('gives PAGE_NOT_FOUND for a page that does not exist', async () => {
    const error = await failure(client.page('nope'))
    expect([error.code, error.status]).toEqual(['PAGE_NOT_FOUND', 404])
  })

  it('encodes the page id, so it cannot change the path', async () => {
    const error = await failure(client.page('../x'))
    expect(requests[0]?.url).toBe(`${BASE}/pages/..%2Fx`)
    expect(error.code).toBe('NOT_FOUND')
  })
})

describe('slots', () => {
  it('gives the open slots as instants', async () => {
    const slots = await client.slots('intro', friday)
    expect(slots).toHaveLength(8)
    expect(slots[0]).toEqual({ start: at('2027-01-15T14:00:00Z'), end: at('2027-01-15T15:00:00Z') })
    expect(requests[0]?.url).toBe(
      `${BASE}/pages/intro/slots?from=2027-01-15T00%3A00%3A00.000Z&to=2027-01-16T00%3A00%3A00.000Z`,
    )
  })

  it('gives RATE_LIMITED with the time to wait', async () => {
    build({ listPerClient: { limit: 1, windowMs: HOUR } })
    await client.slots('intro', friday)
    const error = await failure(client.slots('intro', friday))
    expect([error.code, error.status, error.retryAfterMs]).toEqual(['RATE_LIMITED', 429, HOUR])
  })
})

describe('book', () => {
  it('books the slot and gives the booking with its meeting link', async () => {
    const booking = await client.book('intro', TEN, ada, { idempotencyKey: 'key-12345678' })
    expect(booking).toEqual({
      id: 'booking-1',
      pageId: 'intro',
      start: TEN,
      end: TEN + HOUR,
      timeZone: 'America/New_York',
      meetingUrl: 'https://meet.example/booking-1',
      meetingProvider: 'fake',
    })
    const request = requests[0]
    expect(request?.method).toBe('POST')
    expect(request?.headers.get('content-type')).toBe('application/json')
    expect(request?.headers.get('idempotency-key')).toBe('key-12345678')
    expect(await request?.json()).toEqual({ start: '2027-01-15T15:00:00.000Z', visitor: ada })
  })

  it('gives SLOT_TAKEN to the second visitor (FR-A4)', async () => {
    await client.book('intro', TEN, ada)
    const error = await failure(client.book('intro', TEN, { name: 'Bob', email: 'b@example.org' }))
    expect([error.code, error.status]).toEqual(['SLOT_TAKEN', 409])
  })

  it('gives INVALID_INPUT with the field', async () => {
    const error = await failure(client.book('intro', TEN, { name: 'Ada', email: 'nope' }))
    expect([error.code, error.field]).toEqual(['INVALID_INPUT', 'visitor.email'])
  })

  it('drops a meeting link that is not http or https', async () => {
    const bad = answering(() =>
      jsonResponse(201, {
        booking: {
          id: 'b',
          pageId: 'intro',
          start: '2027-01-15T15:00:00.000Z',
          end: '2027-01-15T16:00:00.000Z',
          timeZone: 'UTC',
          meetingUrl: 'javascript:alert(1)',
          meetingProvider: 'x',
        },
      }),
    )
    const booking = await bad.book('intro', TEN, ada)
    expect(booking.meetingUrl).toBeUndefined()
    expect(booking.meetingProvider).toBe('x')
  })
})

describe('errors', () => {
  it('gives NETWORK when the fetch fails', async () => {
    const offline = answering(() => Promise.reject(new TypeError('Failed to fetch')))
    const error = await failure(offline.page('intro'))
    expect([error.code, error.status]).toEqual(['NETWORK', 0])
  })

  it.each([
    ['text that is not JSON', () => new Response('<html>', { status: 200 })],
    ['a body of the wrong shape', () => jsonResponse(200, { page: { id: 5 } })],
    ['an error with an unknown code', () => jsonResponse(500, { error: { code: 'HACKED' } })],
    ['an error with no body', () => new Response('', { status: 502 })],
  ])('gives BAD_RESPONSE for %s', async (_name, response) => {
    const error = await failure(answering(response).page('intro'))
    expect(error.code).toBe('BAD_RESPONSE')
  })

  it('gives a fixed message with no text from the server', async () => {
    const error = await failure(
      answering(() =>
        jsonResponse(409, { error: { code: 'SLOT_TAKEN', message: '<b>evil</b>' } }),
      ).page('intro'),
    )
    expect(error.code).toBe('SLOT_TAKEN')
    expect(error.message).not.toContain('evil')
  })

  it('refuses slots with times that are not valid', async () => {
    const bad = answering(() => jsonResponse(200, { slots: [{ start: 'soon', end: 'later' }] }))
    expect((await failure(bad.slots('intro', friday))).code).toBe('BAD_RESPONSE')
  })
})

describe('checkVisitor', () => {
  it('gives the same fields as the server check', () => {
    expect(client.checkVisitor(ada)).toEqual([])
    expect(client.checkVisitor({ name: '', email: 'x', note: 'a\u0000' })).toEqual([
      'name',
      'email',
      'note',
    ])
  })

  it('agrees with the server for each visitor (property)', async () => {
    const text = fc.oneof(
      fc.string({ maxLength: 12 }),
      fc.constantFrom('', ' ', 'Ada', 'a\nb', 'a@b.co', 'ada@example.com', 'x'.repeat(101)),
    )
    await fc.assert(
      fc.asyncProperty(
        text,
        text,
        fc.option(text, { nil: undefined }),
        async (name, email, note) => {
          const visitor: Visitor = note === undefined ? { name, email } : { name, email, note }
          expect(client.checkVisitor(visitor)).toEqual(visitorProblems(visitor))
          store = new MemoryBookingStore([page()])
          calendar = new FakeCalendar()
          build()
          const result = await client.book('intro', TEN, visitor).then(
            () => 'booked',
            (error: unknown) =>
              error instanceof BookingClientError && error.code === 'INVALID_INPUT'
                ? (error.field ?? '')
                : 'other',
          )
          const problems = client.checkVisitor(visitor)
          expect(result).toBe(problems.length === 0 ? 'booked' : `visitor.${problems[0]}`)
        },
      ),
      { numRuns: 200 },
    )
  })
})

describe('the booking page of @inlay-ts/ember', () => {
  it('takes this client', () => {
    const forPage: BookingPageClient = client
    expect(forPage).toBe(client)
  })
})

describe('safeMeetingUrl', () => {
  it('keeps an http or https link and drops each other link', () => {
    expect(safeMeetingUrl('https://meet.example/a')).toBe('https://meet.example/a')
    expect(safeMeetingUrl('http://meet.example/a')).toBe('http://meet.example/a')
    for (const bad of [
      'javascript:alert(1)',
      'JAVASCRIPT:alert(1)',
      ' javascript:alert(1)',
      'data:text/html,x',
      '/relative',
      'mailto:a@example.com',
      '',
      5,
      undefined,
    ])
      expect(safeMeetingUrl(bad), String(bad)).toBeUndefined()
  })
})
