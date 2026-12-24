// The branches of the checks that the other tests do not reach.
import { describe, expect, it, vi } from 'vitest'
import {
  BookingClientError,
  BookingError,
  createBookingClient,
  createBookingHandler,
  createBookingService,
  createMemoryRateLimiter,
  openSlots,
  validatePage,
  visitorProblems,
} from '../src/index.ts'
import type { BookingPage, BookingService, BookingServiceOptions, RateRule } from '../src/index.ts'
import { FakeCalendar, FakeMeetings, manualClock, MemoryBookingStore } from '../src/testing.ts'
import { at, DAY, HOUR, MINUTE, page } from './fixtures.ts'

const NOW = at('2027-01-14T12:00:00Z')
const TEN = at('2027-01-15T15:00:00Z')
const ada = { name: 'Ada', email: 'ada@example.com' }

/** The error of `run` without its class: the code and the field. */
async function refusal(run: () => unknown): Promise<unknown> {
  try {
    await run()
  } catch (error) {
    if (error instanceof BookingError || error instanceof BookingClientError)
      return error.field === undefined ? error.code : `${error.code} ${error.field}`
    return error
  }
  return 'no error'
}

describe('the settings of a page', () => {
  const hours = (monday: unknown) => ({ weeklyHours: { monday } as BookingPage['weeklyHours'] })
  const part = (start: unknown, end: unknown) => hours([{ start, end }])
  const numbers: [keyof BookingPage, number, number][] = [
    ['slotMinutes', 1, 1440],
    ['stepMinutes', 1, 1440],
    ['bufferBeforeMinutes', 0, 1440],
    ['bufferAfterMinutes', 0, 1440],
    ['minimumNoticeMinutes', 0, 366 * 1440],
    ['maxDaysAhead', 1, 366],
    ['maxPerDay', 1, 1440],
  ]
  it.each(numbers)('%s is a whole number from %d to %d', async (field, min, max) => {
    const check = (value: unknown) => refusal(() => validatePage(page({ [field]: value })))
    expect([await check(min), await check(max)]).toEqual(['no error', 'no error'])
    for (const value of [min - 1, max + 1, min + 0.5, String(min), null, NaN])
      expect(await check(value)).toBe(`INVALID_PAGE ${field}`)
  })

  it.each<[string, Partial<BookingPage>]>([
    ['no zone', { timeZone: 'Mars/Base' }],
    ['no hours', { weeklyHours: null as unknown as BookingPage['weeklyHours'] }],
    ['hours that are text', { weeklyHours: 'monday' as unknown as BookingPage['weeklyHours'] }],
    ['a day that is no list', hours('09:00')],
    ['a day with 49 parts', hours(Array(49).fill({ start: '09:00', end: '10:00' }))],
    ['a part that is nothing', hours([null])],
    ['no start', part(undefined, '10:00')],
    ['no end', part('09:00', undefined)],
    ['a start that is a number', part(9, '10:00')],
    ['60 minutes', part('09:60', '11:00')],
    ['a time after 24:00', part('09:00', '24:01')],
    ['an end at the start', part('09:00', '09:00')],
    ['an end before the start', part('10:00', '09:00')],
  ])('refuses %s', async (_, changes) =>
    expect(await refusal(() => validatePage(page(changes)))).toMatch(
      /^INVALID_PAGE (timeZone|weeklyHours)$/,
    ),
  )

  it('takes 48 parts, a full day, and a day with no hours', () => {
    expect(() =>
      validatePage(page(hours(Array(48).fill({ start: '09:00', end: '10:00' })))),
    ).not.toThrow()
    expect(() => validatePage(page(part('00:00', '24:00')))).not.toThrow()
    expect(() => validatePage(page({ weeklyHours: {} }))).not.toThrow()
  })
})

