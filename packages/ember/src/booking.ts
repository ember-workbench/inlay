// The plain parts of `<Inlay::BookingPage>`: the client that it uses, its text catalog, and the
// time maths of its day picker. The client has the shape of `createBookingClient` of
// `@inlay-ts/booking`. This addon does not depend on that package: it types the client
// structurally, as `@inlay-ts/core` types the map that it writes.

/** A time that a visitor can book. Each time is milliseconds since 1970, as `Date.now()` gives. */
export interface BookingSlot {
  start: number
  end: number
}

/** What a visitor sees of a booking page. */
export interface BookingPageSummary {
  id: string
  title: string
  /** The IANA time zone of the page. */
  timeZone: string
  slotMinutes: number
  maxDaysAhead: number
}

/** The person who books. Each field is text from the visitor. */
export interface BookingVisitor {
  name: string
  email: string
  note?: string
}

export type BookingVisitorField = 'name' | 'email' | 'note'

/** A booking, as the visitor gets it. */
export interface BookingConfirmation {
  id: string
  start: number
  end: number
  timeZone: string
  meetingUrl?: string
}

/**
 * The client of the public routes of the booking module: `createBookingClient` of
 * `@inlay-ts/booking`. A request that fails rejects with an error that has a `code`
 * (`SLOT_TAKEN`, `RATE_LIMITED`, `INVALID_INPUT` and the other codes of the module), and for
 * `INVALID_INPUT` a `field`.
 */
export interface BookingPageClient {
  page(pageId: string): Promise<BookingPageSummary>
  slots(pageId: string, range: { start: number; end: number }): Promise<BookingSlot[]>
  book(
    pageId: string,
    start: number,
    visitor: BookingVisitor,
    options?: { idempotencyKey?: string },
  ): Promise<BookingConfirmation>
  /** The fields that the server refuses, with the rules of the server. */
  checkVisitor(visitor: BookingVisitor): BookingVisitorField[]
}

/**
 * Each text that the booking page shows. A host gives its own texts to brand and translate the
 * page. `{name}` in a text is a value that the page puts in, always as text.
 */
export interface BookingTexts {
  loading: string
  unavailable: string
  retry: string
  /** `{zone}`: the zone of the times on the page. */
  timesIn: string
  /** The label of the switch. `{zone}`: the zone of the page. */
  usePageZone: string
  dayPicker: string
  slotPicker: string
  noSlots: string
  formTitle: string
  name: string
  email: string
  note: string
  nameProblem: string
  emailProblem: string
  noteProblem: string
  chooseSlot: string
  submit: string
  submitting: string
  slotTaken: string
  rateLimited: string
  failed: string
  bookedTitle: string
  /** `{title}`: the title of the page. `{when}`: the day and the times. */
  bookedWhen: string
  /** `{name}`: the name that the visitor typed. */
  bookedThanks: string
  joinMeeting: string
  noMeeting: string
  /** The brand line at the end of the page. */
  brand: string
}

export const DEFAULT_BOOKING_TEXTS: Readonly<BookingTexts> = Object.freeze({
  loading: 'Loading the open times.',
  unavailable: 'This booking page is not available.',
  retry: 'Try again',
  timesIn: 'Times are in {zone}.',
  usePageZone: 'Show the times in {zone}',
  dayPicker: 'Day',
  slotPicker: 'Time',
  noSlots: 'There are no open times now. Try again later.',
  formTitle: 'Your details',
  name: 'Name',
  email: 'Email',
  note: 'Note (optional)',
  nameProblem: 'Type your name. Use no more than 100 characters.',
  emailProblem: 'Type one email address, for example name@example.com.',
  noteProblem: 'Use no more than 1000 characters, and no control characters.',
  chooseSlot: 'Choose a time.',
  submit: 'Book this time',
  submitting: 'Booking',
  slotTaken: 'Someone booked this time a moment ago. These times are open:',
  rateLimited: 'Too many attempts. Wait some minutes, then try again.',
  failed: 'The booking did not complete. Try again.',
  bookedTitle: 'You are booked',
  bookedWhen: '{title}: {when}',
  bookedThanks: 'Thank you, {name}.',
  joinMeeting: 'Open the meeting link',
  noMeeting: 'The invitation is in your email.',
  brand: 'Booking by Inlay',
})

