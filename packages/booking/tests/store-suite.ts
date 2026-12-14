// The behaviour of each `BookingStore`: the store in memory and the store on PostgreSQL run the
// same tests. A backend gives a store with an empty database for each test.
import { beforeEach, describe, expect, it } from 'vitest'
import type { Booking, BookingPage, BookingStore } from '../src/index.ts'
import { HOUR, MINUTE, at, page } from './fixtures.ts'

/** A store and the operation that adds a page. */
export interface StoreUnderTest {
  store: BookingStore
  putPage(page: BookingPage): Promise<void> | void
}

const NOW = at('2027-01-04T12:00:00Z')
const HELD_UNTIL = NOW + 2 * MINUTE

let ids = 0

/** A held booking of the page `intro` of `owner-1` in `acme`, from `start` for one hour. */
export function booking(start: string, changes: Partial<Booking> = {}): Booking {
  ids += 1
  const begin = at(start)
  const end = begin + HOUR
  return {
    id: `booking-${ids}`,
    pageId: 'intro',
    tenantId: 'acme',
    owner: 'owner-1',
    start: begin,
    end,
    guard: { start: begin, end },
    localDate: start.slice(0, 10),
    visitor: { name: 'Ada', email: 'ada@example.com' },
    status: 'held',
    heldUntil: HELD_UNTIL,
    createdAt: NOW,
    ...changes,
  }
}

const byStart = (bookings: Booking[]): Booking[] =>
  [...bookings].sort((a, b) => a.start - b.start || a.id.localeCompare(b.id))

const DAY_RANGE = { start: at('2027-01-01T00:00:00Z'), end: at('2027-01-31T00:00:00Z') }

