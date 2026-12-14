// The tests on a PostgreSQL server: the same behaviour as on PGlite, and the claims and the
// limiter under concurrency. PGlite has one connection, so only a server shows that a claim is
// atomic. Run them on an empty scratch database: they empty the booking tables.
//
//   INLAY_BOOKING_DATABASE_URL=postgres://… pnpm --filter @inlay-ts/booking test:pg
import pg from 'pg'
import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import type { ClaimResult } from '../src/index.ts'
import type { PostgresBookingStore } from '../src/postgres.ts'
import { PostgresRateLimiter } from '../src/postgres.ts'
import { HOUR, MINUTE, at } from './fixtures.ts'
import { rateLimiterSuite } from './limiter-suite.ts'
import { emptyLimiter, emptyStore, prepared } from './postgres-helpers.ts'
import { booking, bookingStoreSuite } from './store-suite.ts'

const url = process.env.INLAY_BOOKING_DATABASE_URL
if (url === undefined || url === '')
  throw new Error('postgres.pg.ts: set INLAY_BOOKING_DATABASE_URL to an empty scratch database.')

/** More connections than parallel claims, so each claim has its own connection. */
const pool = new pg.Pool({ connectionString: url, max: 25 })
const empty = prepared(pool)

afterAll(async () => {
  await pool.end()
})

bookingStoreSuite('PostgreSQL server', async () => emptyStore(pool, await empty))
rateLimiterSuite('PostgreSQL server', async () => emptyLimiter(pool, await empty))

const PARALLEL = 20
const ROUNDS = 10
const NOW = at('2027-01-04T12:00:00Z')

const count = (results: ClaimResult[], ok: boolean) =>
  results.filter(result => result.ok === ok).length

describe('PostgresBookingStore under concurrency', () => {
  let store: PostgresBookingStore

  beforeEach(async () => {
    store = (await emptyStore(pool, await empty)).store
  })

  it('accepts exactly one of 20 parallel claims on overlapping slots (FR-A4)', async () => {
    for (let round = 0; round < ROUNDS; round += 1) {
      const day = at('2027-01-05T10:00:00Z') + round * 24 * HOUR
      const claims = Array.from({ length: PARALLEL }, (_, index) => {
        const start = new Date(day + index * MINUTE).toISOString()
        // Each claim has a different page, so only the owner joins them.
        return booking(start, { pageId: `page-${index}` })
      })
      const results = await Promise.all(
        claims.map(claim => store.claimSlot({ booking: claim }, NOW)),
      )
      expect(count(results, true)).toBe(1)
      expect(results.filter(result => !result.ok && result.reason === 'taken')).toHaveLength(
        PARALLEL - 1,
      )
      const live = await store.liveBookings({
        tenantId: 'acme',
        owner: 'owner-1',
        range: { start: day - HOUR, end: day + 2 * HOUR },
        now: NOW,
      })
      expect(live).toHaveLength(1)
    }
  })

  it('keeps the daily limit with 20 parallel claims on different slots', async () => {
    for (let round = 0; round < ROUNDS; round += 1) {
      const day = at('2027-02-01T00:00:00Z') + round * 24 * HOUR
      const localDate = new Date(day).toISOString().slice(0, 10)
      const claims = Array.from({ length: PARALLEL }, (_, index) =>
        booking(new Date(day + index * HOUR).toISOString(), { localDate }),
      )
      const results = await Promise.all(
        claims.map(claim => store.claimSlot({ booking: claim, maxPerDay: 3 }, NOW)),
      )
      expect(count(results, true)).toBe(3)
      expect(count(results, false)).toBe(PARALLEL - 3)
    }
  })

  it('keeps one booking for 20 parallel claims with the same idempotency key', async () => {
    const day = at('2027-03-01T00:00:00Z')
    const claims = Array.from({ length: PARALLEL }, (_, index) =>
      booking(new Date(day + index * HOUR).toISOString(), { idempotencyKey: 'key-00000001' }),
    )
    const results = await Promise.all(claims.map(claim => store.claimSlot({ booking: claim }, NOW)))
    expect(count(results, true)).toBe(1)
    const winner = claims[results.findIndex(result => result.ok)]
    for (const result of results)
      if (!result.ok) expect(result).toEqual({ ok: false, reason: 'duplicate', booking: winner })
  })
})

describe('PostgresRateLimiter under concurrency', () => {
  it('allows exactly the limit of 50 parallel requests', async () => {
    const limiter = await emptyLimiter(pool, await empty)
    const rule = { limit: 10, windowMs: 60_000 }
    const decisions = await Promise.all(
      Array.from({ length: 50 }, () => limiter.take('client-1', rule, 1000)),
    )
    expect(decisions.filter(decision => decision.allowed)).toHaveLength(10)
  })

  it('purges the windows that ended', async () => {
    const limiter = await emptyLimiter(pool, await empty)
    await limiter.take('old', { limit: 1, windowMs: 100 }, 0)
    await limiter.take('new', { limit: 1, windowMs: 1000 }, 0)
    expect(await limiter.purge(500)).toBe(1)
    expect(await new PostgresRateLimiter(pool).purge(500)).toBe(0)
  })
})
