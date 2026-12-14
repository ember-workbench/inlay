# The public page

`<Inlay::BookingPage>` of `@inlay-ts/ember` is the page that a visitor opens. It shows the title,
the zone of the times, a day picker, the open times of the day, and a form. The form has the
name, the email and an optional note.

## The client

The page gets its data from a client. In an app, the client is `createBookingClient` of
`@inlay-ts/booking`. `@inlay-ts/ember` does not depend on that package: it types the client
structurally, as `BookingPageClient`. So a test or a story can give a client in memory:

```ts
const HOUR = 3_600_000
const open = Date.parse('2027-01-15T15:00:00Z')
const client: BookingPageClient = {
  page: async () => ({
    id: 'intro',
    title: 'Intro call',
    timeZone: 'America/New_York',
    slotMinutes: 60,
    maxDaysAhead: 30,
  }),
  slots: async () => [{ start: open, end: open + HOUR }],
  book: async (_pageId, start) => ({
    id: 'b1',
    start,
    end: start + HOUR,
    timeZone: 'America/New_York',
    meetingUrl: 'https://meet.example/b1',
  }),
  checkVisitor: visitor => (visitor.name.trim() === '' ? ['name'] : []),
}
```

## Show the page

```ts
await render(
  <template>
    <BookingPage
      @client={{client}}
      @pageId='intro'
      @visitorTimeZone='Europe/Berlin'
      @locale='en-US'
      @now={{now}}
    />
  </template>,
)
```

| Argument           | What it is                                                               |
| ------------------ | ------------------------------------------------------------------------ |
| `@client`          | The client.                                                              |
| `@pageId`          | The id of the booking page.                                              |
| `@texts`           | Optional. The texts of the host, as a part of `BookingTexts`.            |
| `@visitorTimeZone` | Optional. The zone of the visitor. The zone of the browser without it.   |
| `@locale`          | Optional. The locale of the dates. The locale of the browser without it. |
| `@now`             | Optional. The clock. `Date.now` without it.                              |

- Before the page sends the form, it checks the fields with `client.checkVisitor`.
- On `SLOT_TAKEN`, the page gets the open times again and offers the next three times.
- When the booking is complete, the focus goes to the confirmation.
- The confirmation shows the meeting link only when it is an `http` or `https` link.
- The `data-state` attribute is `loading`, `unavailable`, `empty`, `choosing`, `submitting`,
  `taken`, `limited`, `failed` or `booked`.

## Time zones

The page shows the times in the zone of the visitor. When that zone is not the zone of the page,
a switch shows the times on the clock of the page:

```ts
await page.times.should.deep.equal(['4:00 PM'])
await page.switchZone()
await page.zone.should.equal('Times are in America/New York.')
await page.times.should.deep.equal(['10:00 AM'])
```

## Test it

`BookingPageHarness` of `@inlay-ts/test-support` reads and drives the page:

```ts
const page = new BookingPageHarness(ember())
await page.zone.should.equal('Times are in Europe/Berlin.')
await page.chooseTime('4:00 PM')
await page.fill('name', 'Ada Lovelace')
await page.fill('email', 'ada@example.com')
await page.submit()
await page.state.should.equal('booked')
await page.confirmation.should.contain('Thank you, Ada Lovelace.')
await page.meetingLink.should.equal('https://meet.example/b1')
```

## The livery

A host gives the page its own texts and look (DEC-9). `@texts` replaces each text that it has.
`DEFAULT_BOOKING_TEXTS` has all the texts. `brand` is the line at the end of the page, and an
empty `brand` removes it:

```ts
const texts: Partial<BookingTexts> = {
  submit: 'Book a call',
  brand: 'Acme bookings',
}
```

`{zone}`, `{title}`, `{when}` and `{name}` in a text are values that the page puts in, always as
text.

These CSS custom properties change the look. Each one has a Joinery token as its default:

| Property                            | Default                     |
| ----------------------------------- | --------------------------- |
| `--inlay-booking-accent`            | `var(--primary)`            |
| `--inlay-booking-accent-foreground` | `var(--primary-foreground)` |
| `--inlay-booking-radius`            | `var(--radius)`             |
| `--inlay-booking-font`              | `inherit`                   |
| `--inlay-booking-background`        | `var(--background)`         |
| `--inlay-booking-foreground`        | `var(--foreground)`         |

Set them on an element around the page:

```ts
await render(
  <template>
    <div
      style='--inlay-booking-accent: rgb(10, 80, 40); --inlay-booking-radius: 2px; --inlay-booking-font: Georgia, serif'
    >
      <BookingPage @client={{client}} @pageId='intro' @texts={{texts}} @now={{now}} />
    </div>
  </template>,
)
```

The test of this sample checks that the page shows no Inlay brand, and that the browser
computes the accent, the radius and the font of the host.