/** The default texts, with the texts of the host in their place. */
export function bookingTexts(host: Partial<BookingTexts> | undefined): BookingTexts {
  return { ...DEFAULT_BOOKING_TEXTS, ...host }
}

/** `template` with each `{name}` of `values` in its place. The result is text, not markup. */
export function fillText(template: string, values: Record<string, string>): string {
  return template.replace(/\{(\w+)\}/g, (whole, name: string) =>
    Object.hasOwn(values, name) ? (values[name] ?? whole) : whole,
  )
}

/** A slot, as the slot list shows it. */
export interface SlotView extends BookingSlot {
  /** The start, as text: the value of the slot in the list. */
  key: string
  /** The start on the local clock, for example `9:00 AM`. */
  label: string
}

/** One local day with its slots. */
export interface DayView {
  /** The local date, `YYYY-MM-DD`. */
  key: string
  /** For example `Friday, January 15`. */
  label: string
  slots: SlotView[]
}

/** The formats of a day view in `timeZone`. A format costs much more to make than to use. */
function dayFormats(timeZone: string, locale: string | undefined) {
  return {
    // `en-CA` writes a date as `YYYY-MM-DD`.
    key: new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }),
    day: new Intl.DateTimeFormat(locale, {
      timeZone,
      weekday: 'long',
      month: 'long',
      day: 'numeric',
    }),
    time: new Intl.DateTimeFormat(locale, { timeZone, hour: 'numeric', minute: '2-digit' }),
  }
}

/** The slots on each local day in `timeZone`, in the order of time. */
export function groupByDay(
  slots: readonly BookingSlot[],
  timeZone: string,
  locale?: string,
): DayView[] {
  const formats = dayFormats(timeZone, locale)
  const days = new Map<string, DayView>()
  for (const slot of [...slots].sort((a, b) => a.start - b.start)) {
    const key = formats.key.format(slot.start)
    let day = days.get(key)
    if (day === undefined) {
      day = { key, label: formats.day.format(slot.start), slots: [] }
      days.set(key, day)
    }
    day.slots.push({
      start: slot.start,
      end: slot.end,
      key: String(slot.start),
      label: formats.time.format(slot.start),
    })
  }
  return [...days.values()]
}

/** The day and the times of a slot, for example `Friday, January 15, 2027, 9:00 AM – 10:00 AM`. */
export function whenText(slot: BookingSlot, timeZone: string, locale?: string): string {
  const day = new Intl.DateTimeFormat(locale, {
    timeZone,
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  }).format(slot.start)
  const time = new Intl.DateTimeFormat(locale, { timeZone, hour: 'numeric', minute: '2-digit' })
  return `${day}, ${time.format(slot.start)} – ${time.format(slot.end)}`
}

/** An IANA zone name to show: `America/New York`. */
export function zoneName(timeZone: string): string {
  return timeZone.replaceAll('_', ' ')
}

/** The time zone of the browser. */
export function browserTimeZone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone
}

/** The first `count` slots that start after `after`. */
export function nextSlots(
  slots: readonly BookingSlot[],
  after: number,
  count: number,
): BookingSlot[] {
  return slots.filter(slot => slot.start > after).slice(0, count)
}

const DAY = 86_400_000
/** The longest range that the page asks for. The server refuses a range of more than 62 days. */
const MAX_RANGE_DAYS = 28

/** The range of the slots that the page asks for. */
export function slotsRange(now: number, maxDaysAhead: number): { start: number; end: number } {
  return { start: now, end: now + Math.min(maxDaysAhead, MAX_RANGE_DAYS) * DAY }
}

/** `url` when it is an `http` or `https` link, and `undefined` for each other value. */
export function safeLink(url: string | undefined): string | undefined {
  if (url === undefined) return undefined
  let parsed: URL
  try {
    parsed = new URL(url)
  } catch {
    return undefined
  }
  return parsed.protocol === 'https:' || parsed.protocol === 'http:' ? parsed.href : undefined
}
