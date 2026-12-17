import { beforeEach, describe, expect, it } from 'vitest'
import {
  createBookingHandler,
  createBookingService,
  createMemoryRateLimiter,
} from '../src/index.ts'
import type { BookingLimits, BookingService } from '../src/index.ts'
import { FakeCalendar, FakeMeetings, MemoryBookingStore, manualClock } from '../src/testing.ts'
import { HOUR, at, page } from './fixtures.ts'

const NOW = at('2027-01-14T12:00:00Z')
const ORIGIN = 'https://book.example'
const SLOTS = `${ORIGIN}/booking/pages/intro/slots?from=2027-01-15T00:00:00Z&to=2027-01-16T00:00:00Z`
const BOOKINGS = `${ORIGIN}/booking/pages/intro/bookings`
const ada = { name: 'Ada Lovelace', email: 'ada@example.com', note: 'Hello' }

let store: MemoryBookingStore
let calendar: FakeCalendar
let service: BookingService
let handle: (request: Request) => Promise<Response>
let errors: unknown[]

function build(
  limits: Partial<BookingLimits> = {},
  wrap: (inner: BookingService) => BookingService = s => s,
): void {
  service = wrap(
    createBookingService({
      calendar,
      meetings: new FakeMeetings(),
      store,
      now: manualClock(NOW).now,
      limits: {
        limiter: createMemoryRateLimiter(),
        bookPerClient: { limit: 100, windowMs: HOUR },
        bookPerPage: { limit: 100, windowMs: HOUR },
        ...limits,
      },
      newId: () => 'booking-1',
    }),
  )
  handle = createBookingHandler(service, {
    basePath: '/booking',
    clientKey: request => request.headers.get('x-test-client') ?? 'client-1',
    onError: error => errors.push(error),
  })
}

beforeEach(() => {
  errors = []
  store = new MemoryBookingStore([page()])
  calendar = new FakeCalendar()
  build()
})

const post = (body: unknown, headers: Record<string, string> = {}, url = BOOKINGS): Request =>
  new Request(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  })
const booking = (changes: object = {}): object => ({
  start: '2027-01-15T15:00:00Z',
  visitor: ada,
  ...changes,
})

/** The status and the JSON body of a response. Each response of the handler is JSON. */
async function read(
  response: Response,
): Promise<{ status: number; body: Record<string, unknown> }> {
  expect(response.headers.get('content-type')).toBe('application/json; charset=utf-8')
  expect(response.headers.get('cache-control')).toBe('no-store')
  expect(response.headers.get('x-content-type-options')).toBe('nosniff')
  return { status: response.status, body: (await response.json()) as Record<string, unknown> }
}
const errorOf = async (response: Response): Promise<[number, unknown]> => {
  const { status, body } = await read(response)
  expect(Object.keys(body)).toEqual(['error'])
  return [status, (body.error as { code: unknown }).code]
}

describe('GET page', () => {
  const PAGE = `${ORIGIN}/booking/pages/intro`

  it('gives the title, the time zone and the slot length of the page, and nothing more', async () => {
    calendar.busy.push({ start: at('2027-01-15T15:00:00Z'), end: at('2027-01-15T16:00:00Z') })
    const { status, body } = await read(await handle(new Request(PAGE)))
    expect(status).toBe(200)
    expect(body).toEqual({
      page: {
        id: 'intro',
        title: 'Intro call',
        timeZone: 'America/New_York',
        slotMinutes: 60,
        maxDaysAhead: 365,
      },
    })
    expect(JSON.stringify(body)).not.toMatch(/owner-1|acme/)
    expect(calendar.queries).toEqual([])
  })

  it('gives 404 for a page that does not exist', async () => {
    const response = await handle(new Request(`${ORIGIN}/booking/pages/nope`))
    expect(await errorOf(response)).toEqual([404, 'PAGE_NOT_FOUND'])
  })

  it('counts in the list limit of the client key', async () => {
    build({ listPerClient: { limit: 1, windowMs: HOUR } })
    expect((await handle(new Request(PAGE))).status).toBe(200)
    expect(await errorOf(await handle(new Request(SLOTS)))).toEqual([429, 'RATE_LIMITED'])
  })
})

