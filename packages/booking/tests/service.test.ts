import { beforeEach, describe, expect, it } from 'vitest'
import {
  BookingError,
  createBookingService,
  createMemoryRateLimiter,
  visitorProblems,
} from '../src/index.ts'
import type { BookingErrorCode, BookingLimits, BookingService, Visitor } from '../src/index.ts'
import { FakeCalendar, FakeMeetings, MemoryBookingStore, manualClock } from '../src/testing.ts'
import { DAY, HOUR, MINUTE, at, page } from './fixtures.ts'

// A Thursday. New York is 5 hours behind UTC, so the hours of the page are 14:00Z to 22:00Z.
const NOW = at('2027-01-14T12:00:00Z')
const TEN = at('2027-01-15T15:00:00Z')
const ELEVEN = at('2027-01-15T16:00:00Z')
const ada: Visitor = { name: 'Ada Lovelace', email: 'ada@example.com' }
const bob: Visitor = { name: 'Bob', email: 'bob@example.org', note: 'About the invoice' }

let clock: ReturnType<typeof manualClock>
let store: MemoryBookingStore
let calendar: FakeCalendar
let meetings: FakeMeetings
let limits: BookingLimits
let service: BookingService
let ids: number

function build(
  changes: { meetings?: FakeMeetings | null; limits?: Partial<BookingLimits> } = {},
): void {
  limits = {
    limiter: createMemoryRateLimiter(),
    bookPerClient: { limit: 100, windowMs: HOUR },
    bookPerPage: { limit: 100, windowMs: HOUR },
    ...changes.limits,
  }
  service = createBookingService({
    calendar,
    ...(changes.meetings === null ? {} : { meetings: changes.meetings ?? meetings }),
    store,
    now: clock.now,
    limits,
    newId: () => `booking-${++ids}`,
  })
}

beforeEach(() => {
  ids = 0
  clock = manualClock(NOW)
  store = new MemoryBookingStore([page()])
  calendar = new FakeCalendar()
  meetings = new FakeMeetings()
  build()
})

/** The code of the error that `run` rejects with. */
async function codeOf(run: Promise<unknown>): Promise<BookingErrorCode | 'no error'> {
  try {
    await run
    return 'no error'
  } catch (error) {
    if (error instanceof BookingError) return error.code
    throw error
  }
}

const client = { clientKey: 'client-1' }
const friday = { start: at('2027-01-15T00:00:00Z'), end: at('2027-01-16T00:00:00Z') }

describe('listSlots', () => {
  it('gives the open slots of a page', async () => {
    const slots = await service.listSlots('intro', friday)
    expect(slots).toHaveLength(8)
    expect(slots[0]).toEqual({ start: at('2027-01-15T14:00:00Z'), end: at('2027-01-15T15:00:00Z') })
  })

  it('gives only slots: no title, attendee or reason of a busy block (FR-A5)', async () => {
    // A calendar adapter that gives more than it must.
    calendar.busy.push({
      start: TEN,
      end: ELEVEN,
      ...{ title: 'Board meeting', attendees: ['carol@example.com'] },
    })
    const slots = await service.listSlots('intro', friday)
    expect(slots).toHaveLength(7)
    expect(slots.every(slot => Object.keys(slot).join() === 'start,end')).toBe(true)
    expect(JSON.stringify(slots)).not.toMatch(/Board|carol/)
  })

  it('asks the calendar of the owner for the time of the range and its buffers only', async () => {
    store.putPage(page({ bufferBeforeMinutes: 15, bufferAfterMinutes: 30 }))
    await service.listSlots('intro', friday)
    expect(calendar.queries).toEqual([
      {
        owner: 'owner-1',
        range: { start: friday.start - 15 * MINUTE, end: friday.end + 90 * MINUTE },
      },
    ])
  })

  it('does not give a slot that has a booking', async () => {
    await service.book('intro', TEN, ada, client)
    calendar.events.length = 0 // The calendar is late: it does not show the event yet.
    const slots = await service.listSlots('intro', friday)
    expect(slots.map(slot => slot.start)).not.toContain(TEN)
    expect(slots).toHaveLength(7)
  })

  it('refuses a page that does not exist, and a range that is not valid or too long', async () => {
    expect(await codeOf(service.listSlots('nope', friday))).toBe('PAGE_NOT_FOUND')
    expect(await codeOf(service.listSlots('intro', { start: NOW, end: NOW }))).toBe('INVALID_INPUT')
    expect(await codeOf(service.listSlots('intro', { start: NOW, end: Number.NaN }))).toBe(
      'INVALID_INPUT',
    )
    expect(await codeOf(service.listSlots('intro', { start: NOW, end: NOW + 63 * DAY }))).toBe(
      'INVALID_INPUT',
    )
    expect(await codeOf(service.listSlots('intro', { start: NOW, end: NOW + 62 * DAY }))).toBe(
      'no error',
    )
    expect(calendar.queries).toHaveLength(1)
  })

  it('does not ask the calendar for a range that has no slot', async () => {
    expect(await service.listSlots('intro', { start: NOW - 10 * DAY, end: NOW - 9 * DAY })).toEqual(
      [],
    )
    expect(calendar.queries).toEqual([])
  })

  it('limits the requests of one client, when it has a rule for this', async () => {
    build({ limits: { listPerClient: { limit: 1, windowMs: HOUR } } })
    await service.listSlots('intro', friday, client)
    expect(await codeOf(service.listSlots('intro', friday, client))).toBe('RATE_LIMITED')
    expect(await codeOf(service.listSlots('intro', friday, { clientKey: 'client-2' }))).toBe(
      'no error',
    )
  })
})

