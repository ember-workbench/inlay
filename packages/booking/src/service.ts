// The server part of the booking module. A host app makes one service and mounts it for the
// public page. A visitor is a stranger: the service has three operations and no other.
import { BookingError } from './errors'
import { openSlots, validatePage, withBuffers } from './slots'
import { VISITOR_FIELDS, cleanedVisitor, visitorFieldOk } from './visitor'
import { localDate } from './zone'
import type {
  BookingEvent,
  BookingLimits,
  BookingStore,
  CalendarPort,
  Clock,
  MeetingPort,
  RateRule,
  SlotClaim,
} from './ports'
import type { Booking, BookingPage, BusyBlock, Instant, Slot, TimeRange, Visitor } from './types'

const MINUTE = 60_000
const DAY = 1440 * MINUTE

const DEFAULT_RANGE_DAYS = 62
const DEFAULT_CLAIM_MS = 2 * MINUTE

export interface BookingServiceOptions {
  calendar: CalendarPort
  /** Without a meeting provider, a booking has no link. */
  meetings?: MeetingPort
  store: BookingStore
  now: Clock
  limits: BookingLimits
  /** Makes the id of a booking. `crypto.randomUUID()` without it. */
  newId?: () => string
}

export interface BookOptions {
  /**
   * The same key with the same slot and the same email gives the first result again, and books
   * one time. 8 to 128 characters of `A-Z a-z 0-9 . _ ~ : -`.
   */
  idempotencyKey?: string
  /** What the host app knows of the client, for example its IP address. For the rate limit. */
  clientKey: string
}

/** What a visitor gets for a booking. It has nothing about other events of the owner. */
export interface BookingResult {
  bookingId: string
  pageId: string
  start: Instant
  end: Instant
  /** The IANA time zone of the booking page. */
  timeZone: string
  meetingUrl?: string
  meetingProvider?: string
}

/**
 * What a visitor sees of a booking page before a booking. It has no owner, no tenant, no hours
 * and nothing about the events of the owner (FR-A5).
 */
export interface PageSummary {
  id: string
  title: string
  /** The IANA time zone of the page. */
  timeZone: string
  slotMinutes: number
  /** A slot starts no later than this number of days from now. */
  maxDaysAhead: number
}

export interface BookingService {
  /** The title, the time zone and the slot length of a page. It reads no calendar. */
  pageSummary(pageId: string, options?: { clientKey?: string }): Promise<PageSummary>
  /** The open slots of a page that start in `range`. It gives slots and nothing else. */
  listSlots(pageId: string, range: TimeRange, options?: { clientKey?: string }): Promise<Slot[]>
  /** Books the slot that starts at `slotStart` for `visitor`. */
  book(
    pageId: string,
    slotStart: Instant,
    visitor: Visitor,
    options: BookOptions,
  ): Promise<BookingResult>
}

const PAGE_ID = /^[A-Za-z0-9_-]{1,64}$/
const IDEMPOTENCY_KEY = /^[A-Za-z0-9._~:-]{8,128}$/
const invalid = (field: string): BookingError => new BookingError('INVALID_INPUT', { field })

/** True for an object with no field that a visitor does not have. */
function isVisitorRecord(input: unknown): input is Record<string, unknown> {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) return false
  return Object.keys(input).every(key => (VISITOR_FIELDS as readonly string[]).includes(key))
}

/** The visitor with only the known fields, or an `INVALID_INPUT` error. */
function cleanVisitor(input: unknown): Visitor {
  if (!isVisitorRecord(input)) throw invalid('visitor')
  const problem = VISITOR_FIELDS.find(field => !visitorFieldOk(field, input))
  if (problem !== undefined) throw invalid(`visitor.${problem}`)
  const clean = cleanedVisitor(input)
  const visitor: Visitor = { name: clean.name ?? '', email: clean.email ?? '' }
  return input.note === undefined ? visitor : { ...visitor, note: clean.note ?? '' }
}