describe('openSlots', () => {
  const friday = { start: at('2027-01-15T00:00:00Z'), end: at('2027-01-16T00:00:00Z') }

  it('refuses a time now that is not a number, after the page and the range', async () => {
    const wrong = { start: 2, end: 1 }
    expect(await refusal(() => openSlots(page(), [], friday, NaN))).toBe('INVALID_INPUT now')
    expect(await refusal(() => openSlots(page(), [], wrong, NaN))).toBe('INVALID_INPUT range')
    expect(await refusal(() => openSlots(page({ slotMinutes: 0 }), [], wrong, NaN))).toBe(
      'INVALID_PAGE slotMinutes',
    )
  })

  it('has the slot at the first and at the last instant of the range', () => {
    const one = (start: number, end: number) =>
      openSlots(page(), [], { start, end }, NOW).map(slot => slot.start)
    expect(one(TEN, TEN + 1)).toEqual([TEN])
    expect(one(TEN, TEN)).toEqual([])
    expect(one(TEN + 1, TEN + HOUR)).toEqual([])
    expect(one(TEN + 1, TEN + HOUR + 1)).toEqual([TEN + HOUR])
  })

  it('has the slots at the notice and at the limit ahead', () => {
    const days = { maxDaysAhead: 1, minimumNoticeMinutes: 60 }
    const range = { start: 0, end: NOW + 9 * DAY }
    const starts = openSlots(page(days), [], range, TEN - HOUR).map(slot => slot.start)
    expect([starts[0], starts.at(-1)]).toEqual([TEN, TEN - HOUR + DAY])
  })

  it('counts the bookings of a day only for a page with a limit', () => {
    const booked = [TEN, TEN + HOUR]
    const count = (changes: Partial<BookingPage>) =>
      openSlots(page(changes), [], friday, NOW, booked).length
    expect(count({})).toBe(8)
    expect(count({ maxPerDay: 2 })).toBe(0)
    expect(count({ maxPerDay: 3 })).toBe(8)
  })

  it('has one slot for two parts of a day that overlap, and ignores a block with no length', () => {
    const monday = [
      { start: '10:00', end: '12:00' },
      { start: '09:00', end: '11:00' },
    ]
    const range = { start: at('2027-01-18T00:00:00Z'), end: at('2027-01-19T00:00:00Z') }
    const nine = at('2027-01-18T14:00:00Z')
    const busy = [{ start: nine + 1, end: nine + 1 }]
    expect(openSlots(page({ weeklyHours: { monday } }), busy, range, NOW)).toEqual(
      [0, 1, 2].map(n => ({ start: nine + n * HOUR, end: nine + (n + 1) * HOUR })),
    )
  })
})

/** A service with the ports in memory. */
function service(changes: Partial<BookingServiceOptions> = {}, pages = [page()]) {
  const rule: RateRule = { limit: 100, windowMs: HOUR }
  const store = new MemoryBookingStore(pages)
  const calendar = new FakeCalendar()
  const options: BookingServiceOptions = {
    calendar,
    store,
    now: manualClock(NOW).now,
    limits: { limiter: createMemoryRateLimiter(), bookPerClient: rule, bookPerPage: rule },
    newId: () => 'booking-1',
    ...changes,
  }
  return { store, calendar, options, booking: createBookingService(options) }
}

describe('the options of a service', () => {
  it.each<[string, RateRule]>([
    ['half a request', { limit: 1.5, windowMs: 1 }],
    ['less than no request', { limit: -1, windowMs: 1 }],
    ['no window', { limit: 1, windowMs: 0 }],
    ['a window that is no number', { limit: 1, windowMs: NaN }],
  ])('refuse a rule with %s, for each of the rules', (_, rule) => {
    const { options } = service()
    for (const name of ['bookPerClient', 'bookPerPage', 'listPerClient'])
      expect(() =>
        createBookingService({ ...options, limits: { ...options.limits, [name]: rule } }),
      ).toThrow(new TypeError(`createBookingService: limits.${name} is not a valid rule.`))
  })

  it('take a rule of no request, and refuse no range', () => {
    const { options } = service()
    const limits = { ...options.limits, listPerClient: { limit: 0, windowMs: 1 } }
    expect(() => createBookingService({ ...options, limits })).not.toThrow()
    for (const maxRangeDays of [0, -1, NaN])
      expect(() =>
        createBookingService({ ...options, limits: { ...options.limits, maxRangeDays } }),
      ).toThrow('limits.maxRangeDays is not valid')
  })
})

