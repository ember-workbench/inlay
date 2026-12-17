// Helpers of the PostgreSQL tests: an empty database for each test, on PGlite or on a server.
import type { BookingPage } from '../src/index.ts'
import {
  PostgresBookingStore,
  PostgresRateLimiter,
  migrateBookingStore,
  type Queryable,
} from '../src/postgres.ts'
import type { StoreUnderTest } from './store-suite.ts'

/** Makes the tables once, and gives a function that empties them. */
export async function prepared(db: Queryable): Promise<() => Promise<void>> {
  await migrateBookingStore(db)
  // The second migration changes nothing: each statement can run again.
  await migrateBookingStore(db)
  return async () => {
    await db.query('truncate inlay_booking_bookings, inlay_booking_pages, inlay_booking_rate')
  }
}

/** A store on `db` after `empty`. */
export async function emptyStore(
  db: Queryable,
  empty: () => Promise<void>,
): Promise<StoreUnderTest & { store: PostgresBookingStore }> {
  await empty()
  const store = new PostgresBookingStore(db)
  return { store, putPage: (page: BookingPage) => store.putPage(page) }
}

/** A limiter on `db` after `empty`. */
export async function emptyLimiter(
  db: Queryable,
  empty: () => Promise<void>,
): Promise<PostgresRateLimiter> {
  await empty()
  return new PostgresRateLimiter(db)
}