describe('GET slots', () => {
  it('gives the open slots as ISO times, and nothing else', async () => {
    calendar.busy.push({ start: at('2027-01-15T15:00:00Z'), end: at('2027-01-15T16:00:00Z') })
    const { status, body } = await read(await handle(new Request(SLOTS)))
    expect(status).toBe(200)
    expect(Object.keys(body)).toEqual(['slots'])
    const slots = body.slots as object[]
    expect(slots).toHaveLength(7)
    expect(slots[0]).toEqual({ start: '2027-01-15T14:00:00.000Z', end: '2027-01-15T15:00:00.000Z' })
  })

  it('accepts a time with an offset', async () => {
    const url = `${ORIGIN}/booking/pages/intro/slots?from=${encodeURIComponent('2027-01-15T09:00:00-05:00')}&to=${encodeURIComponent('2027-01-15T11:00-05:00')}`
    const { body } = await read(await handle(new Request(url)))
    expect(body.slots).toHaveLength(2)
  })

  it.each([
    ['no range', ''],
    ['no end', '?from=2027-01-15T00:00:00Z'],
    ['a date with no time', '?from=2027-01-15&to=2027-01-16'],
    ['a time with no zone', '?from=2027-01-15T00:00:00&to=2027-01-16T00:00:00'],
    ['a number', '?from=0&to=1800000000000'],
    ['a date that does not exist', '?from=2027-02-30T00:00:00Z&to=2027-03-02T00:00:00Z'],
    ['two starts', '?from=2027-01-15T00:00:00Z&from=2027-01-15T01:00:00Z&to=2027-01-16T00:00:00Z'],
    ['an end before the start', '?from=2027-01-16T00:00:00Z&to=2027-01-15T00:00:00Z'],
    ['a range that is too long', '?from=2027-01-15T00:00:00Z&to=2028-01-15T00:00:00Z'],
  ])('refuses %s', async (_name, query) => {
    const response = await handle(new Request(`${ORIGIN}/booking/pages/intro/slots${query}`))
    expect(await errorOf(response)).toEqual([400, 'INVALID_INPUT'])
    expect(calendar.queries).toEqual([])
  })

  it('gives 404 for a page that does not exist', async () => {
    const response = await handle(new Request(SLOTS.replace('intro', 'nope')))
    expect(await errorOf(response)).toEqual([404, 'PAGE_NOT_FOUND'])
  })

  it('gives the client key to the service for the rate limit', async () => {
    build({ listPerClient: { limit: 1, windowMs: HOUR } })
    expect((await handle(new Request(SLOTS))).status).toBe(200)
    const limited = await handle(new Request(SLOTS))
    expect(limited.headers.get('retry-after')).toBe('3600')
    expect(await errorOf(limited)).toEqual([429, 'RATE_LIMITED'])
    const other = await handle(new Request(SLOTS, { headers: { 'x-test-client': 'client-2' } }))
    expect(other.status).toBe(200)
  })
})

