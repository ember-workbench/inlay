import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { WEEKDAYS, openSlots } from '../src/index.ts'
import type { BookingPage, BusyBlock, LocalHours, Slot, WeeklyHours } from '../src/index.ts'
import { instantsOfWall, wallOf } from '../src/zone.ts'
import { DAY, MINUTE, at, page } from './fixtures.ts'

// Zones with a clock change of 60 minutes and of 30 minutes, north and south, with an offset
// that is not a whole hour, and with no clock change.
const ZONES = [
  'America/New_York',
  'Europe/London',
  'Australia/Lord_Howe',
  'Pacific/Chatham',
  'America/Santiago',
  'Asia/Kolkata',
  'Pacific/Apia',
  'UTC',
]
// The times near a clock change get more runs.
const CHANGES = ['2027-03-14', '2027-03-28', '2027-04-04', '2027-10-03', '2027-10-31', '2027-11-07']

const clock = (minutes: number): string =>
  `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`

const hours: fc.Arbitrary<LocalHours> = fc
  .tuple(fc.integer({ min: 0, max: 95 }), fc.integer({ min: 1, max: 96 }))
  .filter(([a, b]) => a < b)
  .map(([a, b]) => ({ start: clock(a * 15), end: clock(b * 15) }))

const weeklyHours: fc.Arbitrary<WeeklyHours> = fc
  .array(fc.array(hours, { maxLength: 2 }), { minLength: 7, maxLength: 7 })
  .map(parts => Object.fromEntries(WEEKDAYS.map((weekday, index) => [weekday, parts[index] ?? []])))

const pages: fc.Arbitrary<BookingPage> = fc
  .record({
    timeZone: fc.constantFrom(...ZONES),
    slotMinutes: fc.constantFrom(15, 30, 45, 60, 90),
    stepMinutes: fc.constantFrom(15, 20, 30, 60),
    weeklyHours,
    bufferBeforeMinutes: fc.constantFrom(0, 10, 30),
    bufferAfterMinutes: fc.constantFrom(0, 15, 60),
    minimumNoticeMinutes: fc.constantFrom(0, 60, 1440),
    maxDaysAhead: fc.integer({ min: 1, max: 30 }),
  })
  .map(changes => page(changes))

/** A whole minute within two days of a clock change, or at some other time of 2027. */
const instants: fc.Arbitrary<number> = fc.oneof(
  fc
    .tuple(fc.constantFrom(...CHANGES), fc.integer({ min: -2880, max: 2880 }))
    .map(([date, minutes]) => at(`${date}T12:00:00Z`) + minutes * MINUTE),
  fc
    .integer({ min: 0, max: 364 * 1440 })
    .map(minutes => at('2027-01-01T00:00:00Z') + minutes * MINUTE),
)

const cases = fc
  .record({
    page: pages,
    now: instants,
    // The start of the range, from two days before now, and its length up to three days.
    offset: fc.integer({ min: -2880, max: 2880 }),
    length: fc.integer({ min: 0, max: 3 * 1440 }),
    busy: fc.array(
      fc.tuple(fc.integer({ min: -2880, max: 6 * 1440 }), fc.integer({ min: 0, max: 600 })),
      {
        maxLength: 6,
      },
    ),
  })
  .map(({ page, now, offset, length, busy }) => {
    const start = now + offset * MINUTE
    return {
      page,
      now,
      range: { start, end: start + length * MINUTE },
      busy: busy.map(([from, minutes]): BusyBlock => ({
        start: now + from * MINUTE,
        end: now + (from + minutes) * MINUTE,
      })),
    }
  })

const minutesOf = (text: string): number => Number(text.slice(0, 2)) * 60 + Number(text.slice(3))