/** True for a range of two numbers, with its end after its start. */
const isRange = (range: TimeRange | undefined): range is TimeRange =>
  Number.isFinite(range?.start) && Number.isFinite(range?.end) && range!.start < range!.end

/** The key of the client for the rate limit, or an `INVALID_INPUT` error. */
function clientKeyOf(options: BookOptions | undefined): string {
  const key: unknown = options?.clientKey
  if (typeof key !== 'string' || key === '' || key.length > 200) throw invalid('clientKey')
  return key
}

/** The parts of a `book` request that a stranger gives, after their checks. */
interface BookRequest {
  slotStart: Instant
  visitor: Visitor
  key: string | undefined
}

function readRequest(slotStart: Instant, visitor: unknown, key: unknown): BookRequest {
  if (key !== undefined && (typeof key !== 'string' || !IDEMPOTENCY_KEY.test(key)))
    throw invalid('idempotencyKey')
  if (!Number.isSafeInteger(slotStart)) throw invalid('slotStart')
  return { slotStart, visitor: cleanVisitor(visitor), key }
}

function checkRule(name: string, rule: RateRule | undefined): void {
  if (rule === undefined) return
  if (!Number.isInteger(rule.limit) || rule.limit < 0 || !(rule.windowMs > 0))
    throw new TypeError(`createBookingService: limits.${name} is not a valid rule.`)
}

const overlaps = (a: TimeRange, b: TimeRange): boolean => a.start < b.end && b.start < a.end

/** The booking of a slot, without the fields of its claim. */
function bookingOf(id: string, page: BookingPage, slot: Slot, request: BookRequest) {
  return {
    id,
    pageId: page.id,
    tenantId: page.tenantId,
    owner: page.owner,
    start: slot.start,
    end: slot.end,
    guard: withBuffers(page, slot),
    localDate: localDate(page.timeZone, slot.start),
    visitor: request.visitor,
    ...(request.key === undefined ? {} : { idempotencyKey: request.key }),
  }
}

const claimOf = (booking: Booking, { maxPerDay }: BookingPage): SlotClaim => ({
  booking,
  ...(maxPerDay === undefined ? {} : { maxPerDay }),
})

type Meeting = Awaited<ReturnType<MeetingPort['createMeeting']>>

/** The fields of a booking that has a meeting. */
const linkOf = (meeting: Meeting | undefined) =>
  meeting === undefined ? {} : { meetingUrl: meeting.url, meetingProvider: meeting.provider }

/** A booking, as the meeting provider and the calendar get it. */
const eventOf = (booking: Booking, page: BookingPage): BookingEvent => ({
  bookingId: booking.id,
  pageId: page.id,
  tenantId: page.tenantId,
  owner: page.owner,
  title: page.title,
  start: booking.start,
  end: booking.end,
  timeZone: page.timeZone,
  visitor: booking.visitor,
})

/** The answer to a request with an idempotency key that a live booking has. */
function replay(existing: Booking, page: BookingPage, request: BookRequest): BookingResult {
  const { slotStart, visitor } = request
  if (existing.start !== slotStart || existing.visitor.email !== visitor.email)
    throw new BookingError('IDEMPOTENCY_CONFLICT')
  if (existing.status !== 'confirmed') throw new BookingError('BOOKING_IN_PROGRESS')
  return resultOf(existing, page)
}

/** The result for the visitor. It copies each field by name, so no other field can pass. */
function resultOf(booking: Booking, page: BookingPage): BookingResult {
  return {
    bookingId: booking.id,
    pageId: booking.pageId,
    start: booking.start,
    end: booking.end,
    timeZone: page.timeZone,
    ...(booking.meetingUrl === undefined ? {} : { meetingUrl: booking.meetingUrl }),
    ...(booking.meetingProvider === undefined ? {} : { meetingProvider: booking.meetingProvider }),
  }
}