describe('POST bookings', () => {
  it('books the slot and gives the booking with its meeting link', async () => {
    const { status, body } = await read(await handle(post(booking())))
    expect(status).toBe(201)
    expect(body).toEqual({
      booking: {
        id: 'booking-1',
        pageId: 'intro',
        start: '2027-01-15T15:00:00.000Z',
        end: '2027-01-15T16:00:00.000Z',
        timeZone: 'America/New_York',
        meetingUrl: 'https://meet.example/booking-1',
        meetingProvider: 'fake',
      },
    })
    expect(calendar.events[0]?.event.visitor).toEqual(ada)
  })

  it('gives 409 and SLOT_TAKEN to the second visitor (FR-A4)', async () => {
    await handle(post(booking()))
    const { status, body } = await read(
      await handle(post(booking({ visitor: { name: 'Bob', email: 'bob@example.org' } }))),
    )
    expect(status).toBe(409)
    expect(body).toEqual({
      error: {
        code: 'SLOT_TAKEN',
        message: 'This slot is no longer free. Choose a different slot.',
      },
    })
  })

  it('reads the idempotency key from the Idempotency-Key header', async () => {
    const headers = { 'idempotency-key': 'key-0123456789' }
    const first = await read(await handle(post(booking(), headers)))
    const second = await read(await handle(post(booking(), headers)))
    expect(second).toEqual(first)
    expect(calendar.events).toHaveLength(1)
    const bad = await handle(post(booking(), { 'idempotency-key': 'no' }))
    expect(await errorOf(bad)).toEqual([400, 'INVALID_INPUT'])
  })

  it('limits the requests of one client key', async () => {
    build({ bookPerClient: { limit: 1, windowMs: HOUR } })
    await handle(post(booking()))
    const limited = await handle(post(booking({ start: '2027-01-15T16:00:00Z' })))
    expect(limited.headers.get('retry-after')).toBe('3600')
    expect(await errorOf(limited)).toEqual([429, 'RATE_LIMITED'])
  })

  it('names the field that is not valid, and never its value', async () => {
    const { status, body } = await read(
      await handle(post(booking({ visitor: { ...ada, email: 'ada@secret-host' } }))),
    )
    expect(status).toBe(400)
    expect(body.error).toEqual({
      code: 'INVALID_INPUT',
      message: 'The request is not valid. Field: visitor.email.',
      field: 'visitor.email',
    })
    expect(JSON.stringify(body)).not.toContain('secret-host')
  })

  it.each([
    ['text that is not JSON', '{"start":'],
    ['a list', '[]'],
    ['null', 'null'],
    ['a body with a field that the module does not know', booking({ owner: 'owner-2' })],
    ['no start', { visitor: ada }],
    ['a start that is a number', booking({ start: 1800000000000 })],
    ['a start with no zone', booking({ start: '2027-01-15T15:00:00' })],
    ['a start that is not a date', booking({ start: 'tomorrow' })],
    ['no visitor', { start: '2027-01-15T15:00:00Z' }],
    ['an empty body', ''],
  ])('refuses %s', async (_name, body) => {
    expect(await errorOf(await handle(post(body)))).toEqual([400, 'INVALID_INPUT'])
    expect(store.claims).toBe(0)
  })

  it('refuses a body that is not valid UTF-8', async () => {
    const request = new Request(BOOKINGS, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: new Uint8Array([0x7b, 0x22, 0xff, 0xfe, 0x22, 0x7d]),
    })
    expect(await errorOf(await handle(request))).toEqual([400, 'INVALID_INPUT'])
  })

  it.each([
    ['a form', 'application/x-www-form-urlencoded'],
    ['text', 'text/plain'],
    ['a type that only starts with the JSON type', 'application/jsonp'],
  ])('refuses %s: the body must be JSON', async (_name, type) => {
    const response = await handle(post(booking(), { 'content-type': type }))
    expect(await errorOf(response)).toEqual([415, 'UNSUPPORTED_MEDIA_TYPE'])
    expect(store.claims).toBe(0)
  })

  it('accepts the JSON type with a charset', async () => {
    const response = await handle(
      post(booking(), { 'content-type': 'Application/JSON; charset=utf-8' }),
    )
    expect(response.status).toBe(201)
  })

  describe('the body size limit', () => {
    const large = booking({ visitor: { ...ada, note: 'x'.repeat(9000) } })

    it('refuses a body that is larger than the limit', async () => {
      expect(await errorOf(await handle(post(large)))).toEqual([413, 'PAYLOAD_TOO_LARGE'])
      expect(store.claims).toBe(0)
    })

    it('refuses a large body that comes as a stream with no length', async () => {
      const bytes = new TextEncoder().encode(JSON.stringify(large))
      let sent = 0
      const body = new ReadableStream<Uint8Array>({
        pull(controller) {
          controller.enqueue(bytes.slice(sent, sent + 1000))
          sent += 1000
          if (sent >= bytes.length) controller.close()
        },
      })
      const request = new Request(BOOKINGS, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body,
        ...{ duplex: 'half' },
      })
      expect(request.headers.get('content-length')).toBeNull()
      expect(await errorOf(await handle(request))).toEqual([413, 'PAYLOAD_TOO_LARGE'])
      // The handler stops the read soon after the limit.
      expect(sent).toBeLessThan(bytes.length)
    })

    it('refuses a Content-Length that is larger than the limit before it reads the body', async () => {
      const request = post(booking(), { 'content-length': '999999' })
      expect(await errorOf(await handle(request))).toEqual([413, 'PAYLOAD_TOO_LARGE'])
      expect(request.bodyUsed).toBe(false)
    })

    it('uses the limit of the host', async () => {
      const small = createBookingHandler(service, {
        basePath: '/booking',
        clientKey: () => 'c',
        maxBodyBytes: 20,
      })
      expect(await errorOf(await small(post(booking())))).toEqual([413, 'PAYLOAD_TOO_LARGE'])
    })
  })

  it('gives no detail of a failure of the calendar', async () => {
    calendar.failCreate = new Error('token=s3cret for ada@example.com')
    const { status, body } = await read(await handle(post(booking())))
    expect(status).toBe(502)
    expect(body).toEqual({
      error: {
        code: 'CALENDAR_FAILED',
        message: 'The calendar did not accept the booking. Try again.',
      },
    })
    // The host gets the error, with its cause, for the server log.
    expect(errors).toHaveLength(1)
    expect((errors[0] as Error).cause).toBe(calendar.failCreate)
  })

  it('gives 500 with no detail for an error that is not a booking error', async () => {
    build({}, inner => ({
      ...inner,
      book: async () => {
        throw new Error('connection string postgres://user:pw@db')
      },
    }))
    const { status, body } = await read(await handle(post(booking())))
    expect(status).toBe(500)
    expect(body).toEqual({ error: { code: 'INTERNAL', message: 'The request failed.' } })
    expect(errors).toHaveLength(1)
  })

  it('gives 500 when the host gives no client key', async () => {
    const bad = createBookingHandler(service, { basePath: '/booking', clientKey: () => '' })
    expect(await errorOf(await bad(post(booking())))).toEqual([500, 'INTERNAL'])
    expect(store.claims).toBe(0)
  })
})