/** True when `start` is a slot of the page. This reads each rule from the instant to the clock. */
function isOpen(on: BookingPage, busy: readonly BusyBlock[], now: number, start: number): boolean {
  const length = on.slotMinutes * MINUTE
  if (start < now + on.minimumNoticeMinutes * MINUTE || start > now + on.maxDaysAhead * DAY)
    return false
  const wall = wallOf(on.timeZone, start)
  // In an hour that the clocks repeat, only the first occurrence is a slot.
  if (instantsOfWall(on.timeZone, wall)[0] !== start) return false
  const date = Math.floor(wall / DAY) * DAY
  const minutes = (wall - date) / MINUTE
  const weekday = WEEKDAYS[new Date(date).getUTCDay()]
  const inHours = (weekday ? (on.weeklyHours[weekday] ?? []) : []).some(part => {
    const from = minutesOf(part.start)
    const to = date + minutesOf(part.end) * MINUTE
    return (
      minutes >= from &&
      (minutes - from) % on.stepMinutes === 0 &&
      wall + length <= to &&
      wallOf(on.timeZone, start + length) <= to
    )
  })
  if (!inHours) return false
  const from = start - on.bufferBeforeMinutes * MINUTE
  const to = start + length + on.bufferAfterMinutes * MINUTE
  // A block with no length is not busy time (as in openSlots and the service).
  return !busy.some(block => block.start < block.end && block.start < to && from < block.end)
}

/**
 * A case that fast-check found: a busy block with no length inside a slot. `openSlots` ignores
 * such a block, so the slot is open. Each run checks it first.
 */
const NO_LENGTH_BLOCK = {
  page: page({
    timeZone: 'America/New_York',
    slotMinutes: 15,
    stepMinutes: 15,
    weeklyHours: { tuesday: [{ start: '00:00', end: '10:00' }] },
    bufferBeforeMinutes: 0,
    bufferAfterMinutes: 0,
    minimumNoticeMinutes: 0,
    maxDaysAhead: 1,
  }),
  now: 1805138400000,
  range: { start: 1805138400000, end: 1805169660000 },
  busy: [{ start: 1805169660000, end: 1805169660000 }],
}

describe('openSlots, for each page, time and range', () => {
  it('gives exactly the slots that the rules allow, in order, each one time', () => {
    fc.assert(
      fc.property(cases, ({ page: on, now, range, busy }) => {
        const expected: Slot[] = []
        // Each offset and each setting is a multiple of 5 minutes, so each slot is one too.
        const step = 5 * MINUTE
        for (let start = Math.ceil(range.start / step) * step; start < range.end; start += step)
          if (isOpen(on, busy, now, start))
            expected.push({ start, end: start + on.slotMinutes * MINUTE })
        expect(openSlots(on, busy, range, now)).toEqual(expected)
      }),
      { numRuns: 200, examples: [[NO_LENGTH_BLOCK]] },
    )
  }, 60_000)

  it('gives each slot again when the range is cut in two', () => {
    fc.assert(
      fc.property(
        cases,
        fc.double({ min: 0, max: 1, noNaN: true }),
        ({ page: on, now, range, busy }, cut) => {
          const middle = range.start + Math.floor((range.end - range.start) * cut)
          expect([
            ...openSlots(on, busy, { start: range.start, end: middle }, now),
            ...openSlots(on, busy, { start: middle, end: range.end }, now),
          ]).toEqual(openSlots(on, busy, range, now))
        },
      ),
      { numRuns: 100 },
    )
  }, 60_000)

  it('gives no more slots when there are more busy blocks or a daily limit', () => {
    fc.assert(
      fc.property(
        cases,
        fc.integer({ min: 1, max: 3 }),
        ({ page: on, now, range, busy }, maxPerDay) => {
          const free = openSlots(on, [], range, now)
          const open = openSlots(on, busy, range, now)
          expect(free).toEqual(expect.arrayContaining(open))
          // Each open slot is a booking: no local day then has more open slots than the limit lets.
          const booked = open.slice(0, 4).map(slot => slot.start)
          const capped = openSlots({ ...on, maxPerDay }, busy, range, now, booked)
          expect(open).toEqual(expect.arrayContaining(capped))
          const days = new Map<number, number>()
          for (const start of booked) {
            const date = Math.floor(wallOf(on.timeZone, start) / DAY)
            days.set(date, (days.get(date) ?? 0) + 1)
          }
          for (const slot of capped)
            expect(days.get(Math.floor(wallOf(on.timeZone, slot.start) / DAY)) ?? 0).toBeLessThan(
              maxPerDay,
            )
        },
      ),
      { numRuns: 100 },
    )
  }, 60_000)
})
