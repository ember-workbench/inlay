// The store in memory and the store on PostgreSQL (PGlite) run the same tests. PGlite has one
// connection, so these tests do not show that a claim is atomic under concurrency: the tests on
// a PostgreSQL server (`postgres.pg.ts`, `pnpm --filter @inlay-ts/booking test:pg`) show that.
import { PGlite } from '@electric-sql/pglite'
import { describe, expect, it } from 'vitest'
import { createBookingService } from '../src/index.ts'
import { FakeCalendar, MemoryBookingStore, manualClock } from '../src/testing.ts'
import {
  PostgresBookingStore,
  PostgresRateLimiter,
  bookingSchema,
  migrateBookingStore,
} from '../src/postgres.ts'
import { at, page } from './fixtures.ts'
import { rateLimiterSuite } from './limiter-suite.ts'
import { emptyLimiter, emptyStore, prepared } from './postgres-helpers.ts'
import { bookingStoreSuite } from './store-suite.ts'

bookingStoreSuite('memory', async () => {
  const store = new MemoryBookingStore()
  return { store, putPage: (added: Parameters<typeof store.putPage>[0]) => store.putPage(added) }
})

const pglite = new PGlite()
const empty = prepared(pglite)

bookingStoreSuite('PostgreSQL on PGlite', async () => emptyStore(pglite, await empty))
rateLimiterSuite('PostgreSQL on PGlite', async () => emptyLimiter(pglite, await empty))

describe('PostgresBookingStore', () => {
  it('has a schema of statements that can run again', () => {
    expect(bookingSchema.length).toBeGreaterThan(0)
    for (const statement of bookingSchema)
      expect(statement).toMatch(/^\s*create (table|index|unique index|or replace function) /)
    for (const statement of bookingSchema.filter(s => /^\s*create (table|index)/.test(s)))
      expect(statement).toMatch(/if not exists/)
  })

  it('refuses a claim in a transaction with repeatable read isolation', async () => {
    const { store } = await emptyStore(pglite, await empty)
    const claim = {
      booking: {
        id: 'b-1',
        pageId: 'intro',
        tenantId: 'acme',
        owner: 'owner-1',
        start: 0,
        end: 1,
        guard: { start: 0, end: 1 },
        localDate: '1970-01-01',
        visitor: { name: 'Ada', email: 'ada@example.com' },
        status: 'held' as const,
        heldUntil: 10,
        createdAt: 0,
      },
    }
    await expect(
      pglite.transaction(async tx => {
        await tx.query('set transaction isolation level repeatable read')
        await new PostgresBookingStore(tx).claimSlot(claim, 0)
      }),
    ).rejects.toThrow(/read committed/)
    expect(await store.claimSlot(claim, 0)).toEqual({ ok: true })
  })

  it('purges the holds that ended before a time, and no other booking', async () => {
    const { store } = await emptyStore(pglite, await empty)
    const base = {
      pageId: 'intro',
      tenantId: 'acme',
      owner: 'owner-1',
      guard: { start: 0, end: 0 },
      localDate: '2027-01-05',
      visitor: { name: 'Ada', email: 'ada@example.com' },
      status: 'held' as const,
      createdAt: 0,
    }
    const slot = (id: string, start: number, heldUntil: number) => ({
      ...base,
      id,
      start,
      end: start + 10,
      guard: { start, end: start + 10 },
      heldUntil,
    })
    await store.claimSlot({ booking: slot('ended', 0, 50) }, 0)
    await store.claimSlot({ booking: slot('confirmed', 100, 50) }, 0)
    await store.claimSlot({ booking: slot('held', 200, 500) }, 0)
    await store.confirm('confirmed', { eventId: 'event-1' })
    expect(await store.purgeEndedHolds(100)).toBe(1)
    const left = await pglite.query<{ id: string }>(
      'select id from inlay_booking_bookings order by id',
    )
    expect(left.rows.map(row => row.id)).toEqual(['confirmed', 'held'])
  })

  it('purges the rate windows that ended, and no other window', async () => {
    const limiter = await emptyLimiter(pglite, await empty)
    await limiter.take('old', { limit: 1, windowMs: 100 }, 0)
    await limiter.take('new', { limit: 1, windowMs: 1000 }, 0)
    expect(await limiter.purge(500)).toBe(1)
    expect(await limiter.take('new', { limit: 1, windowMs: 1000 }, 600)).toEqual({
      allowed: false,
      retryAfterMs: 400,
    })
  })

  it('books through the service, with the limiter on PostgreSQL', async () => {
    const { store, putPage } = await emptyStore(pglite, await empty)
    await putPage(page())
    const clock = manualClock(at('2027-01-04T12:00:00Z'))
    const calendar = new FakeCalendar()
    const service = createBookingService({
      calendar,
      store,
      now: clock.now,
      limits: {
        limiter: new PostgresRateLimiter(pglite),
        bookPerClient: { limit: 10, windowMs: 60_000 },
        bookPerPage: { limit: 10, windowMs: 60_000 },
      },
    })
    const visitor = { name: 'Ada', email: 'ada@example.com' }
    const start = at('2027-01-05T15:00:00Z')
    const booked = await service.book('intro', start, visitor, {
      clientKey: 'client-1',
      idempotencyKey: 'key-00000001',
    })
    expect(booked.start).toBe(start)
    const again = await service.book('intro', start, visitor, {
      clientKey: 'client-1',
      idempotencyKey: 'key-00000001',
    })
    expect(again).toEqual(booked)
    await expect(
      service.book('intro', start, { name: 'Bo', email: 'bo@example.com' }, { clientKey: 'c-2' }),
    ).rejects.toMatchObject({ code: 'SLOT_TAKEN' })
    expect(calendar.events).toHaveLength(1)
  })

  it('migrates with the module function', async () => {
    const db = new PGlite()
    await migrateBookingStore(db)
    const { rows } = await db.query<{ name: string }>(
      "select table_name as name from information_schema.tables where table_name like 'inlay_booking_%' order by 1",
    )
    expect(rows.map(row => row.name)).toEqual([
      'inlay_booking_bookings',
      'inlay_booking_pages',
      'inlay_booking_rate',
    ])
    await db.close()
  })
})