/** Runs the tests of the `BookingStore` port on the stores that `make` gives. */
export function bookingStoreSuite(name: string, make: () => Promise<StoreUnderTest>): void {
  describe(`BookingStore: ${name}`, () => {
    let store: BookingStore
    let putPage: StoreUnderTest['putPage']

    const live = async (now = NOW, owner = 'owner-1', tenantId = 'acme') =>
      byStart(await store.liveBookings({ tenantId, owner, range: DAY_RANGE, now }))

    beforeEach(async () => {
      const made = await make()
      store = made.store
      putPage = made.putPage.bind(made)
    })

    describe('pages', () => {
      it('gives the page with its id, and nothing for an unknown id', async () => {
        const intro = page({ maxPerDay: 3, bufferAfterMinutes: 15 })
        await putPage(intro)
        expect(await store.getPage('intro')).toEqual(intro)
        expect(await store.getPage('other')).toBeUndefined()
      })

      it('replaces the page with the same id', async () => {
        await putPage(page())
        await putPage(page({ title: 'Long call' }))
        expect((await store.getPage('intro'))?.title).toBe('Long call')
      })
    })

    describe('claimSlot', () => {
      it('keeps the booking as held, with each field', async () => {
        const claimed = booking('2027-01-05T15:00:00Z', {
          guard: { start: at('2027-01-05T14:45:00Z'), end: at('2027-01-05T16:15:00Z') },
          localDate: '2027-01-05',
          visitor: { name: 'Ada <b>', email: 'ada@example.com', note: 'Hi "there"' },
          idempotencyKey: 'key-00000001',
        })
        expect(await store.claimSlot({ booking: claimed }, NOW)).toEqual({ ok: true })
        expect(await live()).toEqual([claimed])
      })

      it('keeps a claim as held, whatever status it has', async () => {
        const claimed = booking('2027-01-05T15:00:00Z', { status: 'confirmed' })
        await store.claimSlot({ booking: claimed }, NOW)
        expect((await live())[0]?.status).toBe('held')
      })

      it('refuses a claim that overlaps a live booking of the same owner, on any page', async () => {
        await store.claimSlot({ booking: booking('2027-01-05T15:00:00Z') }, NOW)
        const other = booking('2027-01-05T15:30:00Z', { pageId: 'other-page' })
        expect(await store.claimSlot({ booking: other }, NOW)).toEqual({
          ok: false,
          reason: 'taken',
        })
        expect(await live()).toHaveLength(1)
      })

      it('accepts a claim that only touches a live booking', async () => {
        await store.claimSlot({ booking: booking('2027-01-05T15:00:00Z') }, NOW)
        expect(await store.claimSlot({ booking: booking('2027-01-05T16:00:00Z') }, NOW)).toEqual({
          ok: true,
        })
        expect(await store.claimSlot({ booking: booking('2027-01-05T14:00:00Z') }, NOW)).toEqual({
          ok: true,
        })
      })

      it('refuses a claim whose guard overlaps the slot of a live booking', async () => {
        await store.claimSlot({ booking: booking('2027-01-05T15:00:00Z') }, NOW)
        const near = booking('2027-01-05T16:00:00Z', {
          guard: { start: at('2027-01-05T15:50:00Z'), end: at('2027-01-05T17:00:00Z') },
        })
        expect(await store.claimSlot({ booking: near }, NOW)).toEqual({
          ok: false,
          reason: 'taken',
        })
      })

      it('refuses a claim whose slot overlaps the guard of a live booking', async () => {
        const first = booking('2027-01-05T15:00:00Z', {
          guard: { start: at('2027-01-05T15:00:00Z'), end: at('2027-01-05T16:15:00Z') },
        })
        await store.claimSlot({ booking: first }, NOW)
        expect(await store.claimSlot({ booking: booking('2027-01-05T16:00:00Z') }, NOW)).toEqual({
          ok: false,
          reason: 'taken',
        })
      })

      it('accepts a claim when only the two guards overlap', async () => {
        const first = booking('2027-01-05T10:00:00Z', {
          guard: { start: at('2027-01-05T09:45:00Z'), end: at('2027-01-05T11:15:00Z') },
        })
        const second = booking('2027-01-05T11:20:00Z', {
          guard: { start: at('2027-01-05T11:10:00Z'), end: at('2027-01-05T12:30:00Z') },
        })
        await store.claimSlot({ booking: first }, NOW)
        expect(await store.claimSlot({ booking: second }, NOW)).toEqual({ ok: true })
      })

      it('accepts the same time for a different owner or a different tenant', async () => {
        await store.claimSlot({ booking: booking('2027-01-05T15:00:00Z') }, NOW)
        const otherOwner = booking('2027-01-05T15:00:00Z', { owner: 'owner-2', pageId: 'p2' })
        const otherTenant = booking('2027-01-05T15:00:00Z', { tenantId: 'globex', pageId: 'p3' })
        expect(await store.claimSlot({ booking: otherOwner }, NOW)).toEqual({ ok: true })
        expect(await store.claimSlot({ booking: otherTenant }, NOW)).toEqual({ ok: true })
      })

      it('accepts a claim over a hold that ended', async () => {
        await store.claimSlot({ booking: booking('2027-01-05T15:00:00Z') }, NOW)
        const later = HELD_UNTIL
        const again = booking('2027-01-05T15:00:00Z', { heldUntil: later + 2 * MINUTE })
        expect(await store.claimSlot({ booking: again }, later)).toEqual({ ok: true })
        expect((await live(later)).map(b => b.id)).toEqual([again.id])
      })

      it('refuses a claim over a confirmed booking after its hold time', async () => {
        const first = booking('2027-01-05T15:00:00Z')
        await store.claimSlot({ booking: first }, NOW)
        await store.confirm(first.id, { eventId: 'event-1' })
        const later = HELD_UNTIL + HOUR
        const again = booking('2027-01-05T15:00:00Z', { heldUntil: later + 2 * MINUTE })
        expect(await store.claimSlot({ booking: again }, later)).toEqual({
          ok: false,
          reason: 'taken',
        })
      })

      it('accepts a claim over a released hold', async () => {
        const first = booking('2027-01-05T15:00:00Z')
        await store.claimSlot({ booking: first }, NOW)
        await store.release(first.id)
        expect(await store.claimSlot({ booking: booking('2027-01-05T15:00:00Z') }, NOW)).toEqual({
          ok: true,
        })
      })
    })

    describe('the daily limit', () => {
      it('refuses a claim when the local day of the page has its number of bookings', async () => {
        const claim = (start: string, changes: Partial<Booking> = {}) =>
          store.claimSlot({ booking: booking(start, changes), maxPerDay: 2 }, NOW)
        expect(await claim('2027-01-05T15:00:00Z')).toEqual({ ok: true })
        expect(await claim('2027-01-05T17:00:00Z')).toEqual({ ok: true })
        expect(await claim('2027-01-05T19:00:00Z')).toEqual({ ok: false, reason: 'taken' })
        // A different local day, and a different page on the same day.
        expect(await claim('2027-01-06T15:00:00Z')).toEqual({ ok: true })
        expect(
          await claim('2027-01-05T21:00:00Z', { pageId: 'other-page', owner: 'owner-2' }),
        ).toEqual({ ok: true })
      })

      it('uses the local date of the booking, not the UTC date', async () => {
        const claim = (start: string, localDate: string) =>
          store.claimSlot({ booking: booking(start, { localDate }), maxPerDay: 1 }, NOW)
        expect(await claim('2027-01-06T02:00:00Z', '2027-01-05')).toEqual({ ok: true })
        expect(await claim('2027-01-05T15:00:00Z', '2027-01-05')).toEqual({
          ok: false,
          reason: 'taken',
        })
      })

      it('does not count a hold that ended, or a released hold', async () => {
        const ended = booking('2027-01-05T15:00:00Z', { heldUntil: NOW + MINUTE })
        const released = booking('2027-01-05T17:00:00Z')
        await store.claimSlot({ booking: ended, maxPerDay: 2 }, NOW)
        await store.claimSlot({ booking: released, maxPerDay: 2 }, NOW)
        await store.release(released.id)
        const later = NOW + MINUTE
        const claim = (start: string) =>
          store.claimSlot(
            { booking: booking(start, { heldUntil: later + 2 * MINUTE }), maxPerDay: 2 },
            later,
          )
        expect(await claim('2027-01-05T19:00:00Z')).toEqual({ ok: true })
        expect(await claim('2027-01-05T21:00:00Z')).toEqual({ ok: true })
        expect(await claim('2027-01-05T23:00:00Z')).toEqual({ ok: false, reason: 'taken' })
      })

      it('has no limit without maxPerDay', async () => {
        for (const hour of ['10', '12', '14', '16', '18'])
          expect(
            await store.claimSlot({ booking: booking(`2027-01-05T${hour}:00:00Z`) }, NOW),
          ).toEqual({
            ok: true,
          })
      })
    })

    describe('the idempotency key', () => {
      it('gives the live booking of the page with the same key', async () => {
        const first = booking('2027-01-05T15:00:00Z', { idempotencyKey: 'key-00000001' })
        await store.claimSlot({ booking: first }, NOW)
        const second = booking('2027-01-05T17:00:00Z', { idempotencyKey: 'key-00000001' })
        expect(await store.claimSlot({ booking: second }, NOW)).toEqual({
          ok: false,
          reason: 'duplicate',
          booking: first,
        })
        expect(await live()).toEqual([first])
      })

      it('answers duplicate before taken', async () => {
        const first = booking('2027-01-05T15:00:00Z', { idempotencyKey: 'key-00000001' })
        await store.claimSlot({ booking: first }, NOW)
        const same = booking('2027-01-05T15:00:00Z', { idempotencyKey: 'key-00000001' })
        expect(await store.claimSlot({ booking: same }, NOW)).toMatchObject({
          ok: false,
          reason: 'duplicate',
        })
      })

      it('accepts the same key on a different page', async () => {
        await store.claimSlot(
          { booking: booking('2027-01-05T15:00:00Z', { idempotencyKey: 'key-00000001' }) },
          NOW,
        )
        const other = booking('2027-01-05T17:00:00Z', {
          pageId: 'other-page',
          idempotencyKey: 'key-00000001',
        })
        expect(await store.claimSlot({ booking: other }, NOW)).toEqual({ ok: true })
      })

      it('accepts the key of a hold that ended, and finds the new booking', async () => {
        await store.claimSlot(
          { booking: booking('2027-01-05T15:00:00Z', { idempotencyKey: 'key-00000001' }) },
          NOW,
        )
        const later = HELD_UNTIL
        const again = booking('2027-01-05T17:00:00Z', {
          idempotencyKey: 'key-00000001',
          heldUntil: later + 2 * MINUTE,
        })
        expect(await store.claimSlot({ booking: again }, later)).toEqual({ ok: true })
        expect(await store.findByIdempotencyKey('intro', 'key-00000001', later)).toEqual(again)
      })

      it('finds only a live booking of the same page', async () => {
        const first = booking('2027-01-05T15:00:00Z', { idempotencyKey: 'key-00000001' })
        await store.claimSlot({ booking: first }, NOW)
        expect(await store.findByIdempotencyKey('intro', 'key-00000001', NOW)).toEqual(first)
        expect(await store.findByIdempotencyKey('other-page', 'key-00000001', NOW)).toBeUndefined()
        expect(await store.findByIdempotencyKey('intro', 'key-00000002', NOW)).toBeUndefined()
        expect(
          await store.findByIdempotencyKey('intro', 'key-00000001', HELD_UNTIL),
        ).toBeUndefined()
      })

      it('finds a confirmed booking after its hold time', async () => {
        const first = booking('2027-01-05T15:00:00Z', { idempotencyKey: 'key-00000001' })
        await store.claimSlot({ booking: first }, NOW)
        await store.confirm(first.id, { eventId: 'event-1' })
        const found = await store.findByIdempotencyKey('intro', 'key-00000001', NOW + HOUR)
        expect(found?.status).toBe('confirmed')
      })
    })

    describe('confirm and release', () => {
      it('confirms a held booking with its event and its meeting', async () => {
        const first = booking('2027-01-05T15:00:00Z')
        await store.claimSlot({ booking: first }, NOW)
        const details = {
          eventId: 'event-1',
          meetingUrl: 'https://meet.example/1',
          meetingProvider: 'fake',
        }
        const confirmed = await store.confirm(first.id, details)
        expect(confirmed).toEqual({ ...first, ...details, status: 'confirmed' })
        expect(await live(NOW + HOUR)).toEqual([confirmed])
      })

      it('confirms a booking with no meeting', async () => {
        const first = booking('2027-01-05T15:00:00Z')
        await store.claimSlot({ booking: first }, NOW)
        expect(await store.confirm(first.id, { eventId: 'event-1' })).toEqual({
          ...first,
          eventId: 'event-1',
          status: 'confirmed',
        })
      })

      it('rejects the confirmation of an unknown booking', async () => {
        await expect(store.confirm('nothing', { eventId: 'event-1' })).rejects.toThrow()
      })

      it('does not release a confirmed booking', async () => {
        const first = booking('2027-01-05T15:00:00Z')
        await store.claimSlot({ booking: first }, NOW)
        await store.confirm(first.id, { eventId: 'event-1' })
        await store.release(first.id)
        expect(await live()).toHaveLength(1)
      })

      it('ignores the release of an unknown booking', async () => {
        await expect(store.release('nothing')).resolves.toBeUndefined()
      })
    })

    describe('liveBookings', () => {
      it('gives the live bookings of the tenant and the owner that overlap the range', async () => {
        const inside = booking('2027-01-05T15:00:00Z')
        const confirmed = booking('2027-01-05T17:00:00Z')
        const ended = booking('2027-01-05T19:00:00Z', { heldUntil: NOW })
        const outside = booking('2027-01-07T15:00:00Z')
        const otherOwner = booking('2027-01-05T15:00:00Z', { owner: 'owner-2', pageId: 'p2' })
        const otherTenant = booking('2027-01-05T15:00:00Z', { tenantId: 'globex', pageId: 'p3' })
        for (const each of [inside, confirmed, ended, outside, otherOwner, otherTenant])
          await store.claimSlot({ booking: each }, NOW - MINUTE)
        await store.confirm(confirmed.id, { eventId: 'event-1' })
        const found = await store.liveBookings({
          tenantId: 'acme',
          owner: 'owner-1',
          range: { start: at('2027-01-05T15:30:00Z'), end: at('2027-01-06T00:00:00Z') },
          now: NOW,
        })
        expect(byStart(found).map(b => b.id)).toEqual([inside.id, confirmed.id])
      })

      it('does not give a booking that only touches the range', async () => {
        await store.claimSlot({ booking: booking('2027-01-05T15:00:00Z') }, NOW)
        const range = { start: at('2027-01-05T16:00:00Z'), end: at('2027-01-05T17:00:00Z') }
        expect(
          await store.liveBookings({ tenantId: 'acme', owner: 'owner-1', range, now: NOW }),
        ).toEqual([])
      })
    })
  })
}
