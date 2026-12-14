// Ports in memory, for the tests and the stories of a host app. Do not use them in production:
// they keep nothing, and one process only sees them.
import type {
  BookingEvent,
  BookingStore,
  CalendarEvent,
  CalendarPort,
  ClaimResult,
  Clock,
  MeetingPort,
  SlotClaim,
} from './ports'
import type { Booking, BookingPage, BusyBlock, Instant, TimeRange } from './types'

const overlaps = (a: TimeRange, b: TimeRange): boolean => a.start < b.end && b.start < a.end
const live = (booking: Booking, now: Instant): boolean =>
  booking.status === 'confirmed' || booking.heldUntil > now

/** A `BookingStore` in memory. `claimSlot` is atomic because it does not wait for anything. */
export class MemoryBookingStore implements BookingStore {
  readonly #pages = new Map<string, BookingPage>()
  readonly #bookings = new Map<string, Booking>()
  /** The number of calls of `claimSlot`. */
  claims = 0

  constructor(pages: readonly BookingPage[] = []) {
    for (const page of pages) this.putPage(page)
  }

  /** Adds a page, or replaces the page with the same id. */
  putPage(page: BookingPage): void {
    this.#pages.set(page.id, page)
  }

  /** Each booking that the store keeps: held and confirmed. */
  get bookings(): Booking[] {
    return [...this.#bookings.values()].map(booking => ({ ...booking }))
  }

  async getPage(pageId: string): Promise<BookingPage | undefined> {
    return this.#pages.get(pageId)
  }

  async liveBookings(query: {
    tenantId: string
    owner: string
    range: TimeRange
    now: Instant
  }): Promise<Booking[]> {
    return this.bookings.filter(
      booking =>
        booking.tenantId === query.tenantId &&
        booking.owner === query.owner &&
        live(booking, query.now) &&
        overlaps(booking, query.range),
    )
  }

  async findByIdempotencyKey(
    pageId: string,
    key: string,
    now: Instant,
  ): Promise<Booking | undefined> {
    return this.bookings.find(
      booking => booking.pageId === pageId && booking.idempotencyKey === key && live(booking, now),
    )
  }

  async claimSlot(claim: SlotClaim, now: Instant): Promise<ClaimResult> {
    this.claims += 1
    const { booking, maxPerDay } = claim
    const current = this.bookings.filter(other => live(other, now))
    const samePage = current.filter(other => other.pageId === booking.pageId)
    if (booking.idempotencyKey !== undefined) {
      const duplicate = samePage.find(other => other.idempotencyKey === booking.idempotencyKey)
      if (duplicate !== undefined) return { ok: false, reason: 'duplicate', booking: duplicate }
    }
    const taken = current.some(
      other =>
        other.tenantId === booking.tenantId &&
        other.owner === booking.owner &&
        (overlaps(other, booking.guard) || overlaps(other.guard, booking)),
    )
    const full =
      maxPerDay !== undefined &&
      samePage.filter(other => other.localDate === booking.localDate).length >= maxPerDay
    if (taken || full) return { ok: false, reason: 'taken' }
    this.#bookings.set(booking.id, { ...booking, status: 'held' })
    return { ok: true }
  }

  async confirm(
    bookingId: string,
    details: { eventId: string; meetingUrl?: string; meetingProvider?: string },
  ): Promise<Booking> {
    const held = this.#bookings.get(bookingId)
    if (held === undefined) throw new Error(`MemoryBookingStore: no booking ${bookingId}`)
    const confirmed: Booking = { ...held, ...details, status: 'confirmed' }
    this.#bookings.set(bookingId, confirmed)
    return { ...confirmed }
  }

  async release(bookingId: string): Promise<void> {
    if (this.#bookings.get(bookingId)?.status === 'held') this.#bookings.delete(bookingId)
  }
}

/** A `CalendarPort` in memory. Each event that it writes is busy time. */
export class FakeCalendar implements CalendarPort {
  /** The busy times of each owner. */
  busy: BusyBlock[] = []
  /** The events that `createEvent` wrote. */
  events: { id: string; owner: string; event: CalendarEvent }[] = []
  /** The calls of `freeBusy`. */
  queries: { owner: string; range: TimeRange }[] = []
  /** `createEvent` rejects with this error while it is set. */
  failCreate: Error | undefined
  /** Runs at the start of each `freeBusy`, with the number of the call from 1. */
  onFreeBusy: ((call: number) => void) | undefined

  async freeBusy(owner: string, range: TimeRange): Promise<BusyBlock[]> {
    this.queries.push({ owner, range: { ...range } })
    this.onFreeBusy?.(this.queries.length)
    const written = this.events.filter(entry => entry.owner === owner).map(entry => entry.event)
    return [...this.busy, ...written.map(({ start, end }) => ({ start, end }))].filter(block =>
      overlaps(block, range),
    )
  }

  async createEvent(owner: string, event: CalendarEvent): Promise<{ id: string; url?: string }> {
    if (this.failCreate !== undefined) throw this.failCreate
    const id = `event-${this.events.length + 1}`
    this.events.push({ id, owner, event: { ...event } })
    return { id, url: `https://calendar.example/${id}` }
  }
}

/** A `MeetingPort` in memory. */
export class FakeMeetings implements MeetingPort {
  /** The bookings that got a meeting. */
  meetings: BookingEvent[] = []
  /** `createMeeting` rejects with this error while it is set. */
  fail: Error | undefined

  async createMeeting(event: BookingEvent): Promise<{ url: string; provider: string }> {
    if (this.fail !== undefined) throw this.fail
    this.meetings.push({ ...event })
    return { url: `https://meet.example/${event.bookingId}`, provider: 'fake' }
  }
}

/** A clock that a test moves. */
export function manualClock(start: Instant): {
  now: Clock
  set(to: Instant): void
  advance(ms: number): void
} {
  let time = start
  return {
    now: () => time,
    set(to) {
      time = to
    },
    advance(ms) {
      time += ms
    },
  }
}
