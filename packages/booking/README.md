# @inlay-ts/booking

Booking pages for a host app. A visitor sees the open slots of a page and books one slot. The
booking goes into the calendar of the owner, with a meeting link when the host has a meeting
provider.

This package is a module: a host app adds it. It is plain TypeScript with no runtime dependency.
It has no calendar, no meeting and no database of its own. The host app gives an object for each
of these parts. Each such object is a port.

This is the first version. It is private: it is not on npm.

## What exists

- The types: `BookingPage`, `BusyBlock`, `Slot`, `Booking` and `Visitor`.
- `openSlots`: the open slots of a page.
- The ports: `CalendarPort`, `MeetingPort`, `BookingStore`, `Clock` and `RateLimiter`.
- `createMemoryRateLimiter`: a rate limiter in the memory of one process.
- `createBookingService`: the server part.
- `createBookingHandler`: three public HTTP routes on the Fetch API.
- `createBookingClient`: a typed client of the three routes, for the browser.
- `visitorProblems`: the check of the fields of a visitor, the same in the browser and on the
  server.
- `@inlay-ts/booking/testing`: the ports in memory, for tests.
- `@inlay-ts/booking/postgres`: `PostgresBookingStore` and `PostgresRateLimiter`, a store and a
  shared rate limiter on PostgreSQL. See [PostgreSQL](#postgresql).

- `<Inlay::BookingPage>` of `@inlay-ts/ember`: the public page, with its livery. See
  [The public page](#the-public-page).

## What does not exist yet

- The owner pages: connect calendars, make and change booking pages. They need the calendar
  connectors of Biscuit, so they are not in this version.
- The Biscuit calendar adapter: a `CalendarPort` on the Biscuit connectors.
- The Inlay meeting provider: a `MeetingPort` on `@inlay-ts/meeting`.
- Livery: the theme file and the email texts. The public page has its text catalog and its CSS
  custom properties.
- The operations of the owner: make a page, change a page, cancel a booking.
- A booking page as an Inlay document kind. A page is a plain object in the store of the host.

Before the handler goes on the public internet, the host must have a store with an atomic claim
and a rate limiter that all its processes share. `@inlay-ts/booking/postgres` has both. The
memory store and the memory limiter are not sufficient for this. Also obey the
[security rules for the host](#security-rules-for-the-host): the client key must come from the
proxy of the host.

## The open slots

```ts
import { openSlots } from '@inlay-ts/booking'

const page = {
  id: 'intro',
  tenantId: 'acme',
  owner: 'user-7',
  title: 'Intro call',
  timeZone: 'Europe/Berlin',
  slotMinutes: 30,
  stepMinutes: 30,
  weeklyHours: { monday: [{ start: '09:00', end: '17:00' }] },
  bufferBeforeMinutes: 0,
  bufferAfterMinutes: 15,
  minimumNoticeMinutes: 120,
  maxDaysAhead: 30,
}
const slots = openSlots(page, busy, { start, end }, Date.now())
```

- Each time is a number of milliseconds since 1970, as `Date.now()` gives.
- `openSlots` is a pure function. It reads no clock and no calendar.
- The weekly hours are on the local clock of the time zone of the page. The zone maths uses
  `Intl.DateTimeFormat`, so the function runs in Node and in a browser.
- On a day when the clocks change, 09:00 to 17:00 stays 09:00 to 17:00 local. A local time that
  the clocks skip has no slot. A local time that the clocks repeat has one slot, at its first
  occurrence.
- A slot with its buffers overlaps no busy block. A busy block that only touches a slot or a
  buffer does not remove the slot.
- A slot starts in the range, after the minimum notice, and before the limit ahead. One day of
  the limit ahead is 24 hours.
- The fifth parameter is the start of each booking of the page. A local day that has `maxPerDay`
  bookings has no slot.
- A `BusyBlock` has a start and an end, and no other field. So a booking page cannot show the
  title or the attendees of an event.

## The public page

`<Inlay::BookingPage>` is in `@inlay-ts/ember`. It uses the client of this package:

```gts
import { BookingPage } from '@inlay-ts/ember'
import { createBookingClient } from '@inlay-ts/booking'

const client = createBookingClient({ baseUrl: '/booking' })

<template><BookingPage @client={{client}} @pageId='intro' /></template>
```

| Argument           | What it is                                                               |
| ------------------ | ------------------------------------------------------------------------ |
| `@client`          | The client. `@inlay-ts/ember` types it structurally.                     |
| `@pageId`          | The id of the booking page.                                              |
| `@texts`           | Optional. The texts of the host, as a part of `BookingTexts`.            |
| `@visitorTimeZone` | Optional. The zone of the visitor. The zone of the browser without it.   |
| `@locale`          | Optional. The locale of the dates. The locale of the browser without it. |
| `@now`             | Optional. The clock. `Date.now` without it.                              |

- The page shows the title, the zone of the times, a day picker over the days with open times,
  the open times of the day, and a form: the name, the email and an optional note.
- The times are in the zone of the visitor. A switch shows them in the zone of the page.
- Before it sends the form, the page checks the fields with `client.checkVisitor`: the rules of
  the server.
- The `data-state` attribute of the page is `loading`, `unavailable`, `empty`, `choosing`,
  `submitting`, `taken`, `limited`, `failed` or `booked`.
- `SLOT_TAKEN`: the page gets the open times again, and offers the next three times.
- When the booking is complete, the focus goes to the confirmation. The confirmation shows the
  meeting link only when it is an `http` or `https` link.
- Text from the visitor shows as text, never as markup.
- `BookingPageHarness` of `@inlay-ts/test-support` drives the page in a test.

### The livery (DEC-9)

- `@texts` replaces each text that it has. `DEFAULT_BOOKING_TEXTS` of `@inlay-ts/ember` has
  all the texts. `{zone}`, `{title}`, `{when}` and `{name}` in a text are values that the page
  puts in. `brand` is the line at the end of the page. An empty `brand` removes it.
- These CSS custom properties change the look. Each one has a Joinery token as its default.

| Property                            | Default                     |
| ----------------------------------- | --------------------------- |
| `--inlay-booking-accent`            | `var(--primary)`            |
| `--inlay-booking-accent-foreground` | `var(--primary-foreground)` |
| `--inlay-booking-radius`            | `var(--radius)`             |
| `--inlay-booking-font`              | `inherit`                   |
| `--inlay-booking-background`        | `var(--background)`         |
| `--inlay-booking-foreground`        | `var(--foreground)`         |

## The server part

```ts
import {
  createBookingHandler,
  createBookingService,
  createMemoryRateLimiter,
} from '@inlay-ts/booking'

const service = createBookingService({
  calendar, // a CalendarPort
  meetings, // a MeetingPort, optional
  store, // a BookingStore
  now: Date.now,
  limits: {
    limiter: createMemoryRateLimiter(),
    bookPerClient: { limit: 10, windowMs: 3_600_000 },
    bookPerPage: { limit: 60, windowMs: 3_600_000 },
    listPerClient: { limit: 120, windowMs: 60_000 },
  },
})

const handle = createBookingHandler(service, {
  basePath: '/booking',
  clientKey: request => addressOf(request),
  onError: error => log(error),
})
```

`handle` is a function from a `Request` to a `Response`. Mount it next to the other handlers of
the host app.

### The ports

- `CalendarPort`: `freeBusy(owner, range)` gives the busy blocks of the owner, and
  `createEvent(owner, event)` writes the event and invites the visitor. In a host app with
  Biscuit, the adapter calls the calendar connectors with the connection of the owner.
- `MeetingPort`: `createMeeting(event)` gives `{ url, provider }`. It is optional. Without it, a
  booking has no link.
- `BookingStore`: the pages and the bookings. `claimSlot` must be atomic: of two claims for the
  same time, exactly one succeeds. In a SQL database, use one transaction with a lock or a
  constraint. Do not read, then write, in two steps.
- `Clock`: a function that gives the time now.
- `RateLimiter`: `take(key, rule, now)` counts one request. `createMemoryRateLimiter` counts in
  the memory of one process. Use a shared limiter, such as `PostgresRateLimiter`, when the host
  runs more than one process.

Each page, each booking and each event has a `tenantId`.

### What `book` does

1. It counts the request for the client key. A request that is not valid counts too.
2. It checks the input: the page id, the start, the name, the email, the note and the keys.
3. It counts the request for the page.
4. It reads the calendar and the bookings, and checks that the start is an open slot now. A
   visitor cannot book a time that `openSlots` does not give.
5. It claims the slot in the store, in one atomic step. The second of two visitors gets the
   error `SLOT_TAKEN`.
6. It reads the calendar again.
7. It makes the meeting, when there is a provider, and then the calendar event.
8. It confirms the booking in the store.

When step 6 or step 7 fails, the service releases the claim, and the slot is open again. A claim
that no one releases ends after 2 minutes (`limits.claimMs`).

A repeated request with the same idempotency key, the same slot and the same email gets the
first result again. It makes one booking.

The result has the id of the booking, the page id, the start, the end, the time zone and the
meeting link. It has nothing about other events of the owner.

### The routes

The handler has exactly three routes.

| Route                                             | Result                                                                 |
| ------------------------------------------------- | ---------------------------------------------------------------------- |
| `GET {basePath}/pages/{pageId}`                   | 200 and `{ page: { id, title, timeZone, slotMinutes, maxDaysAhead } }` |
| `GET {basePath}/pages/{pageId}/slots?from=…&to=…` | 200 and `{ slots: [{ start, end }] }`                                  |
| `POST {basePath}/pages/{pageId}/bookings`         | 201 and `{ booking }`                                                  |

- The page summary has no owner, no tenant, no hours and nothing about other events (FR-A5).
  It counts in the `listPerClient` limit.

- A time on the wire is an ISO 8601 text with a zone: `2027-01-15T15:00:00Z`.
- The body of the `POST` is JSON: `{ "start": "…", "visitor": { "name", "email", "note" } }`.
  The note is optional. The `Idempotency-Key` header is optional.
- The body must have the type `application/json`, and no more than 8192 bytes
  (`maxBodyBytes`).
- Each other path gets 404. Each other method gets 405. They reach no operation.
- The handler sets no CORS header. It sets `Cache-Control: no-store` on each response.

### The client

```ts
import { BookingClientError, createBookingClient } from '@inlay-ts/booking'

const client = createBookingClient({ baseUrl: '/booking' })
const page = await client.page('intro')
const slots = await client.slots('intro', { start, end })
const problems = client.checkVisitor(visitor) // [] or ['name', 'email', 'note']
try {
  const booking = await client.book('intro', slots[0].start, visitor, { idempotencyKey })
} catch (error) {
  if (error instanceof BookingClientError && error.code === 'SLOT_TAKEN') showOtherSlots()
}
```

- Each time is an instant, as in the rest of the module. The client writes ISO times on the wire.
- The client reads each response strictly. A body of a different shape gives `BAD_RESPONSE`. A
  request with no response gives `NETWORK`. A `RATE_LIMITED` error has `retryAfterMs`.
- The message of a `BookingClientError` is fixed text with no text from the server.
- `booking.meetingUrl` is only an `http` or `https` link. `safeMeetingUrl` does this check.
- `fetch` is an option, so a test can give the handler directly.

### The errors

Each error of a request is a `BookingError` with a `code` and an HTTP `status`. The handler
gives it as `{ "error": { "code", "message", "field" } }`.

| Code                   | Status | Cause                                                    |
| ---------------------- | ------ | -------------------------------------------------------- |
| `INVALID_INPUT`        | 400    | A field is not valid. `field` has its name.              |
| `PAGE_NOT_FOUND`       | 404    | The page does not exist.                                 |
| `SLOT_UNAVAILABLE`     | 409    | The time is not a slot of the page.                      |
| `SLOT_TAKEN`           | 409    | The slot is not free now.                                |
| `IDEMPOTENCY_CONFLICT` | 409    | A different booking used the idempotency key.            |
| `BOOKING_IN_PROGRESS`  | 409    | A booking with the same idempotency key is not complete. |
| `RATE_LIMITED`         | 429    | Too many requests. `retryAfterMs` has the time to wait.  |
| `INVALID_PAGE`         | 500    | A setting of the page is not valid.                      |
| `CALENDAR_FAILED`      | 502    | The calendar port failed.                                |
| `MEETING_FAILED`       | 502    | The meeting port failed.                                 |

The handler adds `NOT_FOUND`, `METHOD_NOT_ALLOWED`, `PAYLOAD_TOO_LARGE`,
`UNSUPPORTED_MEDIA_TYPE` and `INTERNAL`.

A message is fixed text. It has no secret, no email address and no text from a visitor. The
error of a port is the `cause` of the `BookingError`. Write the cause to the server log with
`onError`. Do not send it to a client.

## PostgreSQL

`@inlay-ts/booking/postgres` has a `BookingStore` and a `RateLimiter` on PostgreSQL. The entry
has no runtime dependency. It types the database structurally: an object with
`query(text, params)` that gives `{ rows }`. A `pg` `Pool`, PGlite and `PgQueryable` of
`@dovetail-ts/server/postgres` have this shape. Each call is one statement, so a pool is
correct: the store never needs two statements in one transaction.

```ts
import pg from 'pg'
import {
  PostgresBookingStore,
  PostgresRateLimiter,
  migrateBookingStore,
} from '@inlay-ts/booking/postgres'

const db = new pg.Pool({ connectionString: process.env.DATABASE_URL })
await migrateBookingStore(db) // once, when the host starts or deploys

const store = new PostgresBookingStore(db)
await store.putPage(page) // the host adds and changes its pages

const service = createBookingService({
  calendar,
  store,
  now: Date.now,
  limits: {
    limiter: new PostgresRateLimiter(db),
    bookPerClient: { limit: 10, windowMs: 3_600_000 },
    bookPerPage: { limit: 60, windowMs: 3_600_000 },
    listPerClient: { limit: 120, windowMs: 60_000 },
  },
})
```

### The migration

- `migrateBookingStore(db)` runs all the statements in one transaction, with an advisory lock.
  Two processes can start at the same time. Each statement can run again.
- `bookingSchema` has the same statements, in order, for a host with its own migration tool.
- It makes the tables `inlay_booking_pages`, `inlay_booking_bookings` and `inlay_booking_rate`,
  their indexes, and the function `inlay_booking_claim`. It needs no extension.
- A time is a `bigint` of milliseconds since 1970, as in the rest of the module.

### The claim

`claimSlot` is one call of `inlay_booking_claim`. The function does these steps:

1. It takes a transaction advisory lock for the tenant and the owner
   (`pg_advisory_xact_lock`). A claim for the same owner waits for the lock. The lock ends with
   the transaction of the call.
2. It looks for a live booking of the page with the same idempotency key: `duplicate`.
3. It looks for a live booking of the owner whose slot overlaps the guard of the claim, or whose
   guard overlaps the slot of the claim: `taken`.
4. It counts the live bookings of the page on the local day. At `maxPerDay`: `taken`.
5. It writes the booking as `held`.

In `read committed`, each statement of a PL/pgSQL function gets a new snapshot. So a claim that
waited for the lock sees the booking of the claim before it. The function refuses to run in
`repeatable read`, because there it does not see that booking. `read committed` is the default
of PostgreSQL. In `serializable`, the claim is correct, but a claim can fail with a
serialization error.

Why a lock and not an exclusion constraint:

- An exclusion constraint compares one range with the same range of another row. The rule of
  the port is not symmetric in this way: the slot of one booking must not overlap the guard of
  the other. Two guards can overlap. A constraint on the two guards refuses bookings that the
  memory store accepts.
- A constraint cannot count, so the daily limit needs a lock all the same.
- A constraint cannot see the time. A hold that ended stays in the table until a purge, so the
  constraint refuses its slot.
- The lock needs no extension. `btree_gist` is not on each host, and PGlite loads it only on
  request.

A hold that ended counts in no check, so it does not block a claim. The unique constraint on
`(page_id, idempotency_key)` is a second guard. When a claim uses the key of a booking that is
not live, the function removes the key from that booking first.

`purgeEndedHolds(before)` deletes the holds that ended. It changes no result: run it from a
scheduled job of the host when you want a smaller table.

### The rate limiter

`PostgresRateLimiter` counts in fixed windows, as `createMemoryRateLimiter` does. The first
request of a key starts a window of `rule.windowMs`. One `insert … on conflict do update`
statement counts and decides, so parallel requests of all the processes cannot pass the limit.

Its accuracy:

- In one window, the limiter allows exactly `limit` requests.
- At the end of a window, a new window starts. So, in a time of `windowMs` across the change of
  window, a client can make up to `2 × limit` requests. This is the property of a fixed window.
- The time comes from the clock of the process (`now`), not from the database. When the clocks
  of two processes are different, a window ends early or late by that difference.
- Each call writes one row. For a key that has no window, the database adds a row.

`purge(now)` deletes the windows that ended. Run it from a scheduled job of the host, for
example each hour, so the table does not keep the old keys.

### The tests

The store in memory and the store on PostgreSQL run the same tests (`tests/store-suite.ts`,
`tests/limiter-suite.ts`). `pnpm test` runs them on PGlite. PGlite has one connection, so it
does not show that the claim is atomic. The tests on a PostgreSQL server do: 20 parallel claims
on overlapping slots give exactly one booking (FR-A4), and 20 parallel claims on one day keep
the daily limit. Run them on an empty scratch database:

```bash
INLAY_BOOKING_DATABASE_URL=postgres://… pnpm --filter @inlay-ts/booking test:pg
```

## Security rules for the host

- **Text from a visitor is data.** The name, the email and the note come from a stranger. The
  module checks their length and refuses control characters. It does not remove markup. Render
  each one as text. Do not put one into HTML, into Markdown or into an email header as markup.
- **The client key comes from the host.** Use the address that the proxy of the host gives. Do
  not read a header that a client can set.
- **Do not add routes to the public handler.** The operations of the owner need a signed-in
  person. Mount them in a different place.
- **Do not send a secret to the browser.** The ports have the credentials of the owner, and
  they stay on the server.
- **A meeting stays when the calendar write fails.** `MeetingPort` has no operation to remove a
  meeting in this version. No booking has the link of such a meeting.

MIT licence.
