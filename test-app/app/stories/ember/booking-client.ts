// A booking client in memory for the stories of `<Inlay::BookingPage>`. The stories do not use a
// server: the client gives a fixed page and fixed open times, and each booking succeeds.
import type {
  BookingConfirmation,
  BookingPageClient,
  BookingPageSummary,
  BookingSlot,
  BookingVisitor,
  BookingVisitorField,
} from '@inlay-ts/ember'

const HOUR = 3_600_000

/** The open times: in New York 9, 10 and 11 in the morning, on two days in January 2027. */
export const OPEN_SLOTS: BookingSlot[] = [
  '2027-01-15T14:00:00Z',
  '2027-01-15T15:00:00Z',
  '2027-01-15T16:00:00Z',
  '2027-01-18T14:00:00Z',
  '2027-01-18T15:00:00Z',
].map(iso => ({ start: Date.parse(iso), end: Date.parse(iso) + HOUR }))

export const INTRO_CALL: BookingPageSummary = {
  id: 'intro',
  title: 'Intro call',
  timeZone: 'America/New_York',
  slotMinutes: 60,
  maxDaysAhead: 30,
}

/** A client with `slots` as the open times. */
export function storyClient(slots: BookingSlot[] = OPEN_SLOTS): BookingPageClient {
  return {
    page: async () => INTRO_CALL,
    slots: async () => slots,
    book: async (_pageId: string, start: number): Promise<BookingConfirmation> => ({
      id: 'story-booking',
      start,
      end: start + HOUR,
      timeZone: INTRO_CALL.timeZone,
      meetingUrl: 'https://meet.example/story-booking',
    }),
    checkVisitor: (visitor: BookingVisitor): BookingVisitorField[] => [
      ...(visitor.name.trim() === '' ? (['name'] as const) : []),
      ...(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(visitor.email.trim()) ? [] : (['email'] as const)),
    ],
  }
}

/** The clock of the stories: a Thursday before the open times. */
export const storyNow = () => Date.parse('2027-01-14T12:00:00Z')
