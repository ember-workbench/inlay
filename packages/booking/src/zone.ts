// Time zone maths on `Intl.DateTimeFormat`, so the same code runs in Node and in a browser.
//
// A "wall time" is a local date and time, written as the instant that has the same fields in
// UTC. So the wall time of 09:00 on 15 January is `Date.UTC(2027, 0, 15, 9)` in each zone.
import type { Instant } from './types'

const DAY = 86_400_000

const formats = new Map<string, Intl.DateTimeFormat>()

function formatOf(zone: string): Intl.DateTimeFormat {
  let format = formats.get(zone)
  if (format === undefined) {
    format = new Intl.DateTimeFormat('en-US', {
      timeZone: zone,
      calendar: 'gregory',
      numberingSystem: 'latn',
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    })
    formats.set(zone, format)
  }
  return format
}

/** True when `zone` is a time zone that this runtime knows. */
export function isTimeZone(zone: string): boolean {
  if (typeof zone !== 'string' || zone === '') return false
  try {
    formatOf(zone)
    return true
  } catch {
    return false
  }
}

/** The wall time of `instant` in `zone`. */
export function wallOf(zone: string, instant: Instant): number {
  const fields = { year: 0, month: 0, day: 0, hour: 0, minute: 0, second: 0 }
  for (const { type, value } of formatOf(zone).formatToParts(instant))
    if (type in fields) fields[type as keyof typeof fields] = Number(value)
  const milliseconds = ((instant % 1000) + 1000) % 1000
  return (
    Date.UTC(fields.year, fields.month - 1, fields.day, fields.hour, fields.minute, fields.second) +
    milliseconds
  )
}

/**
 * The instants that have the wall time `wall` in `zone`, the first one first. There is one for a
 * usual time, none for a time that the clocks skip, and two for a time that the clocks repeat.
 */
export function instantsOfWall(zone: string, wall: number): Instant[] {
  // The offsets one day before and one day after include each offset that `wall` can have.
  const offsets = new Set([DAY, -DAY].map(shift => wallOf(zone, wall + shift) - (wall + shift)))
  const instants: Instant[] = []
  for (const offset of offsets) {
    const instant = wall - offset
    if (wallOf(zone, instant) === wall) instants.push(instant)
  }
  return instants.sort((a, b) => a - b)
}

/** The wall time of 00:00 on the local date of `wall`. */
export function wallDate(wall: number): number {
  return Math.floor(wall / DAY) * DAY
}

/** The local date of `instant` in `zone`, as `YYYY-MM-DD`. */
export function localDate(zone: string, instant: Instant): string {
  return new Date(wallOf(zone, instant)).toISOString().slice(0, 10)
}
