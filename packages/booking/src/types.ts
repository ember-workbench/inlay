// The data of the booking module. Each time is an instant: milliseconds since 1970-01-01T00:00Z,
// as `Date.now()` gives. The local time of a page comes from its IANA time zone.

/** A time: milliseconds since 1970-01-01T00:00Z. */
export type Instant = number

/** A range of time. It contains its start and does not contain its end. */
export interface TimeRange {
  start: Instant
  end: Instant
}

export const WEEKDAYS = [
  'sunday',
  'monday',
  'tuesday',
  'wednesday',
  'thursday',
  'friday',
  'saturday',
] as const

export type Weekday = (typeof WEEKDAYS)[number]

/**
 * One part of a day on the local clock of the page, as `HH:MM`. The end is after the start, and
 * `24:00` is the end of the day.
 */
export interface LocalHours {
  start: string
  end: string
}

/** The hours of each weekday. A weekday with no entry has no slot. */
export type WeeklyHours = Partial<Record<Weekday, readonly LocalHours[]>>

/** A page where a visitor books one slot with the owner. */
export interface BookingPage {
  id: string
  /** The tenant of the page (DEC-9). Each booking of the page gets it. */
  tenantId: string
  /** The person whose calendar gets the bookings, as the host app names that person. */
  owner: string
  title: string
  /** The IANA time zone of the weekly hours, for example `Europe/Berlin`. */
  timeZone: string
  /** The length of a slot. */
  slotMinutes: number
  /** The time from the start of one slot to the start of the next. */
  stepMinutes: number
  weeklyHours: WeeklyHours
  /** The free time that a slot needs before its start. */
  bufferBeforeMinutes: number
  /** The free time that a slot needs after its end. */
  bufferAfterMinutes: number
  /** A slot starts no sooner than this time from now. */
  minimumNoticeMinutes: number
  /** A slot starts no later than this number of days (24 hours each) from now. */
  maxDaysAhead: number
  /** The largest number of bookings of this page on one local day. No limit without it. */
  maxPerDay?: number
}

/** A time when the owner is not free. It has no title, no attendee and no reason (FR-A5). */
export interface BusyBlock {
  start: Instant
  end: Instant
}

/** A time that a visitor can book. */
export interface Slot {
  start: Instant
  end: Instant
}

/** The person who books. Each field is text from a stranger: a host renders it as text only. */
export interface Visitor {
  name: string
  email: string
  note?: string
}

/**
 * A booking of one slot. A `held` booking is a claim: it keeps the slot until `heldUntil`, while
 * the service writes the calendar event. A `confirmed` booking has its calendar event.
 */
export interface Booking {
  id: string
  pageId: string
  tenantId: string
  owner: string
  start: Instant
  end: Instant
  /**
   * The slot with the buffers of its page. No other booking of the owner is in this time, and
   * this booking is not in the buffers of another booking.
   */
  guard: TimeRange
  /** The local date of the start in the zone of the page, as `YYYY-MM-DD`. */
  localDate: string
  visitor: Visitor
  status: 'held' | 'confirmed'
  /** The end of the claim of a `held` booking. */
  heldUntil: Instant
  createdAt: Instant
  idempotencyKey?: string
  /** The id of the calendar event. */
  eventId?: string
  meetingUrl?: string
  meetingProvider?: string
}
