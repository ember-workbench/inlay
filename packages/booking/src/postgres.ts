// The booking store and the rate limiter on PostgreSQL. This entry has no runtime dependency: it
// types the database structurally, so a `pg` Pool, PGlite and the Dovetail types all fit.
//
// The claim is one call of the function `inlay_booking_claim`. The function takes a transaction
// advisory lock for the tenant and the owner, then checks and writes. Each statement of a PL/pgSQL
// function gets a new snapshot in `read committed`, so a claim that waited for the lock sees the
// booking of the claim before it. The lock ends with the transaction of the call.
import type {
  BookingStore,
  ClaimResult,
  RateDecision,
  RateLimiter,
  RateRule,
  SlotClaim,
} from './ports'
import type { Booking, BookingPage, Instant, TimeRange, Visitor } from './types'

/** A row of a query result. */
export type Row = Record<string, unknown>

/**
 * A PostgreSQL pool or client: a `pg.Pool`, PGlite, or the `PgQueryable` of Dovetail. Each call
 * is one statement. The store never needs two statements in one transaction.
 */
export interface Queryable {
  query<R extends Row = Row>(text: string, params?: unknown[]): Promise<{ rows: R[] }>
}

/** The first key of each advisory lock of this module: `inlb` in ASCII. */
const LOCK_CLASS = 0x696e6c62

const LIVE = `(status = 'confirmed' or held_until_ms > p_now)`

/**
 * The tables, the indexes and the claim function. Each statement can run again. Run them in
 * order, or call `migrateBookingStore`.
 */
export const bookingSchema: readonly string[] = [
  `create table if not exists inlay_booking_pages (
    id text primary key,
    tenant_id text not null,
    owner text not null,
    page jsonb not null
  )`,
  `create table if not exists inlay_booking_bookings (
    id text primary key,
    page_id text not null,
    tenant_id text not null,
    owner text not null,
    start_ms bigint not null,
    end_ms bigint not null,
    guard_start_ms bigint not null,
    guard_end_ms bigint not null,
    local_date text not null,
    visitor jsonb not null,
    status text not null check (status in ('held', 'confirmed')),
    held_until_ms bigint not null,
    created_at_ms bigint not null,
    idempotency_key text,
    event_id text,
    meeting_url text,
    meeting_provider text,
    check (start_ms < end_ms),
    check (guard_start_ms <= start_ms and end_ms <= guard_end_ms),
    unique (page_id, idempotency_key)
  )`,
  `create index if not exists inlay_booking_bookings_owner
    on inlay_booking_bookings (tenant_id, owner, guard_start_ms)`,
  `create index if not exists inlay_booking_bookings_day
    on inlay_booking_bookings (page_id, local_date)`,
  `create index if not exists inlay_booking_bookings_holds
    on inlay_booking_bookings (held_until_ms) where status = 'held'`,
  `create table if not exists inlay_booking_rate (
    key text primary key,
    window_end_ms bigint not null,
    count integer not null
  )`,
  `create index if not exists inlay_booking_rate_end on inlay_booking_rate (window_end_ms)`,
  `create or replace function inlay_booking_claim(
    p_id text, p_page_id text, p_tenant_id text, p_owner text,
    p_start bigint, p_end bigint, p_guard_start bigint, p_guard_end bigint,
    p_local_date text, p_visitor jsonb, p_held_until bigint, p_created_at bigint,
    p_key text, p_max_per_day integer, p_now bigint
  ) returns table (outcome text, booking jsonb)
  language plpgsql volatile as $claim$
  declare
    found inlay_booking_bookings;
  begin
    -- In repeatable read, a claim that waited for the lock does not see the claim before it.
    if current_setting('transaction_isolation') = 'repeatable read' then
      raise exception 'inlay_booking_claim needs read committed or serializable isolation';
    end if;
    perform pg_advisory_xact_lock(${LOCK_CLASS}, hashtext(p_tenant_id || chr(31) || p_owner));

    if p_key is not null then
      select * into found from inlay_booking_bookings
        where page_id = p_page_id and idempotency_key = p_key and ${LIVE}
        limit 1;
      if found.id is not null then
        return query select 'duplicate'::text, to_jsonb(found);
        return;
      end if;
      -- A booking that is not live keeps no key, so the unique constraint accepts the claim.
      update inlay_booking_bookings set idempotency_key = null
        where page_id = p_page_id and idempotency_key = p_key;
    end if;

    if exists (
      select 1 from inlay_booking_bookings
      where tenant_id = p_tenant_id and owner = p_owner and ${LIVE}
        -- Its slot overlaps the guard of the claim, or its guard overlaps the slot of the claim.
        and ((start_ms < p_guard_end and p_guard_start < end_ms)
          or (guard_start_ms < p_end and p_start < guard_end_ms))
    ) then
      return query select 'taken'::text, null::jsonb;
      return;
    end if;

    if p_max_per_day is not null and (
      select count(*) from inlay_booking_bookings
      where page_id = p_page_id and local_date = p_local_date and ${LIVE}
    ) >= p_max_per_day then
      return query select 'taken'::text, null::jsonb;
      return;
    end if;

    insert into inlay_booking_bookings (
      id, page_id, tenant_id, owner, start_ms, end_ms, guard_start_ms, guard_end_ms,
      local_date, visitor, status, held_until_ms, created_at_ms, idempotency_key
    ) values (
      p_id, p_page_id, p_tenant_id, p_owner, p_start, p_end, p_guard_start, p_guard_end,
      p_local_date, p_visitor, 'held', p_held_until, p_created_at, p_key
    );
    return query select 'ok'::text, null::jsonb;
  end
  $claim$`,
]