describe('the input of a service', () => {
  it.each([[''], [7], [undefined], ['x'.repeat(201)]])('refuses the client key %j', async key => {
    const { booking } = service()
    const book = () => booking.book('intro', TEN, ada, { clientKey: key as string })
    expect(await refusal(book)).toBe('INVALID_INPUT clientKey')
  })

  it('takes a client key of 200 characters, and refuses no options', async () => {
    const { booking } = service()
    const book = (options: unknown) => () => booking.book('intro', TEN, ada, options as never)
    expect(await refusal(book({ clientKey: 'x'.repeat(200) }))).toBe('no error')
    expect(await refusal(book(undefined))).toBe('INVALID_INPUT clientKey')
  })

  it.each([[7], ['short'], [['long-enough']], [null], ['x'.repeat(129)]])(
    'refuses the idempotency key %j',
    async key => {
      const { booking } = service()
      const options = { clientKey: 'c', idempotencyKey: key as string }
      const book = () => booking.book('intro', TEN, ada, options)
      expect(await refusal(book)).toBe('INVALID_INPUT idempotencyKey')
    },
  )

  it.each([
    ['visitor', 'Ada'],
    ['visitor', null],
    ['visitor', [ada]],
    ['visitor', { ...ada, id: 1 }],
  ])('refuses the %s %j', async (field, visitor) => {
    const { booking } = service()
    const book = () => booking.book('intro', TEN, visitor as never, { clientKey: 'c' })
    expect(await refusal(book)).toBe(`INVALID_INPUT ${field}`)
  })

  it.each([[['intro']], ['a/b'], [''], ['x'.repeat(65)]])('refuses the page %j', async id => {
    const { booking } = service()
    expect(await refusal(() => booking.pageSummary(id as string))).toBe('INVALID_INPUT pageId')
  })

  it('refuses a range that is not one, and takes the longest one', async () => {
    const { booking } = service()
    const list = (range: unknown) => refusal(() => booking.listSlots('intro', range as never))
    for (const range of [
      undefined,
      { start: NOW },
      { end: NOW },
      { start: String(NOW), end: NOW + 1 },
      { start: NOW, end: NOW },
      { start: NOW, end: NOW + 62 * DAY + 1 },
    ])
      expect(await list(range)).toBe('INVALID_INPUT range')
    expect(await list({ start: NOW, end: NOW + 62 * DAY })).toBe('no error')
  })
})

