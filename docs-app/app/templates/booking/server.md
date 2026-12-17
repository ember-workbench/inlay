# The server part

The server part books one slot for a visitor. The host app mounts it next to its other
handlers. It has three parts: the ports, the service and the handler. The browser uses the
typed client.

## The ports

The module has no calendar, no meeting service and no database. The host gives one object for
each of these parts.

| Port           | What it does                                                                                                          |
| -------------- | --------------------------------------------------------------------------------------------------------------------- |
| `CalendarPort` | `freeBusy(owner, range)` gives the busy blocks. `createEvent(owner, event)` writes the event and invites the visitor. |
| `MeetingPort`  | `createMeeting(event)` gives `{ url, provider }`. It is optional. Without it, a booking has no link.                  |
| `BookingStore` | It keeps the pages and the bookings. `claimSlot` must be atomic.                                                      |
| `Clock`        | A function that gives the time now, for example `Date.now`.                                                           |
| `RateLimiter`  | `take(key, rule, now)` counts one request and says if the rule allows it.                                             |

Each page, each booking and each event has a `tenantId`.

### The calendar port from Biscuit

Biscuit has `bookingCalendar` in `@biscuit-ts/calendar`. It gives a `CalendarPort` on the
calendar connectors of Biscuit. `freeBusy` gives only start and end times. `createEvent` runs
the create action on the connection of the owner. `@biscuit-ts/calendar` is not on npm yet.
Inlay does not depend on Biscuit: the object has the same shape as the port.

### The store

`claimSlot` of a `BookingStore` must be atomic. Of two claims for the same time, exactly one
succeeds. In a SQL database, use one statement or one transaction with a lock or a constraint.
Do not read, then write, in two steps. [PostgreSQL](postgres.md) has a store that does this.

`MemoryBookingStore` of `@inlay-ts/booking/testing` keeps the bookings in the memory of one
process. Use it for tests and stories only.

### The rate limits

`createBookingService` takes `limits`:

| Limit           | What it counts                                                  |
| --------------- | --------------------------------------------------------------- |
| `bookPerClient` | The `book` requests of one client key, valid or not.            |
| `bookPerPage`   | The `book` requests for one page, from all clients.             |
| `listPerClient` | Optional. The requests for the page summary and the open slots. |
| `maxRangeDays`  | Optional. The longest range of one request for slots. 62 days.  |
| `claimMs`       | Optional. The time that a claim keeps a slot. 2 minutes.        |

`createMemoryRateLimiter` counts in the memory of one process. When the host runs more than one
process, use a shared limiter, such as `PostgresRateLimiter`.

## What a booking does

1. The service counts the request for the client key. A request that is not valid counts too.
2. It checks the input: the page id, the start, the name, the email, the note and the key.
3. It counts the request for the page.
4. It reads the calendar and the bookings. It checks that the start is an open slot now.
5. It claims the slot in the store, in one atomic step. The second of two visitors gets
   `SLOT_TAKEN`.
6. It reads the calendar again.
7. It makes the meeting, when there is a provider, and then the calendar event.
8. It confirms the booking in the store.

When step 6 or step 7 fails, the service releases the claim, and the slot is open again. A
claim that no one releases ends after `claimMs`.

A repeated request with the same idempotency key, slot and email gets the first result again.
It makes one booking.

## The Fetch handler

`createBookingHandler(service, options)` gives a function from a `Request` to a `Response`.
Mount it on a path of the host app, for example `/booking`. It has exactly three routes:

| Route                                             | Result                                 |
| ------------------------------------------------- | -------------------------------------- |
| `GET {basePath}/pages/{pageId}`                   | 200 and the page summary.              |
| `GET {basePath}/pages/{pageId}/slots?from=…&to=…` | 200 and `{ slots: [{ start, end }] }`. |
| `POST {basePath}/pages/{pageId}/bookings`         | 201 and `{ booking }`.                 |

- The page summary has the id, the title, the time zone, the slot length and the days ahead. It
  has no owner, no tenant, no hours and no events.
- The body of the `POST` is JSON, with no more than 8192 bytes. The `Idempotency-Key` header is
  optional.
- Each other path gets 404. Each other method gets 405. They reach no operation.
- The handler sets no CORS header. It sets `Cache-Control: no-store` on each response.

The options are `basePath`, `clientKey`, `maxBodyBytes` and `onError`. `clientKey` gives the
key of the rate limit, for example the address of the client. `onError` gets each error with a
status of 500 or more, for the server log.

## The typed client

`createBookingClient({ baseUrl: '/booking' })` gives a client of the three routes. It has
`page`, `slots`, `book` and `checkVisitor`.

- The client writes ISO times on the wire, and gives instants back.
- It reads each response strictly. A body of a different shape gives `BAD_RESPONSE`.
- A request with no response gives `NETWORK`. A `RATE_LIMITED` error has `retryAfterMs`.
- `checkVisitor` applies the rules of the server in the browser.
- `fetch` is an option, so a test can give the handler directly.

## The errors

Each error is a `BookingError` with a `code` and an HTTP status. The client gives a
`BookingClientError` with the same `code`.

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

A message is fixed text. It has no secret, no email address and no text from a visitor. The
error of a port is the `cause` of the `BookingError`. Write the cause to the server log with
`onError`. Do not send it to a client.
