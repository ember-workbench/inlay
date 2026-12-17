# Slots

A booking page tells when a visitor can book the owner. `openSlots` reads a page and the busy
times of the owner, and gives the open slots.

## A booking page

A `BookingPage` is a plain object. The host keeps it in its store.

| Field                  | What it is                                                             |
| ---------------------- | ---------------------------------------------------------------------- |
| `id`                   | The id of the page. The public routes use it.                          |
| `tenantId`             | The tenant of the page (DEC-9). Each booking of the page gets it.      |
| `owner`                | The person whose calendar gets the bookings, as the host names them.   |
| `title`                | The title that the visitor sees.                                       |
| `timeZone`             | The IANA time zone of the weekly hours, for example `Europe/Berlin`.   |
| `slotMinutes`          | The length of a slot.                                                  |
| `stepMinutes`          | The time from the start of one slot to the start of the next slot.     |
| `weeklyHours`          | The hours of each weekday, as `HH:MM` on the local clock of the page.  |
| `bufferBeforeMinutes`  | The free time that a slot needs before its start.                      |
| `bufferAfterMinutes`   | The free time that a slot needs after its end.                         |
| `minimumNoticeMinutes` | A slot starts no sooner than this time from now.                       |
| `maxDaysAhead`         | A slot starts no later than this number of days from now.              |
| `maxPerDay`            | Optional. The largest number of bookings of the page on one local day. |

A weekday with no hours has no slot. `24:00` is the end of the day.

## The rules of an open slot

`openSlots(page, busy, range, now, booked)` is a pure function. It reads no clock and no
calendar. Each time is a number of milliseconds since 1970, as `Date.now()` gives.

- A slot starts in `range`, after the minimum notice, and before the limit ahead. One day of the
  limit ahead is 24 hours.
- A slot with its buffers overlaps no busy block.
- A busy block that only touches a slot or a buffer does not remove the slot.
- `booked` has the start of each booking of the page. A local day with `maxPerDay` bookings has
  no slot.

An example: a page in Berlin has Monday hours from 09:00 to 12:00. The slots are 30 minutes,
with a buffer of 15 minutes after each slot. The owner is busy from 10:00 to 10:30. The open
slots start at 09:00, 10:30, 11:00 and 11:30. The slot at 09:30 is not open, because its buffer
overlaps the busy time.

## Busy time only

A `BusyBlock` has a start and an end, and no other field. So a booking page cannot show the
title, the place or the attendees of an event of the owner. Only busy and free time leaves the
calendar (FR-A5).

## Time zones

- The weekly hours are on the local clock of the time zone of the page.
- The zone maths uses `Intl.DateTimeFormat`, so it runs in Node and in a browser.
- On a day when the clocks change, 09:00 to 17:00 stays 09:00 to 17:00 local.
- A local time that the clocks skip has no slot.
- A local time that the clocks repeat has one slot, at its first occurrence.
- On the wire, a time is an ISO 8601 text with a zone, for example `2027-01-15T15:00:00Z`.

The [public page](public-page.md) shows the times in the zone of the visitor. A switch shows
them in the zone of the page.