describe('the work of a service', () => {
  it('counts a list only for a client key and a rule', async () => {
    const take = vi.fn(() => ({ allowed: true, retryAfterMs: 0 }))
    const rule = { limit: 1, windowMs: HOUR }
    const limits = { limiter: { take }, bookPerClient: rule, bookPerPage: rule }
    const range = { start: NOW, end: NOW + DAY }
    const run = async (more: object, options: object | undefined) => {
      take.mockClear()
      const { booking } = service({ limits: { ...limits, ...more } })
      await booking.listSlots('intro', range, options)
      await booking.pageSummary('intro', options)
      return take.mock.calls.length
    }
    expect(await run({}, { clientKey: 'c' })).toBe(0)
    expect(await run({ listPerClient: rule }, undefined)).toBe(0)
    expect(await run({ listPerClient: rule }, { clientKey: 'c' })).toBe(2)
  })

  it('asks no calendar for a range with no time for a slot', async () => {
    const { booking, calendar } = service({}, [page({ maxDaysAhead: 1, minimumNoticeMinutes: 60 })])
    const list = (start: number, end: number) => booking.listSlots('intro', { start, end })
    expect(await list(NOW - DAY, NOW + HOUR)).toEqual([])
    expect(await list(NOW + DAY + 1, NOW + 2 * DAY)).toEqual([])
    expect(calendar.queries).toEqual([])
    await list(NOW - DAY, NOW + HOUR + 1)
    expect(calendar.queries).toHaveLength(1)
  })

  it('gives a result with only the fields that it has', async () => {
    const plain = service()
    expect(await plain.booking.book('intro', TEN, ada, { clientKey: 'c' })).toStrictEqual({
      bookingId: 'booking-1',
      pageId: 'intro',
      start: TEN,
      end: TEN + HOUR,
      timeZone: 'America/New_York',
    })
    expect(plain.store.bookings[0]).toStrictEqual({
      id: 'booking-1',
      pageId: 'intro',
      tenantId: 'acme',
      owner: 'owner-1',
      start: TEN,
      end: TEN + HOUR,
      guard: { start: TEN, end: TEN + HOUR },
      localDate: '2027-01-15',
      visitor: ada,
      status: 'confirmed',
      heldUntil: NOW + 2 * MINUTE,
      createdAt: NOW,
      eventId: 'event-1',
    })
    expect(Object.keys(plain.calendar.events[0]!.event)).not.toContain('meetingUrl')
    const meeting = service({ meetings: new FakeMeetings() })
    const result = await meeting.booking.book('intro', TEN, ada, { clientKey: 'c' })
    expect(result).toMatchObject({
      meetingUrl: 'https://meet.example/booking-1',
      meetingProvider: 'fake',
    })
    expect(meeting.calendar.events[0]!.event).toMatchObject({ meetingProvider: 'fake' })
  })

  it('gives the claim the daily limit of the page only when it has one', async () => {
    for (const changes of [{}, { maxPerDay: 3 }]) {
      const { booking, store } = service({}, [page(changes)])
      const claim = vi.spyOn(store, 'claimSlot')
      await booking.book('intro', TEN, ada, { clientKey: 'c' })
      expect(Object.keys(claim.mock.calls[0]![0])).toEqual(['booking', ...Object.keys(changes)])
    }
  })

  it.each([
    ['before the slot', TEN - HOUR, TEN, 'no error'],
    ['after the slot', TEN + HOUR, TEN + 2 * HOUR, 'no error'],
    ['with no length', TEN + 1, TEN + 1, 'no error'],
    ['at the end of the slot', TEN + HOUR - 1, TEN + 2 * HOUR, 'SLOT_TAKEN'],
  ])('reads the calendar again: a new event %s', async (_, start, end, code) => {
    const { booking, calendar, store } = service()
    calendar.freeBusy = async () => (calendar.queries.push({} as never) > 1 ? [{ start, end }] : [])
    expect(await refusal(() => booking.book('intro', TEN, ada, { clientKey: 'c' }))).toBe(code)
    expect(store.bookings).toHaveLength(code === 'SLOT_TAKEN' ? 0 : 1)
  })
})