/**
 * Makes the server part of the booking module.
 *
 * Each error that it throws for a request is a `BookingError`. Its message is fixed text with no
 * secret and no text from a visitor. The error of a port is the `cause` of a `CALENDAR_FAILED`
 * or `MEETING_FAILED` error: keep the cause in the server log, and do not send it to a client.
 */
export function createBookingService(options: BookingServiceOptions): BookingService {
  const { calendar, meetings, store, now, limits } = options
  const newId = options.newId ?? (() => crypto.randomUUID())
  const maxRangeMs = (limits.maxRangeDays ?? DEFAULT_RANGE_DAYS) * DAY
  const claimMs = limits.claimMs ?? DEFAULT_CLAIM_MS
  checkRule('bookPerClient', limits.bookPerClient)
  checkRule('bookPerPage', limits.bookPerPage)
  checkRule('listPerClient', limits.listPerClient)
  if (!(maxRangeMs > 0))
    throw new TypeError('createBookingService: limits.maxRangeDays is not valid.')
  if (!(claimMs > 0)) throw new TypeError('createBookingService: limits.claimMs is not valid.')

  async function limit(key: string, rule: RateRule, at: Instant): Promise<void> {
    const decision = await limits.limiter.take(key, rule, at)
    if (!decision.allowed)
      throw new BookingError('RATE_LIMITED', { retryAfterMs: decision.retryAfterMs })
  }

  async function pageOf(pageId: string): Promise<BookingPage> {
    if (typeof pageId !== 'string' || !PAGE_ID.test(pageId)) throw invalid('pageId')
    const page = await store.getPage(pageId)
    if (page === undefined) throw new BookingError('PAGE_NOT_FOUND')
    validatePage(page)
    return page
  }

  /** The busy times of the owner: only `start` and `end` of each block. */
  async function busyOf(page: BookingPage, range: TimeRange): Promise<BusyBlock[]> {
    try {
      const blocks = await calendar.freeBusy(page.owner, range)
      return blocks.map(block => ({ start: block.start, end: block.end }))
    } catch (cause) {
      throw new BookingError('CALENDAR_FAILED', { cause })
    }
  }

  /** The live bookings of the owner near `range`. A booking is busy time before the calendar shows it. */
  function bookingsOf(page: BookingPage, range: TimeRange, at: Instant): Promise<Booking[]> {
    return store.liveBookings({
      tenantId: page.tenantId,
      owner: page.owner,
      // Two more days on each side: the daily limit counts each booking of a local day.
      range: { start: range.start - 2 * DAY, end: range.end + 2 * DAY },
      now: at,
    })
  }

  async function slotsOf(page: BookingPage, range: TimeRange, at: Instant): Promise<Slot[]> {
    const asked = withBuffers(page, {
      start: range.start,
      end: range.end + page.slotMinutes * MINUTE,
    })
    const [busy, bookings] = await Promise.all([busyOf(page, asked), bookingsOf(page, range, at)])
    const slots = openSlots(
      page,
      [...busy, ...bookings],
      range,
      at,
      bookings.filter(booking => booking.pageId === page.id).map(booking => booking.start),
    )
    // A booking keeps its own buffers free, also when its page has longer buffers than this page.
    return slots.filter(slot => !bookings.some(booking => overlaps(booking.guard, slot)))
  }

  /** The slot that starts at `start`. A visitor can book only a slot that `openSlots` gives now. */
  async function slotAt(page: BookingPage, start: Instant, at: Instant): Promise<Slot> {
    const point = { start, end: start + 1 }
    const slot = (await slotsOf(page, point, at))[0]
    if (slot !== undefined) return slot
    const free = openSlots(page, [], point, at).length > 0
    throw new BookingError(free ? 'SLOT_TAKEN' : 'SLOT_UNAVAILABLE')
  }

  async function release(bookingId: string): Promise<void> {
    try {
      await store.release(bookingId)
    } catch {
      // The claim ends at `heldUntil`. The error of the request is the one to report.
    }
  }

  /** Makes the meeting of a booking, when the host has a meeting provider. */
  async function meetingOf(event: BookingEvent): Promise<Meeting | undefined> {
    if (meetings === undefined) return undefined
    try {
      return await meetings.createMeeting(event)
    } catch (cause) {
      throw new BookingError('MEETING_FAILED', { cause })
    }
  }

  /** Writes the event of a claimed booking to the calendar. A failure frees the slot. */
  async function writeEvent(
    page: BookingPage,
    booking: Booking,
  ): Promise<{ eventId: string; meeting: Meeting | undefined }> {
    const { guard } = booking
    const event = eventOf(booking, page)
    try {
      // The calendar can have a new event since the first read. Read it again before the write.
      const busy = await busyOf(page, guard)
      if (busy.some(block => block.start < block.end && overlaps(block, guard)))
        throw new BookingError('SLOT_TAKEN')
      const meeting = await meetingOf(event)
      const eventId = await createEvent(event, meeting)
      return { eventId, meeting }
    } catch (error) {
      await release(booking.id)
      throw error
    }
  }

  /** Writes one event to the calendar, and gives its id. */
  async function createEvent(event: BookingEvent, meeting: Meeting | undefined): Promise<string> {
    try {
      return (await calendar.createEvent(event.owner, { ...event, ...linkOf(meeting) })).id
    } catch (cause) {
      throw new BookingError('CALENDAR_FAILED', { cause })
    }
  }

  return {
    async pageSummary(pageId, summaryOptions = {}) {
      const { clientKey } = summaryOptions
      if (clientKey !== undefined && limits.listPerClient !== undefined)
        await limit(`list:client:${clientKey}`, limits.listPerClient, now())
      const page = await pageOf(pageId)
      // Each field by name, so no other field of the page can pass.
      return {
        id: page.id,
        title: page.title,
        timeZone: page.timeZone,
        slotMinutes: page.slotMinutes,
        maxDaysAhead: page.maxDaysAhead,
      }
    },

    async listSlots(pageId, range, listOptions = {}) {
      const at = now()
      const { clientKey } = listOptions
      if (clientKey !== undefined && limits.listPerClient !== undefined)
        await limit(`list:client:${clientKey}`, limits.listPerClient, at)
      if (!isRange(range) || range.end - range.start > maxRangeMs) throw invalid('range')
      const page = await pageOf(pageId)
      // Ask the calendar only for the time that can have a slot.
      const window = {
        start: Math.max(range.start, at + page.minimumNoticeMinutes * MINUTE),
        end: Math.min(range.end, at + page.maxDaysAhead * DAY + 1),
      }
      if (window.start >= window.end) return []
      return slotsOf(page, window, at)
    },

    async book(pageId, slotStart, visitorInput, bookOptions) {
      const at = now()
      // Each request counts, valid or not.
      await limit(`book:client:${clientKeyOf(bookOptions)}`, limits.bookPerClient, at)
      const request = readRequest(slotStart, visitorInput, bookOptions.idempotencyKey)
      const page = await pageOf(pageId)
      await limit(`book:page:${page.id}`, limits.bookPerPage, at)

      if (request.key !== undefined) {
        const existing = await store.findByIdempotencyKey(page.id, request.key, at)
        if (existing !== undefined) return replay(existing, page, request)
      }
      const slot = await slotAt(page, slotStart, at)
      const held = { status: 'held', heldUntil: at + claimMs, createdAt: at } as const
      const booking = { ...bookingOf(newId(), page, slot, request), ...held }
      const claim = await store.claimSlot(claimOf(booking, page), at)
      if (claim.ok) {
        const { eventId, meeting } = await writeEvent(page, booking)
        const confirmed = await store.confirm(booking.id, { eventId, ...linkOf(meeting) })
        return resultOf(confirmed, page)
      }
      if (claim.reason === 'duplicate') return replay(claim.booking, page, request)
      throw new BookingError('SLOT_TAKEN')
    },
  }
}
