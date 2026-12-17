import type { BookingPage } from '../src/index.ts'

export const MINUTE = 60_000
export const HOUR = 60 * MINUTE
export const DAY = 24 * HOUR

/** The instant of an ISO date and time. */
export const at = (iso: string): number => {
  const instant = Date.parse(iso)
  if (Number.isNaN(instant)) throw new Error(`not a date: ${iso}`)
  return instant
}

const NINE_TO_FIVE = [{ start: '09:00', end: '17:00' }]

/** A page in New York: each day 09:00 to 17:00, slots of 60 minutes, no buffer and no notice. */
export function page(changes: Partial<BookingPage> = {}): BookingPage {
  return {
    id: 'intro',
    tenantId: 'acme',
    owner: 'owner-1',
    title: 'Intro call',
    timeZone: 'America/New_York',
    slotMinutes: 60,
    stepMinutes: 60,
    weeklyHours: {
      monday: NINE_TO_FIVE,
      tuesday: NINE_TO_FIVE,
      wednesday: NINE_TO_FIVE,
      thursday: NINE_TO_FIVE,
      friday: NINE_TO_FIVE,
      saturday: NINE_TO_FIVE,
      sunday: NINE_TO_FIVE,
    },
    bufferBeforeMinutes: 0,
    bufferAfterMinutes: 0,
    minimumNoticeMinutes: 0,
    maxDaysAhead: 365,
    ...changes,
  }
}
