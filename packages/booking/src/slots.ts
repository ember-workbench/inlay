// The open slots of a booking page. `openSlots` is a pure function: it reads no clock and no
// calendar.
import { BookingError } from './errors'
import { instantsOfWall, isTimeZone, localDate, wallDate, wallOf } from './zone'
import { WEEKDAYS } from './types'
import type { BookingPage, BusyBlock, Instant, LocalHours, Slot, TimeRange } from './types'

const MINUTE = 60_000
const DAY = 1440 * MINUTE
/** The largest `maxDaysAhead` of a page. It limits the work of one call. */
export const MAX_DAYS_AHEAD = 366

const whole = (value: unknown, min: number, max: number): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max

/** The minutes from 00:00 of an `HH:MM` text, or null when the text is not a time of the day. */
function minutesOf(text: unknown): number | null {
  if (typeof text !== 'string') return null
  const match = /^(\d{2}):(\d{2})$/.exec(text)
  if (match === null) return null
  const minutes = Number(match[1]) * 60 + Number(match[2])
  return Number(match[2]) < 60 && minutes <= 1440 ? minutes : null
}

/** The smallest and the largest value of each number that a page must have. */
const LIMITS = [
  ['slotMinutes', 1, 1440],
  ['stepMinutes', 1, 1440],
  ['bufferBeforeMinutes', 0, 1440],
  ['bufferAfterMinutes', 0, 1440],
  ['minimumNoticeMinutes', 0, MAX_DAYS_AHEAD * 1440],
  ['maxDaysAhead', 1, MAX_DAYS_AHEAD],
] as const

/** True for the hours of one weekday: a list of parts, each with its end after its start. */
function isDay(parts: readonly LocalHours[]): boolean {
  if (!Array.isArray(parts) || parts.length > 48) return false
  for (const part of parts) if (!isPart(part)) return false
  return true
}

function isPart(part: LocalHours | null | undefined): boolean {
  const start = minutesOf(part?.start)
  const end = minutesOf(part?.end)
  return start !== null && end !== null && start < end
}

/** Throws an `INVALID_PAGE` error when a setting of `page` is not valid. */
export function validatePage(page: BookingPage): void {
  const refuse = (field: string): never => {
    throw new BookingError('INVALID_PAGE', { field })
  }
  if (!isTimeZone(page.timeZone)) refuse('timeZone')
  for (const [field, min, max] of LIMITS) if (!whole(page[field], min, max)) refuse(field)
  if (page.maxPerDay !== undefined && !whole(page.maxPerDay, 1, 1440)) refuse('maxPerDay')
  if (typeof page.weeklyHours !== 'object' || page.weeklyHours === null) refuse('weeklyHours')
  if (!WEEKDAYS.every(weekday => isDay(page.weeklyHours[weekday] ?? []))) refuse('weeklyHours')
}

/** The start of the buffer before a slot and the end of the buffer after it. */
export function withBuffers(page: BookingPage, slot: Slot): TimeRange {
  return {
    start: slot.start - page.bufferBeforeMinutes * MINUTE,
    end: slot.end + page.bufferAfterMinutes * MINUTE,
  }
}

function checkRange(range: TimeRange): void {
  if (!Number.isFinite(range?.start) || !Number.isFinite(range?.end) || range.start > range.end)
    throw new BookingError('INVALID_INPUT', { field: 'range' })
}

/**
 * The slots of `page` that a visitor can book and that start in `range`, in the order of time.
 *
 * - A slot is in the weekly hours of the page, on the local clock of its time zone. On a day
 *   when the clocks change, a local time that the clocks skip has no slot, and a local time that
 *   the clocks repeat has one slot, at its first occurrence.
 * - A slot with its buffers overlaps no block of `busy`. A block that only touches is no overlap.
 * - A slot starts no sooner than the minimum notice after `now`, and no later than the limit
 *   ahead.
 * - `booked` is the start of each booking of this page. A local day that has `maxPerDay`
 *   bookings has no slot.
 *
 * Throws an `INVALID_PAGE` error for a page that is not valid, and an `INVALID_INPUT` error for
 * a range that is not valid.
 */
// skillsaw-exempt CQ-PARAM: an exported function, its parameters are the public API.
export function openSlots(
  page: BookingPage,
  busy: readonly BusyBlock[],
  range: TimeRange,
  now: Instant,
  booked: readonly Instant[] = [],
): Slot[] {
  validatePage(page)
  checkRange(range)
  if (!Number.isFinite(now)) throw new BookingError('INVALID_INPUT', { field: 'now' })
  const zone = page.timeZone
  // A slot starts in the range, after the notice and before the limit ahead.
  const first = Math.max(range.start, now + page.minimumNoticeMinutes * MINUTE)
  const last = Math.min(range.end - 1, now + page.maxDaysAhead * DAY)
  if (first > last) return []

  const blocks = busy.filter(block => block.start < block.end)
  const perDay = countDays(page, booked)
  const isOpen = ({ start, end, to }: LocalSlot): boolean => {
    if (start < first || start > last) return false
    // After a clock change, the local end of the slot can be after the hours.
    if (wallOf(zone, end) > to) return false
    const padded = withBuffers(page, { start, end })
    return !blocks.some(block => block.start < padded.end && padded.start < block.end)
  }

  const slots = new Map<Instant, Slot>()
  // One local day on each side, so that no local day of the range is missed.
  const lastDate = wallDate(wallOf(zone, last)) + DAY
  for (let date = wallDate(wallOf(zone, first)) - DAY; date <= lastDate; date += DAY) {
    if (isFull(page, perDay, date)) continue
    for (const slot of localSlots(page, date))
      if (isOpen(slot)) slots.set(slot.start, { start: slot.start, end: slot.end })
  }
  return [...slots.values()].sort((a, b) => a.start - b.start)
}

/** The number of bookings of each local day, for a page with a daily limit. */
function countDays(page: BookingPage, booked: readonly Instant[]): Map<string, number> {
  const perDay = new Map<string, number>()
  if (page.maxPerDay === undefined) return perDay
  for (const start of booked) {
    const date = localDate(page.timeZone, start)
    perDay.set(date, (perDay.get(date) ?? 0) + 1)
  }
  return perDay
}

/** True when the local day `date` has the largest number of bookings of the page. */
function isFull({ maxPerDay }: BookingPage, perDay: Map<string, number>, date: number): boolean {
  if (maxPerDay === undefined) return false
  return (perDay.get(new Date(date).toISOString().slice(0, 10)) ?? 0) >= maxPerDay
}

/** A slot on the local clock. `to` is the wall time of the end of its part of the day. */
interface LocalSlot extends Slot {
  to: number
}

/** The slots in the hours of the local day `date`, open or not. */
function* localSlots(page: BookingPage, date: number): Iterable<LocalSlot> {
  const length = page.slotMinutes * MINUTE
  const parts = page.weeklyHours[WEEKDAYS[new Date(date).getUTCDay()] ?? 'sunday'] ?? []
  for (const part of parts) {
    const to = date + (minutesOf(part.end) ?? 0) * MINUTE
    let wall = date + (minutesOf(part.start) ?? 0) * MINUTE
    for (; wall + length <= to; wall += page.stepMinutes * MINUTE) {
      // No instant: the clocks skip this local time. Two instants: take the first.
      const start = instantsOfWall(page.timeZone, wall)[0]
      if (start !== undefined) yield { start, end: start + length, to }
    }
  }
}
