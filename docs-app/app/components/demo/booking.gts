// The live booking page of the guide. A client in the page gives the open times and books them:
// there is no server, no calendar and no email. A booked time is no longer open, until the page
// loads again in a new tab.
import { BookingPage } from '@inlay-ts/ember'
import type {
  BookingConfirmation,
  BookingPageClient,
  BookingPageSummary,
  BookingSlot,
  BookingVisitor,
  BookingVisitorField,
} from '@inlay-ts/ember'
import '@ember-joinery/ember/tokens.css'
import '@ember-joinery/ember/themes/zinc.css'
import '@ember-joinery/ember/joinery.css'

const HOUR = 3_600_000
const DAY = 24 * HOUR

/** The hours of the open times, in UTC: 9, 10 and 11 in the morning and 2 in New York (winter). */
const HOURS_UTC = [14, 15, 16, 19]

const PAGE: BookingPageSummary = {
  id: 'intro',
  title: 'Intro call',
  timeZone: 'America/New_York',
  slotMinutes: 60,
  maxDaysAhead: 14,
}

/** The open times of the next 7 days from tomorrow, Monday to Friday. */
function openTimes(now: number): BookingSlot[] {
  const today = Math.floor(now / DAY) * DAY
  const slots: BookingSlot[] = []
  for (let day = 1; day <= 7; day++) {
    const midnight = today + day * DAY
    const weekday = new Date(midnight).getUTCDay()
    if (weekday === 0 || weekday === 6) continue
    for (const hour of HOURS_UTC) {
      const start = midnight + hour * HOUR
      slots.push({ start, end: start + HOUR })
    }
  }
  return slots
}

/** The times that a visitor booked in this tab. */
const BOOKED = new Set<number>()
let bookings = 0

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

const client: BookingPageClient = {
  page: async () => PAGE,
  slots: async (_pageId, range) =>
    openTimes(Date.now()).filter(
      slot => !BOOKED.has(slot.start) && slot.start >= range.start && slot.end <= range.end,
    ),
  book: async (_pageId: string, start: number): Promise<BookingConfirmation> => {
    BOOKED.add(start)
    bookings += 1
    return {
      id: `demo-${bookings}`,
      start,
      end: start + HOUR,
      timeZone: PAGE.timeZone,
      meetingUrl: `https://meet.example/demo-${bookings}`,
    }
  },
  checkVisitor: (visitor: BookingVisitor): BookingVisitorField[] => [
    ...(visitor.name.trim() === '' ? (['name'] as const) : []),
    ...(EMAIL.test(visitor.email.trim()) ? [] : (['email'] as const)),
  ],
}

export const BookingDemo = <template>
  {{! The frame of a live example of the guide. The guide adds no heading link in it. }}
  <div class='example' data-test-booking-demo>
    <div style='padding: 1rem; background: var(--background); color: var(--foreground)'>
      <BookingPage @client={{client}} @pageId='intro' />
    </div>
  </div>
</template>