describe('the handler', () => {
  const summary = { id: 'p', title: 'T', timeZone: 'UTC', slotMinutes: 1, maxDaysAhead: 1 }
  const result = { bookingId: 'b', pageId: 'p', start: TEN, end: TEN + 1, timeZone: 'UTC' }
  function handler(inner: Partial<BookingService> = {}, options: object = {}) {
    const calls: unknown[][] = []
    const inside: BookingService = {
      pageSummary: async (...args) => (calls.push(args), summary),
      listSlots: async (...args) => (calls.push(args), []),
      book: async (...args) => (calls.push(args), result),
      ...inner,
    }
    const handle = createBookingHandler(inside, { basePath: '', clientKey: () => 'c', ...options })
    const send = async (path: string, init?: RequestInit) => {
      const response = await handle(new Request(`https://a.test${path}`, init))
      const body = (await response.json()) as { error?: { code: string; field?: string } }
      const allow = response.headers.get('allow')
      const { code, field } = body.error ?? {}
      return [response.status, ...[code, field, allow].filter(value => typeof value === 'string')]
    }
    const post = (body: BodyInit, headers = {}) =>
      send('/pages/p/bookings', {
        method: 'POST',
        headers: { 'content-type': 'application/json', ...headers },
        body,
      })
    return { calls, handle, send, post }
  }
  const start = '2027-01-15T15:00:00Z'

  it('has three routes, each with one method', async () => {
    const { send } = handler()
    expect(await send('/pages/p')).toEqual([200])
    expect(await send(`/pages/p/slots?from=${start}&to=${start}`)).toEqual([200])
    expect(await send('/pages/p', { method: 'POST' })).toEqual([405, 'METHOD_NOT_ALLOWED', 'GET'])
    const slots = await send('/pages/p/slots', { method: 'POST' })
    expect(slots).toEqual([405, 'METHOD_NOT_ALLOWED', 'GET'])
    expect(await send('/pages/p/bookings')).toEqual([405, 'METHOD_NOT_ALLOWED', 'POST'])
    for (const path of [
      '/',
      '/pages',
      '/pages/',
      '/pages/p/',
      '/pages/p/slots/x',
      '/pages/p/other',
    ])
      expect(await send(path)).toEqual([404, 'NOT_FOUND'])
    expect(await send(`/pages/${'x'.repeat(65)}`)).toEqual([404, 'NOT_FOUND'])
  })

  it('reads each form of a time, and refuses the others', async () => {
    const { send, calls } = handler()
    const from = (text: string) =>
      send(`/pages/p/slots?from=${encodeURIComponent(text)}&to=${start}`)
    const good = [
      ['2027-01-15T10:00-05:00', TEN],
      ['2027-01-15T15:00:00.5Z', TEN + 500],
      ['2028-02-29T00:00Z', at('2028-02-29T00:00:00Z')],
    ] as const
    for (const [text, instant] of good) {
      expect(await from(text)).toEqual([200])
      expect(calls.at(-1)![1]).toEqual({ start: instant, end: TEN })
    }
    const bad = [
      '',
      start.slice(0, 10),
      start.slice(0, -1),
      '2027-02-29T00:00Z',
      '2027-04-31T00:00Z',
    ]
    for (const text of [...bad, '2027-13-01T00:00Z', '2027-01-15T25:00Z', ` ${start}`])
      expect(await from(text)).toEqual([400, 'INVALID_INPUT', 'from'])
    const twice = `/pages/p/slots?from=${start}&to=${start}&to=${start}`
    expect(await send(twice)).toEqual([400, 'INVALID_INPUT', 'to'])
  })

  it('reads a body up to its limit, also with no declared length', async () => {
    const { post } = handler({}, { maxBodyBytes: 100 })
    const body = (length: number) => {
      const text = JSON.stringify({ start, visitor: '' })
      return JSON.stringify({ start, visitor: 'x'.repeat(length - text.length) })
    }
    const stream = (text: string) => ({
      body: new Blob([text]).stream(),
      duplex: 'half',
    })
    expect(await post(body(100))).toEqual([201])
    expect(await post(body(101))).toEqual([413, 'PAYLOAD_TOO_LARGE'])
    expect(await post(body(100), { 'content-length': '100' })).toEqual([201])
    expect(await post(body(100), { 'content-length': '101' })).toEqual([413, 'PAYLOAD_TOO_LARGE'])
    expect(await post(body(100), { 'content-length': 'x' })).toEqual([413, 'PAYLOAD_TOO_LARGE'])
    const { send } = handler({}, { maxBodyBytes: 100 })
    const init = { method: 'POST', headers: { 'content-type': 'application/json' } }
    const streamed = (text: string) =>
      send('/pages/p/bookings', { ...init, ...stream(text) } as RequestInit)
    expect(await streamed(body(100))).toEqual([201])
    expect(await streamed(body(101))).toEqual([413, 'PAYLOAD_TOO_LARGE'])
    expect(await send('/pages/p/bookings', init)).toEqual([400, 'INVALID_INPUT', 'body'])
  })

  it('refuses a body that is not an object with a start and a visitor', async () => {
    const { post } = handler()
    for (const body of ['{', 'null', '5', '[]', '{"start":1,"other":1}', new Uint8Array([0xff])])
      expect(await post(body)).toEqual([400, 'INVALID_INPUT', 'body'])
    expect(await post('{}')).toEqual([400, 'INVALID_INPUT', 'start'])
    expect(await post(JSON.stringify({ start: [start] }))).toEqual([400, 'INVALID_INPUT', 'start'])
  })

  it('takes application/json with parameters, and no other type', async () => {
    const { post, send } = handler()
    const body = JSON.stringify({ start })
    expect(await post(body, { 'content-type': 'Application/JSON ; charset=utf-8' })).toEqual([201])
    expect(await post(body, { 'content-type': 'text/plain' })).toEqual([
      415,
      'UNSUPPORTED_MEDIA_TYPE',
    ])
    const init = { method: 'POST', body: new Uint8Array(1) }
    expect(await send('/pages/p/bookings', init)).toEqual([415, 'UNSUPPORTED_MEDIA_TYPE'])
  })

  it('gives only the fields that a booking or an error has', async () => {
    const plain = handler()
    const init = {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ start }),
    }
    const url = 'https://a.test/pages/p/bookings'
    const booked = (await (await plain.handle(new Request(url, init))).json()) as {
      booking: object
    }
    expect(Object.keys(booked.booking)).toEqual(['id', 'pageId', 'start', 'end', 'timeZone'])
    expect(plain.calls.at(-1)![3]).toStrictEqual({ clientKey: 'c' })
    const errors: unknown[] = []
    const failed = handler(
      { pageSummary: () => Promise.reject(new BookingError('PAGE_NOT_FOUND')) },
      { onError: (error: unknown) => errors.push(error) },
    )
    const response = await failed.handle(new Request('https://a.test/pages/p'))
    expect(response.headers.has('retry-after')).toBe(false)
    expect(await response.json()).toStrictEqual({
      error: { code: 'PAGE_NOT_FOUND', message: 'The booking page does not exist.' },
    })
    expect(errors).toEqual([])
  })

  it('tells the host about an error of 500, and about a key that is not text', async () => {
    const errors: unknown[] = []
    const onError = (error: unknown) => errors.push(error)
    const broken = new BookingError('INVALID_PAGE', { field: 'timeZone' })
    const { send } = handler({ pageSummary: () => Promise.reject(broken) }, { onError })
    expect(await send('/pages/p')).toEqual([500, 'INVALID_PAGE', 'timeZone'])
    expect(errors).toEqual([broken])
    for (const key of ['', 5, undefined])
      expect(await handler({}, { onError, clientKey: () => key }).send('/pages/p')).toEqual([
        500,
        'INTERNAL',
      ])
    expect(errors).toHaveLength(4)
    const long = handler({}, { clientKey: () => 'k'.repeat(300) })
    await long.send('/pages/p')
    expect(long.calls[0]![1]).toEqual({ clientKey: 'k'.repeat(200) })
  })
})