/**
 * Makes the tables and the claim function, or changes nothing when they are there. One
 * statement, so the lock and the schema are in one transaction, also on a pool.
 */
export async function migrateBookingStore(db: Queryable): Promise<void> {
  await db.query(
    `do $migrate$ begin
      perform pg_advisory_xact_lock(${LOCK_CLASS}, 0);
      ${bookingSchema.join(';\n')};
    end $migrate$`,
  )
}

const ms = (value: unknown): Instant => Number(value)
const text = (value: unknown): string | undefined =>
  value === null || value === undefined ? undefined : String(value)
const json = <T>(value: unknown): T => (typeof value === 'string' ? JSON.parse(value) : value) as T

/** The booking of a row of `inlay_booking_bookings`, or of its `to_jsonb`. */
function bookingOf(row: Row): Booking {
  const optional = {
    idempotencyKey: text(row.idempotency_key),
    eventId: text(row.event_id),
    meetingUrl: text(row.meeting_url),
    meetingProvider: text(row.meeting_provider),
  }
  const booking: Booking = {
    id: String(row.id),
    pageId: String(row.page_id),
    tenantId: String(row.tenant_id),
    owner: String(row.owner),
    start: ms(row.start_ms),
    end: ms(row.end_ms),
    guard: { start: ms(row.guard_start_ms), end: ms(row.guard_end_ms) },
    localDate: String(row.local_date),
    visitor: json<Visitor>(row.visitor),
    status: row.status === 'confirmed' ? 'confirmed' : 'held',
    heldUntil: ms(row.held_until_ms),
    createdAt: ms(row.created_at_ms),
  }
  for (const [key, value] of Object.entries(optional))
    if (value !== undefined) Object.assign(booking, { [key]: value })
  return booking
}

/** The parameters of `inlay_booking_claim`, without the time now. */
const claimParams = ({ booking, maxPerDay }: SlotClaim): unknown[] => [
  booking.id,
  booking.pageId,
  booking.tenantId,
  booking.owner,
  booking.start,
  booking.end,
  booking.guard.start,
  booking.guard.end,
  booking.localDate,
  JSON.stringify(booking.visitor),
  booking.heldUntil,
  booking.createdAt,
  booking.idempotencyKey ?? null,
  maxPerDay ?? null,
]

const LIVE_ROW = `(status = 'confirmed' or held_until_ms > $1)`

/**
 * A `BookingStore` on PostgreSQL. `claimSlot` is atomic across connections and processes: see
 * `inlay_booking_claim`. Run `migrateBookingStore` (or `bookingSchema`) before the first call.
 */
export class PostgresBookingStore implements BookingStore {
  readonly #db: Queryable

  constructor(db: Queryable) {
    this.#db = db
  }

