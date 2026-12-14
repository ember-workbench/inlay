// The ports of the booking module. The module has no calendar, no meeting and no database of its
// own: the host app gives an object for each port.
import type { Booking, BookingPage, BusyBlock, Instant, TimeRange, Visitor } from './types'

/** The clock: it gives the time now. */
export type Clock = () => Instant

/** A booking, as the meeting provider and the calendar get it. */
export interface BookingEvent {
  bookingId: string
  pageId: string
  tenantId: string
  owner: string
  /** The title of the booking page. */
  title: string
  start: Instant
  end: Instant
  /** The IANA time zone of the booking page. */
  timeZone: string
  /** Text from a stranger. Write it into an event or an email as text only, never as markup. */
  visitor: Visitor
}

/** The event that the calendar writes: the booking, and the meeting when there is one. */
export interface CalendarEvent extends BookingEvent {
  meetingUrl?: string
  meetingProvider?: string
}

/** The calendars of the owners. In a host app with Biscuit, an adapter calls its connectors. */
export interface CalendarPort {
  /**
   * The times when `owner` is busy in `range`. The module reads only `start` and `end` of each
   * block, and gives no other field to a visitor.
   */
  freeBusy(owner: string, range: TimeRange): Promise<BusyBlock[]>
  /** Writes the event to the calendar of `owner`, and invites the visitor. */
  createEvent(owner: string, event: CalendarEvent): Promise<{ id: string; url?: string }>
}

/** A meeting provider. Without one, a booking has no link. */
export interface MeetingPort {
  createMeeting(event: BookingEvent): Promise<{ url: string; provider: string }>
}

/** A claim of one slot. */
export interface SlotClaim {
  /** The booking to keep, with the status `held`. */
  booking: Booking
  /** The daily limit of the page, when it has one. */
  maxPerDay?: number
}

export type ClaimResult =
  | { ok: true }
  /** A live booking has the time, or the local day has its number of bookings. */
  | { ok: false; reason: 'taken' }
  /** A live booking of the page has the same idempotency key. */
  | { ok: false; reason: 'duplicate'; booking: Booking }

/**
 * The pages and the bookings. A booking is live when it is `confirmed`, or when it is `held` and
 * `heldUntil` is after `now`. A booking that is not live does not count in any method.
 */
export interface BookingStore {
  getPage(pageId: string): Promise<BookingPage | undefined>
  /** The live bookings of `owner` in `tenantId` that overlap `range`, on each page. */
  liveBookings(query: {
    tenantId: string
    owner: string
    range: TimeRange
    now: Instant
  }): Promise<Booking[]>
  /** The live booking of the page that has this idempotency key. */
  findByIdempotencyKey(pageId: string, key: string, now: Instant): Promise<Booking | undefined>
  /**
   * Keeps `claim.booking`, unless one of these is true. The check and the write are one atomic
   * step: of two claims at the same time, the store answers one first.
   *
   * 1. A live booking of the same page has the same idempotency key: `duplicate`.
   * 2. A live booking of the same tenant and owner is too near: its slot overlaps the `guard`
   *    of the claim, or its `guard` overlaps the slot of the claim: `taken`.
   * 3. `claim.maxPerDay` live bookings of the same page have the same `localDate`: `taken`.
   */
  claimSlot(claim: SlotClaim, now: Instant): Promise<ClaimResult>
  /** Makes a held booking `confirmed`, with its calendar event and its meeting. */
  confirm(
    bookingId: string,
    details: { eventId: string; meetingUrl?: string; meetingProvider?: string },
  ): Promise<Booking>
  /** Removes a held booking, so its slot is open again. */
  release(bookingId: string): Promise<void>
}

/** No more than `limit` requests in each window of `windowMs`. */
export interface RateRule {
  limit: number
  windowMs: number
}

export interface RateDecision {
  allowed: boolean
  /** The time to wait when the request is not allowed. */
  retryAfterMs: number
}

/** Counts one request for `key`, and says if `rule` allows it. */
export interface RateLimiter {
  take(key: string, rule: RateRule, now: Instant): RateDecision | Promise<RateDecision>
}

/** The limits of the public operations. */
export interface BookingLimits {
  limiter: RateLimiter
  /** The `book` requests of one client key, valid or not. */
  bookPerClient: RateRule
  /** The `book` requests for one page, from all clients. */
  bookPerPage: RateRule
  /** The `listSlots` requests of one client key. No limit without it. */
  listPerClient?: RateRule
  /** The longest range of `listSlots`, in days. 62 without it. */
  maxRangeDays?: number
  /** The time that a claim keeps a slot while the service writes the event. 2 minutes without it. */
  claimMs?: number
}
