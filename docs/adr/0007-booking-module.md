# 0007: The booking module

Status: accepted (2026-12-14). Proposed on 2026-12-14. The package is still private on this branch. The owner decides when it goes to npm. Work item WI-B6 of the meetings plan
(`docs/prd/2026-12-11-calendar-and-meetings-plan.md` in the Biscuit repo, Track B). The code came
first, on the branch `claude/booking-module`. This ADR records the decisions in that code, for
the maintainer to accept or change.

## Context

The plan adds booking pages to Inlay. A visitor sees the open times of a page and books one. The
booking goes into the calendar of the owner, and can get a meeting link. Booking is a module, not
an app (DEC-12). The host gives the texts and the look (DEC-9). Two visitors must never book one
time (FR-A4). The public routes tell nothing about the other events of the owner (FR-A5).

## Decisions

- **A new package.** `@inlay-ts/booking` is a plain TypeScript package with no runtime
  dependency. It is private until the maintainer accepts this ADR. The root `tsconfig.json` gets
  one reference, which is a change of a shared file.
- **Ports.** The calendar, the meeting provider, the store, the clock and the rate limiter are
  ports that the host gives. `@inlay-ts/booking/testing` has each port in memory.
- **One atomic claim.** The service claims a time in one step of the store before it writes the
  calendar event, and releases the claim when a later step fails.
  `@inlay-ts/booking/postgres` does the claim in one PL/pgSQL function with a transaction
  advisory lock. The memory store and the PostgreSQL store run one behaviour suite.
- **Dev dependencies.** `@electric-sql/pglite`, `pg` and `@types/pg` run the store tests. The
  lockfile had these versions already.
- **The public page is in `@inlay-ts/ember`.** `<Inlay::BookingPage>` types its client
  structurally, so the addon does not depend on `@inlay-ts/booking`. Its harness is
  `BookingPageHarness` in `@inlay-ts/test-support`.
- **Not a document kind.** A booking page is a plain object in the store of the host, not an
  Inlay document.

## Not in this slice

- The owner pages, and the operations of the owner: make a page, change a page, cancel a
  booking. They need the calendar connectors of Biscuit.
- The Biscuit calendar adapter, and the meeting provider on the meeting module.
- The theme file and the email texts (WI-B8).

## Consequences

- A host must give a store with an atomic claim and a rate limiter that all its processes
  share before the handler is public. The memory ports are not sufficient.
- The guide app does not depend on `@inlay-ts/booking`. Its live demo uses a client in the page.