  /** Adds a page, or replaces the page with the same id. */
  async putPage(page: BookingPage): Promise<void> {
    await this.#db.query(
      `insert into inlay_booking_pages (id, tenant_id, owner, page) values ($1, $2, $3, $4::jsonb)
       on conflict (id) do update
       set tenant_id = excluded.tenant_id, owner = excluded.owner, page = excluded.page`,
      [page.id, page.tenantId, page.owner, JSON.stringify(page)],
    )
  }

  async getPage(pageId: string): Promise<BookingPage | undefined> {
    const { rows } = await this.#db.query<{ page: unknown }>(
      'select page from inlay_booking_pages where id = $1',
      [pageId],
    )
    return rows[0] === undefined ? undefined : json<BookingPage>(rows[0].page)
  }

  async liveBookings(query: {
    tenantId: string
    owner: string
    range: TimeRange
    now: Instant
  }): Promise<Booking[]> {
    const { rows } = await this.#db.query(
      `select * from inlay_booking_bookings
       where tenant_id = $2 and owner = $3 and start_ms < $5 and $4 < end_ms and ${LIVE_ROW}
       order by start_ms, id`,
      [query.now, query.tenantId, query.owner, query.range.start, query.range.end],
    )
    return rows.map(bookingOf)
  }

  async findByIdempotencyKey(
    pageId: string,
    key: string,
    now: Instant,
  ): Promise<Booking | undefined> {
    const { rows } = await this.#db.query(
      `select * from inlay_booking_bookings
       where page_id = $2 and idempotency_key = $3 and ${LIVE_ROW}
       limit 1`,
      [now, pageId, key],
    )
    return rows[0] === undefined ? undefined : bookingOf(rows[0])
  }

  async claimSlot(claim: SlotClaim, now: Instant): Promise<ClaimResult> {
    const { rows } = await this.#db.query<{ outcome: string; booking: unknown }>(
      `select outcome, booking from inlay_booking_claim(
        $1::text, $2::text, $3::text, $4::text, $5::bigint, $6::bigint, $7::bigint, $8::bigint,
        $9::text, $10::jsonb, $11::bigint, $12::bigint, $13::text, $14::integer, $15::bigint)`,
      [...claimParams(claim), now],
    )
    const outcome = rows[0]?.outcome
    if (outcome === 'ok') return { ok: true }
    if (outcome === 'taken') return { ok: false, reason: 'taken' }
    if (outcome === 'duplicate' && rows[0] !== undefined)
      return { ok: false, reason: 'duplicate', booking: bookingOf(json<Row>(rows[0].booking)) }
    throw new Error('PostgresBookingStore: inlay_booking_claim gave no known outcome')
  }

  async confirm(
    bookingId: string,
    details: { eventId: string; meetingUrl?: string; meetingProvider?: string },
  ): Promise<Booking> {
    const { rows } = await this.#db.query(
      `update inlay_booking_bookings
       set status = 'confirmed', event_id = $2,
         meeting_url = coalesce($3, meeting_url),
         meeting_provider = coalesce($4, meeting_provider)
       where id = $1
       returning *`,
      [bookingId, details.eventId, details.meetingUrl ?? null, details.meetingProvider ?? null],
    )
    if (rows[0] === undefined) throw new Error(`PostgresBookingStore: no booking ${bookingId}`)
    return bookingOf(rows[0])
  }

  async release(bookingId: string): Promise<void> {
    await this.#db.query(`delete from inlay_booking_bookings where id = $1 and status = 'held'`, [
      bookingId,
    ])
  }

  /**
   * Deletes each held booking whose hold ended at or before `before`. Such a booking counts in
   * no method, so the purge changes no result. Gives the number of deleted bookings.
   */
  async purgeEndedHolds(before: Instant): Promise<number> {
    const { rows } = await this.#db.query(
      `delete from inlay_booking_bookings where status = 'held' and held_until_ms <= $1
       returning id`,
      [before],
    )
    return rows.length
  }
}

/**
 * A `RateLimiter` on PostgreSQL that all the processes of the host share. It counts in fixed
 * windows, as `createMemoryRateLimiter` does: the first request of a key starts a window of
 * `rule.windowMs`. One statement counts and decides, so parallel requests cannot pass the limit.
 */
export class PostgresRateLimiter implements RateLimiter {
  readonly #db: Queryable

  constructor(db: Queryable) {
    this.#db = db
  }

  async take(key: string, rule: RateRule, now: Instant): Promise<RateDecision> {
    const { rows } = await this.#db.query<{ count: unknown; window_end_ms: unknown }>(
      `insert into inlay_booking_rate as rate (key, window_end_ms, count)
       values ($1, $2::bigint + $3::bigint, 1)
       on conflict (key) do update set
         count = case when rate.window_end_ms <= $2::bigint then 1
                      else least(rate.count + 1, $4::integer + 1) end,
         window_end_ms = case when rate.window_end_ms <= $2::bigint then excluded.window_end_ms
                              else rate.window_end_ms end
       returning count, window_end_ms`,
      [key, now, rule.windowMs, rule.limit],
    )
    const row = rows[0]
    if (row === undefined) throw new Error('PostgresRateLimiter: the count gave no row')
    if (Number(row.count) <= rule.limit) return { allowed: true, retryAfterMs: 0 }
    return { allowed: false, retryAfterMs: ms(row.window_end_ms) - now }
  }

  /** Deletes each window that ended at or before `now`. Gives the number of deleted windows. */
  async purge(now: Instant): Promise<number> {
    const { rows } = await this.#db.query(
      'delete from inlay_booking_rate where window_end_ms <= $1 returning key',
      [now],
    )
    return rows.length
  }
}