describe('pageSummary', () => {
  it('gives the title, the time zone and the slot length of a page, and nothing more (FR-A5)', async () => {
    calendar.busy.push({ start: TEN, end: ELEVEN, ...{ title: 'Board meeting' } })
    const summary = await service.pageSummary('intro', client)
    expect(summary).toEqual({
      id: 'intro',
      title: 'Intro call',
      timeZone: 'America/New_York',
      slotMinutes: 60,
      maxDaysAhead: 365,
    })
    // No owner, no tenant, no hours and no busy time.
    expect(JSON.stringify(summary)).not.toMatch(/owner-1|acme|Board|09:00/)
    expect(calendar.queries).toEqual([])
  })

  it('refuses a page that does not exist, a page id that is not valid and a bad page', async () => {
    expect(await codeOf(service.pageSummary('nope', client))).toBe('PAGE_NOT_FOUND')
    expect(await codeOf(service.pageSummary('a/b', client))).toBe('INVALID_INPUT')
    store.putPage(page({ timeZone: 'Mars/Olympus' }))
    expect(await codeOf(service.pageSummary('intro', client))).toBe('INVALID_PAGE')
  })

  it('counts in the list limit of the client', async () => {
    build({ limits: { listPerClient: { limit: 1, windowMs: HOUR } } })
    await service.listSlots('intro', friday, client)
    expect(await codeOf(service.pageSummary('intro', client))).toBe('RATE_LIMITED')
    expect(await codeOf(service.pageSummary('intro', { clientKey: 'client-2' }))).toBe('no error')
  })
})

describe('visitorProblems', () => {
  it('gives no problem for a valid visitor', () => {
    expect(visitorProblems(ada)).toEqual([])
    expect(visitorProblems(bob)).toEqual([])
  })

  it('gives each field that is not valid, in the order name, email, note', () => {
    expect(visitorProblems({ name: ' ', email: 'ada', note: 'x'.repeat(1001) })).toEqual([
      'name',
      'email',
      'note',
    ])
    expect(visitorProblems({ name: 'Ada', email: 'ada@localhost' })).toEqual(['email'])
    expect(visitorProblems({ name: 'Ada\nB', email: ada.email, note: 'ok\n' })).toEqual(['name'])
  })

  it('agrees with book: the first problem is the field of the INVALID_INPUT error', async () => {
    const visitors: Visitor[] = [
      ada,
      { name: '', email: 'x' },
      { name: 'Ada', email: 'ada@example' },
      { name: 'Ada', email: 'ada@example.com', note: 'a\u0007' },
      { name: '  Ada  ', email: ' ada@example.com ', note: 'line\r\nline' },
    ]
    for (const visitor of visitors) {
      const problems = visitorProblems(visitor)
      const run = service.book('intro', TEN, visitor, client)
      if (problems.length === 0) expect(await codeOf(run)).toBe('no error')
      else
        await expect(run).rejects.toMatchObject({
          code: 'INVALID_INPUT',
          field: `visitor.${problems[0]}`,
        })
      store = new MemoryBookingStore([page()])
      calendar = new FakeCalendar()
      build()
    }
  })
})

