# PostgreSQL

`@inlay-ts/booking/postgres` has a `BookingStore` and a `RateLimiter` on PostgreSQL. Use both
before the handler goes on the public internet.

The entry has no runtime dependency. It types the database structurally: an object with
`query(text, params)` that gives `{ rows }`. A `pg` `Pool` and PGlite have this shape. Each call
is one statement, so a pool is correct.

## The parts

| Part                      | What it does                                                          |
| ------------------------- | --------------------------------------------------------------------- |
| `migrateBookingStore(db)` | Makes the tables and the claim function. Run it when the host starts. |
| `bookingSchema`           | The same statements, for a host with its own migration tool.          |
| `PostgresBookingStore`    | The store. `putPage(page)` adds or changes a page.                    |
| `PostgresRateLimiter`     | A rate limiter that all the processes of the host share.              |

## The migration

- `migrateBookingStore` runs all the statements in one transaction, with an advisory lock.
- Two processes can start at the same time. Each statement can run again.
- It makes the tables `inlay_booking_pages`, `inlay_booking_bookings` and `inlay_booking_rate`.
- It needs no extension.

## The claim

`claimSlot` is one call of the function `inlay_booking_claim`. The function takes a transaction
advisory lock for the tenant and the owner. A second claim for the same owner waits for the
lock. Then the function checks the idempotency key, the overlap and the daily limit, and writes
the booking as `held`.

Use the isolation level `read committed`, the default of PostgreSQL. The function refuses to
run in `repeatable read`, because there it does not see the claim before it.

`purgeEndedHolds(before)` deletes the holds that ended. Run it from a scheduled job when you
want a smaller table.

## The rate limiter

`PostgresRateLimiter` counts in fixed windows. One statement counts and decides, so parallel
requests of all the processes cannot pass the limit.

- In one window, the limiter allows exactly `limit` requests.
- Across the change of window, a client can make up to `2 × limit` requests in `windowMs`.
- The time comes from the clock of the process, not from the database.

`purge(now)` deletes the windows that ended. Run it from a scheduled job, for example each hour.

## The tests

The store in memory and the store on PostgreSQL run the same tests. `pnpm test` runs them on
PGlite. PGlite has one connection, so it does not show that the claim is atomic. The tests on a
PostgreSQL server do: 20 parallel claims on overlapping slots give exactly one booking. Run them
on an empty scratch database:

```bash
INLAY_BOOKING_DATABASE_URL=postgres://… pnpm --filter @inlay-ts/booking test:pg
```
