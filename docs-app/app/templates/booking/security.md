# Security

The public page is open to each person on the internet. These are the rules of the module, and
the rules for the host app.

## What the module does

- **Busy and free time only.** A `BusyBlock` has a start and an end, and no other field. The
  routes give no title, no place and no attendee of an event of the owner (FR-A5).
- **Three routes.** Each other path gets 404, and each other method gets 405. They reach no
  operation.
- **One booking for a valid slot.** The service books only a time that `openSlots` gives now.
  The claim is atomic, so two visitors cannot book one time.
- **Rate limits.** Each `book` request counts for the client key and for the page, valid or not.
- **Fixed error messages.** A message has no secret, no email address and no text from a
  visitor.
- **Safe meeting links.** The client and the page accept only an `http` or `https` meeting link.

## Text from a visitor is plain text

The name, the email and the note come from a stranger. The module checks their length and
refuses control characters. It does not remove markup.

- Render each field as text. The public page does this.
- Do not put a field into HTML, into Markdown or into an email header as markup.
- A `CalendarPort` must write the fields as plain text. If the calendar service reads HTML,
  escape the text first.

## Rules for the host app

- **The client key comes from the host.** Use the address that the proxy of the host gives. Do
  not read a header that a client can set.
- **Use a shared store and a shared limiter.** The memory store and the memory limiter are for
  one process only. See [PostgreSQL](postgres.md).
- **Do not add routes to the public handler.** The operations of the owner need a signed-in
  person. Mount them in a different place.
- **Do not send a secret to the browser.** The ports have the credentials of the owner. Keep
  them on the server.
- **Keep the cause of an error in the server log.** Do not send it to a client.
- **A meeting can stay when the calendar write fails.** `MeetingPort` has no operation to remove
  a meeting in this version. No booking has the link of such a meeting.
