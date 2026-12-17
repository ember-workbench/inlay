# Booking

`@inlay-ts/booking` gives booking pages to a host app. A visitor sees the open times of a page
and books one time. The booking goes into the calendar of the owner. When the host has a meeting
provider, the booking also gets a meeting link.

**This is a preview.** The package is private: it is not on npm, and it is in no release. Its
API can change.

## A module, not an app

Booking is a module of Inlay (decision DEC-12). A host app adds it, as the host adds each Inlay
kind. The module has no calendar, no meeting service and no database of its own. The host gives
an object for each of these parts. Each such object is a port. See [The server part](server.md).

`@inlay-ts/booking` is plain TypeScript with no runtime dependency. It runs in Node and in a
browser.

## The parts

| Part                         | What it is                                                   |
| ---------------------------- | ------------------------------------------------------------ |
| `openSlots`                  | A pure function that gives the open times of a booking page. |
| `createBookingService`       | The server part. It books one time, with an atomic claim.    |
| `createBookingHandler`       | Three public HTTP routes on the Fetch API.                   |
| `createBookingClient`        | A typed client of the three routes, for the browser.         |
| `@inlay-ts/booking/postgres` | A store and a shared rate limiter on PostgreSQL.             |
| `@inlay-ts/booking/testing`  | The ports in memory, for tests and stories.                  |
| `<Inlay::BookingPage>`       | The public page, in `@inlay-ts/ember`, with its livery.      |
| `BookingPageHarness`         | The harness of the public page, in `@inlay-ts/test-support`. |

The README of `packages/booking` has a code sample for each part of `@inlay-ts/booking`. The
guide app does not depend on that package, so this guide shows only the samples that its tests
run: the samples of the [public page](public-page.md).

## What does not exist yet

- The owner pages. An owner cannot connect a calendar or make a booking page in a UI yet.
- The operations of the owner: make a page, change a page, cancel a booking.
- The Inlay meeting provider: a `MeetingPort` on the meeting module. The meeting module is not
  in this version.
- The livery of the emails and the theme file. The public page has its texts and its CSS
  custom properties.
- A booking page as an Inlay document kind. A page is a plain object in the store of the host.

The module is not tested against a live calendar service.