describe('the routes', () => {
  /** A service that records each operation that the handler starts. */
  function spy(): string[] {
    const calls: string[] = []
    const fake = {
      pageSummary: async () => {
        calls.push('pageSummary')
        return { id: 'intro', title: 't', timeZone: 'UTC', slotMinutes: 30, maxDaysAhead: 1 }
      },
      listSlots: async () => (calls.push('listSlots'), []),
      book: async () => {
        calls.push('book')
        return { bookingId: 'b', pageId: 'intro', start: 0, end: 1, timeZone: 'UTC' }
      },
      // Operations that a later version of the service can have. The handler must not reach them.
      cancel: async () => calls.push('cancel'),
      listBookings: async () => calls.push('listBookings'),
      getPage: async () => calls.push('getPage'),
    }
    handle = createBookingHandler(fake, { basePath: '/booking', clientKey: () => 'c' })
    return calls
  }

  const PATHS = [
    '/',
    '/booking',
    '/booking/',
    '/booking/pages',
    '/booking/pages/intro',
    '/booking/pages/intro/',
    '/booking/pages/intro/slots',
    '/booking/pages/intro/slots/',
    '/booking/pages/intro/slots/extra',
    '/booking/pages/intro/bookings',
    '/booking/pages/intro/bookings/',
    '/booking/pages/intro/bookings/booking-1',
    '/booking/pages/intro/cancel',
    '/booking/pages/intro/listBookings',
    '/booking/pages/intro/getPage',
    '/booking/pages/intro/constructor',
    '/booking/pages/__proto__/slots',
    '/booking/pages/a%2Fb/slots',
    '/booking/pages/intro%2Fslots',
    '/booking/pages//slots',
    '/booking/bookings',
    '/booking/slots',
    '/bookingx/pages/intro/slots',
    '/other/booking/pages/intro/slots',
    '/pages/intro/slots',
    '/booking/pages/intro/SLOTS',
    '/booking/pages/intro/slots;x=1',
    '/booking/../booking/pages/intro/bookings',
  ]
  const METHODS = ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS']
  const QUERY = '?from=2027-01-15T00:00:00Z&to=2027-01-16T00:00:00Z'
  const allowed = new Map([
    ['GET /booking/pages/intro', 'pageSummary'],
    ['GET /booking/pages/intro/slots', 'listSlots'],
    ['GET /booking/pages/__proto__/slots', 'listSlots'],
    ['POST /booking/pages/intro/bookings', 'book'],
    // The URL parser removes `..`, so this is the bookings route.
    ['POST /booking/../booking/pages/intro/bookings', 'book'],
  ])

  it('reaches three operations and no other, for each method and path', async () => {
    for (const path of PATHS)
      for (const method of METHODS) {
        const calls = spy()
        const withBody = method !== 'GET' && method !== 'HEAD'
        const response = await handle(
          new Request(`${ORIGIN}${path}${QUERY}`, {
            method,
            ...(withBody
              ? { headers: { 'content-type': 'application/json' }, body: JSON.stringify(booking()) }
              : {}),
          }),
        )
        const operation = allowed.get(`${method} ${path}`)
        expect(calls, `${method} ${path}`).toEqual(operation === undefined ? [] : [operation])
        if (operation === undefined)
          expect([404, 405], `${method} ${path}`).toContain(response.status)
        else expect([200, 201], `${method} ${path}`).toContain(response.status)
      }
  })

  it('gives 404 for a path that is not a route', async () => {
    expect(await errorOf(await handle(new Request(`${ORIGIN}/booking/pages/intro/`)))).toEqual([
      404,
      'NOT_FOUND',
    ])
    expect(await errorOf(await handle(new Request(`${ORIGIN}/elsewhere`)))).toEqual([
      404,
      'NOT_FOUND',
    ])
  })

  it('gives 405 and the allowed method for a route with a different method', async () => {
    const wrongSlots = await handle(new Request(SLOTS, { method: 'DELETE' }))
    expect(wrongSlots.headers.get('allow')).toBe('GET')
    expect(await errorOf(wrongSlots)).toEqual([405, 'METHOD_NOT_ALLOWED'])
    const wrongPage = await handle(
      new Request(`${ORIGIN}/booking/pages/intro`, { method: 'POST', body: '{}' }),
    )
    expect(wrongPage.headers.get('allow')).toBe('GET')
    expect(await errorOf(wrongPage)).toEqual([405, 'METHOD_NOT_ALLOWED'])
    const wrongBookings = await handle(new Request(BOOKINGS))
    expect(wrongBookings.headers.get('allow')).toBe('POST')
    expect(await errorOf(wrongBookings)).toEqual([405, 'METHOD_NOT_ALLOWED'])
    expect(store.claims).toBe(0)
  })

  it('works with no base path, and with a base path that ends with a slash', async () => {
    const root = createBookingHandler(service, { basePath: '', clientKey: () => 'c' })
    expect((await root(new Request(SLOTS.replace('/booking', '')))).status).toBe(200)
    const slash = createBookingHandler(service, { basePath: '/api/booking/', clientKey: () => 'c' })
    expect((await slash(new Request(SLOTS.replace('/booking', '/api/booking')))).status).toBe(200)
    expect(() =>
      createBookingHandler(service, { basePath: 'booking', clientKey: () => 'c' }),
    ).toThrow(TypeError)
  })
})