describe('book', () => {
  it('books an open slot: a meeting, then a calendar event of the owner', async () => {
    const result = await service.book('intro', TEN, bob, client)
    expect(result).toEqual({
      bookingId: 'booking-1',
      pageId: 'intro',
      start: TEN,
      end: ELEVEN,
      timeZone: 'America/New_York',
      meetingUrl: 'https://meet.example/booking-1',
      meetingProvider: 'fake',
    })
    expect(meetings.meetings).toHaveLength(1)
    expect(calendar.events).toEqual([
      {
        id: 'event-1',
        owner: 'owner-1',
        event: {
          bookingId: 'booking-1',
          pageId: 'intro',
          tenantId: 'acme',
          owner: 'owner-1',
          title: 'Intro call',
          start: TEN,
          end: ELEVEN,
          timeZone: 'America/New_York',
          visitor: bob,
          meetingUrl: 'https://meet.example/booking-1',
          meetingProvider: 'fake',
        },
      },
    ])
    expect(store.bookings).toEqual([
      expect.objectContaining({
        id: 'booking-1',
        tenantId: 'acme',
        status: 'confirmed',
        localDate: '2027-01-15',
        eventId: 'event-1',
        visitor: bob,
      }),
    ])
  })

  it('gives a booking with no link when the host has no meeting provider', async () => {
    build({ meetings: null })
    const result = await service.book('intro', TEN, ada, client)
    expect(result).toEqual({
      bookingId: 'booking-1',
      pageId: 'intro',
      start: TEN,
      end: ELEVEN,
      timeZone: 'America/New_York',
    })
    expect(calendar.events[0]?.event).not.toHaveProperty('meetingUrl')
  })

  it('removes the space around the name and the email, and keeps the note as it is', async () => {
    await service.book(
      'intro',
      TEN,
      { name: '  Ada  ', email: ' ada@example.com ', note: '<b>hi</b>\nthere' },
      client,
    )
    expect(calendar.events[0]?.event.visitor).toEqual({
      name: 'Ada',
      email: 'ada@example.com',
      note: '<b>hi</b>\nthere',
    })
  })

  describe('input that is not valid', () => {
    const long = (length: number): string => 'x'.repeat(length)
    const invalid: [string, unknown, string][] = [
      ['no visitor', null, 'visitor'],
      ['a visitor that is a list', [], 'visitor'],
      ['a field that the module does not know', { ...ada, admin: true }, 'visitor'],
      ['no name', { email: ada.email }, 'visitor.name'],
      ['an empty name', { ...ada, name: '   ' }, 'visitor.name'],
      ['a name that is too long', { ...ada, name: long(101) }, 'visitor.name'],
      [
        'a name with a control character',
        { ...ada, name: 'Ada\r\nBcc: x@example.com' },
        'visitor.name',
      ],
      ['a name that is not text', { ...ada, name: { toString: () => 'Ada' } }, 'visitor.name'],
      ['no email', { name: 'Ada' }, 'visitor.email'],
      ['an email with no @', { ...ada, email: 'ada.example.com' }, 'visitor.email'],
      ['an email with no domain', { ...ada, email: 'ada@' }, 'visitor.email'],
      ['an email with no dot in the domain', { ...ada, email: 'ada@localhost' }, 'visitor.email'],
      ['an email with two @', { ...ada, email: 'ada@b@example.com' }, 'visitor.email'],
      ['an email with a space', { ...ada, email: 'ada lovelace@example.com' }, 'visitor.email'],
      [
        'an email with a new line',
        { ...ada, email: 'ada@example.com\nbcc:x@example.com' },
        'visitor.email',
      ],
      ['an email with a name', { ...ada, email: 'Ada <ada@example.com>' }, 'visitor.email'],
      ['two emails', { ...ada, email: 'ada@example.com,x@example.com' }, 'visitor.email'],
      ['an email that is too long', { ...ada, email: `${long(250)}@example.com` }, 'visitor.email'],
      [
        'an email with a long local part',
        { ...ada, email: `${long(65)}@example.com` },
        'visitor.email',
      ],
      ['a note that is too long', { ...ada, note: long(1001) }, 'visitor.note'],
      ['a note that is not text', { ...ada, note: 5 }, 'visitor.note'],
      ['a note with a control character', { ...ada, note: 'a\u0000b' }, 'visitor.note'],
    ]

    it.each(invalid)('refuses %s', async (_name, visitor, field) => {
      const run = service.book('intro', TEN, visitor as Visitor, client)
      await expect(run).rejects.toMatchObject({ code: 'INVALID_INPUT', status: 400, field })
      expect(store.bookings).toEqual([])
      expect(calendar.events).toEqual([])
    })

    it('accepts the longest name, email and note', async () => {
      const visitor = { name: long(100), email: `${long(64)}@${long(185)}.com`, note: long(1000) }
      expect(visitor.email).toHaveLength(254)
      expect(await codeOf(service.book('intro', TEN, visitor, client))).toBe('no error')
    })

    it('refuses a start that is not a whole number of milliseconds', async () => {
      for (const start of [Number.NaN, TEN + 0.5, String(TEN), null, Number.MAX_VALUE])
        await expect(service.book('intro', start as number, ada, client)).rejects.toMatchObject({
          code: 'INVALID_INPUT',
          field: 'slotStart',
        })
    })

    it('refuses a client key or an idempotency key that is not valid', async () => {
      for (const options of [
        {},
        { clientKey: '' },
        { clientKey: 'x'.repeat(201) },
        { clientKey: 7 },
      ])
        await expect(
          service.book('intro', TEN, ada, options as { clientKey: string }),
        ).rejects.toMatchObject({ code: 'INVALID_INPUT', field: 'clientKey' })
      for (const idempotencyKey of ['short', 'x'.repeat(129), 'has space in the key', 5])
        await expect(
          service.book('intro', TEN, ada, { ...client, idempotencyKey: idempotencyKey as string }),
        ).rejects.toMatchObject({ code: 'INVALID_INPUT', field: 'idempotencyKey' })
    })

    it('refuses a page id that is not valid, and a page that does not exist', async () => {
      expect(await codeOf(service.book('', TEN, ada, client))).toBe('INVALID_INPUT')
      expect(await codeOf(service.book('a/../b', TEN, ada, client))).toBe('INVALID_INPUT')
      expect(await codeOf(service.book('nope', TEN, ada, client))).toBe('PAGE_NOT_FOUND')
    })
  })

  describe('a time that is not an open slot', () => {
    it.each([
      ['a time that is not on the step', TEN + 20 * MINUTE],
      ['a time out of the hours', at('2027-01-15T08:00:00Z')],
      ['a time in the past', at('2027-01-13T15:00:00Z')],
      ['a time after the limit ahead', at('2029-01-15T15:00:00Z')],
    ])('refuses %s', async (_name, start) => {
      expect(await codeOf(service.book('intro', start, ada, client))).toBe('SLOT_UNAVAILABLE')
      expect(calendar.events).toEqual([])
      expect(store.bookings).toEqual([])
    })

    it('refuses a slot before the minimum notice', async () => {
      store.putPage(page({ minimumNoticeMinutes: 48 * 60 }))
      expect(await codeOf(service.book('intro', TEN, ada, client))).toBe('SLOT_UNAVAILABLE')
    })

    it('refuses a slot when the owner is busy, with the code SLOT_TAKEN', async () => {
      calendar.busy.push({ start: TEN + 30 * MINUTE, end: TEN + 45 * MINUTE })
      expect(await codeOf(service.book('intro', TEN, ada, client))).toBe('SLOT_TAKEN')
      expect(store.bookings).toEqual([])
    })
  })

  describe('two visitors and one slot (FR-A4)', () => {
    it('gives the slot to one visitor, and SLOT_TAKEN to the other', async () => {
      const results = await Promise.allSettled([
        service.book('intro', TEN, ada, { clientKey: 'client-1' }),
        service.book('intro', TEN, bob, { clientKey: 'client-2' }),
      ])
      expect(results.map(result => result.status).sort()).toEqual(['fulfilled', 'rejected'])
      const refused = results.find(result => result.status === 'rejected')
      expect(refused?.reason).toMatchObject({ code: 'SLOT_TAKEN', status: 409 })
      expect(calendar.events).toHaveLength(1)
      expect(meetings.meetings).toHaveLength(1)
      expect(store.bookings).toHaveLength(1)
    })

    it('gives one slot when twenty visitors ask at the same time', async () => {
      const results = await Promise.allSettled(
        Array.from({ length: 20 }, (_, index) =>
          service.book('intro', TEN, ada, { clientKey: `client-${index}` }),
        ),
      )
      expect(results.filter(result => result.status === 'fulfilled')).toHaveLength(1)
      expect(calendar.events).toHaveLength(1)
    })

    it('gives SLOT_TAKEN to a visitor who comes later', async () => {
      await service.book('intro', TEN, ada, client)
      expect(await codeOf(service.book('intro', TEN, bob, client))).toBe('SLOT_TAKEN')
      expect(calendar.events).toHaveLength(1)
    })

    it('gives one of two slots that overlap', async () => {
      store.putPage(page({ stepMinutes: 30 }))
      const results = await Promise.allSettled([
        service.book('intro', TEN, ada, client),
        service.book('intro', TEN + 30 * MINUTE, bob, client),
      ])
      expect(results.filter(result => result.status === 'fulfilled')).toHaveLength(1)
      expect(calendar.events).toHaveLength(1)
    })

    it('gives one of two slots that are too near for the buffers', async () => {
      store.putPage(page({ bufferAfterMinutes: 15 }))
      const results = await Promise.allSettled([
        service.book('intro', TEN, ada, client),
        service.book('intro', ELEVEN, bob, client),
      ])
      expect(results.filter(result => result.status === 'fulfilled')).toHaveLength(1)
    })

    it('keeps the buffer after a booking free for a visitor who comes later', async () => {
      store.putPage(page({ bufferAfterMinutes: 15 }))
      await service.book('intro', TEN, ada, client)
      const slots = await service.listSlots('intro', friday)
      // 09:00 needs its own buffer, and 11:00 is in the buffer of the booking.
      expect(slots.map(slot => slot.start)).not.toContain(ELEVEN)
      expect(slots).toHaveLength(5)
      expect(await codeOf(service.book('intro', ELEVEN, bob, client))).toBe('SLOT_TAKEN')
      expect(await codeOf(service.book('intro', ELEVEN + HOUR, bob, client))).toBe('no error')
    })

    it('gives the two slots when they do not overlap', async () => {
      const results = await Promise.allSettled([
        service.book('intro', TEN, ada, client),
        service.book('intro', ELEVEN, bob, client),
      ])
      expect(results.map(result => result.status)).toEqual(['fulfilled', 'fulfilled'])
    })

    it('does not give a slot of a second page of the same owner at the same time', async () => {
      store.putPage(page({ id: 'long-call', slotMinutes: 120, stepMinutes: 60 }))
      await service.book('intro', ELEVEN, ada, client)
      calendar.events.length = 0
      expect(await codeOf(service.book('long-call', TEN, bob, client))).toBe('SLOT_TAKEN')
    })

    it('keeps the daily limit when two visitors ask for two slots at the same time', async () => {
      store.putPage(page({ maxPerDay: 1 }))
      const results = await Promise.allSettled([
        service.book('intro', TEN, ada, client),
        service.book('intro', at('2027-01-15T19:00:00Z'), bob, client),
      ])
      expect(results.filter(result => result.status === 'fulfilled')).toHaveLength(1)
      expect(results.find(result => result.status === 'rejected')?.reason).toMatchObject({
        code: 'SLOT_TAKEN',
      })
      expect(await codeOf(service.book('intro', ELEVEN, bob, client))).toBe('SLOT_TAKEN')
      expect(await codeOf(service.book('intro', ELEVEN + DAY, bob, client))).toBe('no error')
    })
  })

  describe('the check and the write', () => {
    it('reads the calendar again after the claim, and releases the claim when the owner is busy', async () => {
      // The owner gets an event between the first read and the second read.
      calendar.onFreeBusy = call => {
        if (call === 2) calendar.busy.push({ start: TEN, end: ELEVEN })
      }
      expect(await codeOf(service.book('intro', TEN, ada, client))).toBe('SLOT_TAKEN')
      expect(calendar.queries).toHaveLength(2)
      expect(calendar.events).toEqual([])
      expect(meetings.meetings).toEqual([])
      expect(store.bookings).toEqual([])
    })

    it('releases the claim when the calendar write fails, so the slot is open again', async () => {
      calendar.failCreate = new Error(
        '401 from https://dav.example token=s3cret for ada@example.com',
      )
      const run = service.book('intro', TEN, ada, client)
      await expect(run).rejects.toMatchObject({ code: 'CALENDAR_FAILED', status: 502 })
      await expect(run).rejects.not.toThrow(/s3cret|ada@example\.com|dav\.example/)
      expect(store.bookings).toEqual([])
      calendar.failCreate = undefined
      expect((await service.listSlots('intro', friday)).map(slot => slot.start)).toContain(TEN)
      expect(await codeOf(service.book('intro', TEN, bob, client))).toBe('no error')
    })

    it('releases the claim when the calendar read fails', async () => {
      calendar.onFreeBusy = call => {
        if (call === 2) throw new Error('timeout')
      }
      expect(await codeOf(service.book('intro', TEN, ada, client))).toBe('CALENDAR_FAILED')
      expect(store.bookings).toEqual([])
    })

    it('makes no claim when the first calendar read fails', async () => {
      calendar.onFreeBusy = () => {
        throw new Error('timeout')
      }
      expect(await codeOf(service.book('intro', TEN, ada, client))).toBe('CALENDAR_FAILED')
      expect(await codeOf(service.listSlots('intro', friday))).toBe('CALENDAR_FAILED')
      expect(store.claims).toBe(0)
    })

    it('releases the claim and writes no event when the meeting fails', async () => {
      meetings.fail = new Error('key=s3cret')
      const run = service.book('intro', TEN, ada, client)
      await expect(run).rejects.toMatchObject({ code: 'MEETING_FAILED', status: 502 })
      await expect(run).rejects.not.toThrow(/s3cret/)
      expect(calendar.events).toEqual([])
      expect(store.bookings).toEqual([])
    })

    it('holds the slot while the write is in progress, and no longer than the claim time', async () => {
      // A claim of a process that stopped: it has no calendar event.
      const first = service.book('intro', TEN, ada, client)
      calendar.failCreate = new Error('down')
      store.release = async () => {
        throw new Error('the store is down')
      }
      await expect(first).rejects.toMatchObject({ code: 'CALENDAR_FAILED' })
      calendar.failCreate = undefined
      expect(store.bookings).toEqual([expect.objectContaining({ status: 'held' })])
      expect(await codeOf(service.book('intro', TEN, bob, client))).toBe('SLOT_TAKEN')
      clock.advance(2 * MINUTE)
      expect(await codeOf(service.book('intro', TEN, bob, client))).toBe('no error')
    })
  })

  describe('an idempotency key', () => {
    const keyed = { ...client, idempotencyKey: 'key-0123456789' }

    it('gives the first result again for the same request, and books one time', async () => {
      const first = await service.book('intro', TEN, ada, keyed)
      const second = await service.book('intro', TEN, ada, keyed)
      expect(second).toEqual(first)
      expect(calendar.events).toHaveLength(1)
      expect(meetings.meetings).toHaveLength(1)
      expect(store.bookings).toHaveLength(1)
    })

    it('refuses the key for a different slot or a different visitor', async () => {
      await service.book('intro', TEN, ada, keyed)
      const other = service.book('intro', TEN, bob, keyed)
      await expect(other).rejects.toMatchObject({ code: 'IDEMPOTENCY_CONFLICT', status: 409 })
      await expect(other).rejects.not.toThrow(/meet\.example|ada@/)
      expect(await codeOf(service.book('intro', ELEVEN, ada, keyed))).toBe('IDEMPOTENCY_CONFLICT')
      expect(calendar.events).toHaveLength(1)
    })

    it('books one time when the same request comes two times at the same moment', async () => {
      const results = await Promise.allSettled([
        service.book('intro', TEN, ada, keyed),
        service.book('intro', TEN, ada, keyed),
      ])
      expect(results.filter(result => result.status === 'fulfilled')).toHaveLength(1)
      expect(results.find(result => result.status === 'rejected')?.reason).toMatchObject({
        code: 'BOOKING_IN_PROGRESS',
      })
      expect(calendar.events).toHaveLength(1)
      expect(await service.book('intro', TEN, ada, keyed)).toMatchObject({ bookingId: 'booking-1' })
    })

    it('lets the same key book again after a failure', async () => {
      calendar.failCreate = new Error('down')
      expect(await codeOf(service.book('intro', TEN, ada, keyed))).toBe('CALENDAR_FAILED')
      calendar.failCreate = undefined
      expect(await codeOf(service.book('intro', TEN, ada, keyed))).toBe('no error')
    })

    it('keeps the keys of two pages apart', async () => {
      store.putPage(page({ id: 'second', owner: 'owner-2' }))
      await service.book('intro', TEN, ada, keyed)
      expect(await codeOf(service.book('second', TEN, bob, keyed))).toBe('no error')
    })
  })

  describe('rate limits', () => {
    it('limits the requests of one client, valid or not', async () => {
      build({ limits: { bookPerClient: { limit: 2, windowMs: HOUR } } })
      expect(await codeOf(service.book('intro', TEN, { ...ada, email: 'bad' }, client))).toBe(
        'INVALID_INPUT',
      )
      expect(await codeOf(service.book('nope', TEN, ada, client))).toBe('PAGE_NOT_FOUND')
      const third = service.book('intro', TEN, ada, client)
      await expect(third).rejects.toMatchObject({
        code: 'RATE_LIMITED',
        status: 429,
        retryAfterMs: HOUR,
      })
      expect(calendar.queries).toEqual([])
      expect(await codeOf(service.book('intro', TEN, ada, { clientKey: 'client-2' }))).toBe(
        'no error',
      )
      clock.advance(HOUR)
      expect(await codeOf(service.book('intro', ELEVEN, ada, client))).toBe('no error')
    })

    it('limits the requests for one page, from all clients', async () => {
      build({ limits: { bookPerPage: { limit: 2, windowMs: HOUR } } })
      store.putPage(page({ id: 'second', owner: 'owner-2' }))
      await service.book('intro', TEN, ada, { clientKey: 'client-1' })
      await service.book('intro', ELEVEN, ada, { clientKey: 'client-2' })
      expect(
        await codeOf(service.book('intro', ELEVEN + HOUR, ada, { clientKey: 'client-3' })),
      ).toBe('RATE_LIMITED')
      expect(await codeOf(service.book('second', TEN, ada, { clientKey: 'client-3' }))).toBe(
        'no error',
      )
    })
  })

  it('puts no email, name or note of a visitor in an error message', async () => {
    const secret: Visitor = {
      name: 'Zebedee',
      email: 'zeb@private.example',
      note: 'my secret note',
    }
    calendar.busy.push({ start: TEN, end: ELEVEN })
    const runs = [
      service.book('intro', TEN, secret, client),
      service.book('intro', TEN + 1, secret, client),
      service.book('nope', TEN, secret, client),
      service.book('intro', ELEVEN, { ...secret, email: 'zeb@private' }, client),
      service.book('intro', ELEVEN, { ...secret, name: `Zebedee\u0007` }, client),
    ]
    for (const run of runs) {
      const error: unknown = await run.catch((reason: unknown) => reason)
      expect(error).toBeInstanceOf(BookingError)
      expect(JSON.stringify([String(error), error])).not.toMatch(/Zebedee|zeb@|private|secret note/)
    }
  })

  it('refuses a page with a setting that is not valid', async () => {
    store.putPage(page({ timeZone: 'Mars/Olympus' }))
    await expect(service.book('intro', TEN, ada, client)).rejects.toMatchObject({
      code: 'INVALID_PAGE',
      status: 500,
    })
    expect(await codeOf(service.listSlots('intro', friday))).toBe('INVALID_PAGE')
  })
})

describe('createBookingService', () => {
  it('refuses limits that are not valid', () => {
    const bad = { limit: -1, windowMs: 0 }
    expect(() =>
      createBookingService({
        calendar,
        store,
        now: clock.now,
        limits: { ...limits, bookPerClient: bad },
      }),
    ).toThrow(TypeError)
    expect(() =>
      createBookingService({ calendar, store, now: clock.now, limits: { ...limits, claimMs: 0 } }),
    ).toThrow(TypeError)
  })

  it('makes a random booking id', async () => {
    const real = createBookingService({ calendar, store, now: clock.now, limits })
    const { bookingId } = await real.book('intro', TEN, ada, client)
    expect(bookingId).toMatch(/^[0-9a-f-]{36}$/)
  })
})