describe('the client', () => {
  /** A client that gets one answer. */
  const client = (body: unknown, init: ResponseInit = {}) =>
    createBookingClient({
      baseUrl: '/booking',
      fetch: async () => new Response(typeof body === 'string' ? body : JSON.stringify(body), init),
    })
  const summary = { id: 'p', title: 'T', timeZone: 'UTC', slotMinutes: 0, maxDaysAhead: 1 }
  const booking = {
    id: 'b',
    pageId: 'p',
    start: '2027-01-15T15:00:00Z',
    end: '2027-01-15T16:00:00Z',
  }
  const range = { start: 0, end: 1 }

  it('reads a page strictly', async () => {
    const read = (body: unknown) => refusal(() => client(body).page('p'))
    expect(await client({ page: { ...summary, owner: 'x' } }).page('p')).toStrictEqual(summary)
    for (const wrong of [
      null,
      [],
      'text',
      {},
      { page: null },
      { page: [summary] },
      { page: { ...summary, id: 1 } },
      { page: { ...summary, slotMinutes: '1' } },
      { page: { ...summary, slotMinutes: 1.5 } },
      { page: { ...summary, maxDaysAhead: -1 } },
    ])
      expect(await read(wrong)).toBe('BAD_RESPONSE')
  })

  it('reads the slots strictly', async () => {
    const { start, end } = booking
    expect(await client({ slots: [{ start, end, more: 1 }] }).slots('p', range)).toStrictEqual([
      { start: TEN, end: TEN + HOUR },
    ])
    for (const wrong of [
      null,
      {},
      { slots: {} },
      { slots: [null] },
      { slots: [{ start }] },
      { slots: [{ start: TEN, end }] },
      { slots: [{ start: 'soon', end }] },
    ])
      expect(await refusal(() => client(wrong).slots('p', range))).toBe('BAD_RESPONSE')
  })

  it('reads a booking strictly, with only the fields that it has', async () => {
    const zone = { timeZone: 'UTC' }
    const book = (body: unknown) => client(body).book('p', TEN, ada)
    const plain = { id: 'b', pageId: 'p', start: TEN, end: TEN + HOUR, ...zone }
    expect(await book({ booking: { ...booking, ...zone } })).toStrictEqual(plain)
    const more = { meetingUrl: 'javascript:alert(1)', meetingProvider: 5 }
    expect(await book({ booking: { ...booking, ...zone, ...more } })).toStrictEqual(plain)
    const link = { meetingUrl: 'https://m.test/', meetingProvider: 'm' }
    expect(await book({ booking: { ...booking, ...zone, ...link } })).toStrictEqual({
      ...plain,
      ...link,
    })
    for (const wrong of [null, {}, { booking: [] }, { booking }])
      expect(await refusal(() => book(wrong))).toBe('BAD_RESPONSE')
  })

  it('reads an error strictly', async () => {
    const failed = async (error: unknown, headers: Record<string, string> = {}, status = 429) => {
      const run = client(error, { status, headers }).page('p')
      return run.then(
        () => undefined,
        (caught: BookingClientError) => ({ ...caught }),
      )
    }
    const code = 'RATE_LIMITED'
    const name = 'BookingClientError'
    expect(await failed({ error: { code } })).toEqual({ code, name, status: 429 })
    expect(await failed({ error: { code, field: 'x' } }, { 'retry-after': '2' })).toEqual({
      code,
      name,
      status: 429,
      field: 'x',
      retryAfterMs: 2000,
    })
    expect(await failed({ error: { code } }, { 'retry-after': '0' })).toMatchObject({
      retryAfterMs: 0,
    })
    for (const value of ['-1', 'Fri, 15 Jan 2027 15:00:00 GMT'])
      expect(await failed({ error: { code, field: 5 } }, { 'retry-after': value })).toEqual({
        code,
        name,
        status: 429,
      })
    const bad = { code: 'BAD_RESPONSE', name, status: 0 }
    for (const wrong of [null, [], {}, { error: null }, { error: [] }, { error: { code: 5 } }])
      expect(await failed(wrong)).toEqual(bad)
    for (const inherited of ['constructor', 'toString', 'other'])
      expect(await failed({ error: { code: inherited } })).toEqual(bad)
    expect(await failed({ error: { code: ['INTERNAL'] } })).toEqual(bad)
  })

  it('keeps the cause of a request with no answer, and of an answer that is not JSON', async () => {
    const cause = new Error('offline')
    const offline = createBookingClient({ baseUrl: '', fetch: () => Promise.reject(cause) })
    await expect(offline.page('p')).rejects.toMatchObject({ code: 'NETWORK', cause })
    for (const status of [200, 500]) {
      const error = await client('<html>', { status })
        .page('p')
        .catch((caught: unknown) => caught)
      expect(error).toMatchObject({ code: 'BAD_RESPONSE' })
      expect((error as Error).cause).toBeInstanceOf(SyntaxError)
    }
    const shape = await client({})
      .page('p')
      .catch((caught: unknown) => caught)
    expect(Object.hasOwn(shape as object, 'cause')).toBe(false)
  })

  it('uses the global fetch at the time of the call', async () => {
    const plain = createBookingClient({ baseUrl: '/booking/' })
    const global = vi.fn(async () => new Response(JSON.stringify({ page: summary })))
    vi.stubGlobal('fetch', global)
    try {
      await plain.page('a b')
      expect(global).toHaveBeenCalledWith('/booking/pages/a%20b', {
        method: 'GET',
        credentials: 'same-origin',
      })
    } finally {
      vi.unstubAllGlobals()
    }
  })
})

describe('visitorProblems', () => {
  const problems = (visitor: object) => visitorProblems({ ...ada, ...visitor })
  it('has the limits of each field', () => {
    const email = (local: number, labels: number) => `${'a'.repeat(local)}@${'b.'.repeat(labels)}c`
    expect(problems({ name: ` ${'x'.repeat(100)} ` })).toEqual([])
    expect(problems({ name: 'x'.repeat(101) })).toEqual(['name'])
    expect(problems({ email: email(64, 94) })).toEqual([])
    expect(problems({ email: email(64, 95) })).toEqual(['email'])
    expect(problems({ email: 'a\u0007@b.c' })).toEqual(['email'])
    expect(problems({ email: 5, name: 5, note: 5 })).toEqual(['name', 'email', 'note'])
    expect(problems({ note: `${'x'.repeat(998)}\r\n\t` })).toEqual([])
    expect(problems({ note: 'x'.repeat(1001) })).toEqual(['note'])
    expect(problems({ note: 'a\rb' })).toEqual(['note'])
    expect(problems({ note: undefined })).toEqual([])
    expect(problems({ note: null })).toEqual(['note'])
  })
})
