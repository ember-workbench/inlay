import { module, test } from 'qunit'
import { setupRenderingTest } from 'ember-qunit'
import { render } from '@ember/test-helpers'
import { tracked } from '@glimmer/tracking'
import { testId } from '@harnessed-ts/core'
import { ember } from '@harnessed-ts/ember'
import { BookingPage, DEFAULT_BOOKING_TEXTS } from '@inlay-ts/ember'
import type {
  BookingConfirmation,
  BookingPageClient,
  BookingPageSummary,
  BookingSlot,
  BookingTexts,
  BookingVisitor,
  BookingVisitorField,
} from '@inlay-ts/ember'
import { BookingPageHarness, InlayHarness } from '@inlay-ts/test-support'
import { a11yAuditChecked } from '../helpers/a11y-audit-checked.ts'

const HOUR = 3_600_000
const at = (iso: string) => Date.parse(iso)
const NOW = at('2027-01-14T12:00:00Z')
const slot = (iso: string): BookingSlot => ({ start: at(iso), end: at(iso) + HOUR })
// In New York, 9, 10 and 11 in the morning. In Berlin, 3, 4 and 5 in the afternoon.
const FRIDAY = [
  slot('2027-01-15T14:00:00Z'),
  slot('2027-01-15T15:00:00Z'),
  slot('2027-01-15T16:00:00Z'),
]
const SATURDAY = [slot('2027-01-16T14:00:00Z')]

const SUMMARY: BookingPageSummary = {
  id: 'intro',
  title: 'Intro call',
  timeZone: 'America/New_York',
  slotMinutes: 60,
  maxDaysAhead: 30,
}

/** An error of the booking module, as the client gives it. */
const failure = (code: string, field?: string) =>
  Object.assign(new Error(code), { code }, field === undefined ? {} : { field })

/** The visitor check of the server, for the fields that these tests use. */
function checkVisitor(visitor: BookingVisitor): BookingVisitorField[] {
  const problems: BookingVisitorField[] = []
  if (visitor.name.trim() === '' || visitor.name.length > 100) problems.push('name')
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(visitor.email.trim())) problems.push('email')
  if ((visitor.note ?? '').length > 1000) problems.push('note')
  return problems
}

const iso = (instant: number) => new Date(instant).toISOString()

/**
 * A client in memory. `answer` gives the result of each booking. `log` has one line for each
 * request of slots or of a booking, and the test shows it next to the page.
 */
class FakeClient implements BookingPageClient {
  summary: Promise<BookingPageSummary> = Promise.resolve(SUMMARY)
  open: BookingSlot[] = [...FRIDAY, ...SATURDAY]
  @tracked log: string[] = []
  /** The key of each booking request, in order. */
  @tracked keys: string[] = []
  /** `1 1 2`: the second booking has the key of the first one, and the third one has a new key. */
  get keyOrder() {
    const seen = [...new Set(this.keys)]
    return this.keys.map(key => seen.indexOf(key) + 1).join(' ')
  }
  answer: (start: number) => Promise<BookingConfirmation> = start =>
    Promise.resolve({
      id: 'b1',
      start,
      end: start + HOUR,
      timeZone: SUMMARY.timeZone,
      meetingUrl: 'https://meet.example/b1',
    })

  page = () => this.summary
  slots = async (_pageId: string, range: { start: number; end: number }) => {
    this.log = [...this.log, `slots ${iso(range.start)} ${iso(range.end)}`]
    return [...this.open]
  }
  book = (
    _pageId: string,
    start: number,
    visitor: BookingVisitor,
    options: { idempotencyKey?: string } = {},
  ) => {
    const key = options.idempotencyKey ?? ''
    this.keys = [...this.keys, key]
    this.log = [
      ...this.log,
      `book ${iso(start)} ${JSON.stringify(visitor)} key ${/^[\w-]{8,128}$/.test(key) ? 'ok' : 'missing'}`,
    ]
    return this.answer(start)
  }
  checkVisitor = checkVisitor
}

const now = () => NOW

/** The order of the keys of the bookings of the fake client. */
const keyOrder = () => InlayHarness.at(ember(), testId('client-keys')).text

/** The requests of the fake client. */
const requests = () => InlayHarness.at(ember(), testId('client-log'))

module('Ember | <Inlay::BookingPage>', function (hooks) {
  setupRenderingTest(hooks)

  async function show(client: FakeClient, texts?: Partial<BookingTexts>) {
    await render(
      <template>
        <BookingPage
          @client={{client}}
          @pageId="intro"
          @visitorTimeZone="Europe/Berlin"
          @locale="en-US"
          @now={{now}}
          @texts={{texts}}
        />
        <output data-test-client-keys>{{client.keyOrder}}</output>
        <ol data-test-client-log>
          {{#each client.log as |line|}}
            <li>{{line}}</li>
          {{/each}}
        </ol>
      </template>,
    )
    return new BookingPageHarness(ember())
  }

  async function fillForm(page: BookingPageHarness) {
    await page.fill('name', 'Ada Lovelace')
    await page.fill('email', 'ada@example.com')
  }

  test('shows the title, the days and the times in the zone of the visitor', async function () {
    const client = new FakeClient()
    const page = await show(client)
    await page.state.should.equal('choosing')
    await page.title.should.equal('Intro call')
    await page.zone.should.equal('Times are in Europe/Berlin.')
    await page.days.should.deep.equal(['Friday, January 15', 'Saturday, January 16'])
    await page.day.should.equal('Friday, January 15')
    await page.times.should.deep.equal(['3:00 PM', '4:00 PM', '5:00 PM'])
    await page.chooseDay('Saturday, January 16')
    await page.times.should.deep.equal(['3:00 PM'])
    await page.text.should.contain('Booking by Inlay')
  })

  test('asks for the open times from now, for the days ahead of the page', async function () {
    const client = new FakeClient()
    const page = await show(client)
    await page.state.should.equal('choosing')
    // From now to now plus 28 days: the page has 30 days ahead, and the page asks for 28 at most.
    await requests().text.should.equal('slots 2027-01-14T12:00:00.000Z 2027-02-11T12:00:00.000Z')
  })

  test('switches the times to the zone of the page', async function () {
    const page = await show(new FakeClient())
    await page.hasZoneSwitch.should.be.true()
    await page.switchZone()
    await page.zone.should.equal('Times are in America/New York.')
    await page.times.should.deep.equal(['9:00 AM', '10:00 AM', '11:00 AM'])
    await page.switchZone()
    await page.times.should.deep.equal(['3:00 PM', '4:00 PM', '5:00 PM'])
  })

  test('shows the loading state, then the page', async function () {
    const client = new FakeClient()
    let open: (summary: BookingPageSummary) => void = () => undefined
    client.summary = new Promise(resolve => (open = resolve))
    const page = await show(client)
    await page.state.should.equal('loading')
    await page.text.should.contain('Loading the open times.')
    open(SUMMARY)
    await page.state.should.equal('choosing')
  })

  test('says when there are no open times', async function () {
    const client = new FakeClient()
    client.open = []
    const page = await show(client)
    await page.state.should.equal('empty')
    await page.message.should.equal('There are no open times now. Try again later.')
  })

  test('says when the page is not available, and tries again', async function () {
    const client = new FakeClient()
    client.summary = Promise.reject(failure('PAGE_NOT_FOUND'))
    const page = await show(client)
    await page.state.should.equal('unavailable')
    await page.message.should.equal('This booking page is not available.')
    client.summary = Promise.resolve(SUMMARY)
    await page.retry()
    await page.state.should.equal('choosing')
  })

  test('checks the form before it sends it, as the server does', async function () {
    const client = new FakeClient()
    const page = await show(client)
    await page.state.should.equal('choosing')
    await page.fill('email', 'ada@example')
    await page.submit()
    await page.invalidFields.should.deep.equal(['name', 'email'])
    await page.problems.should.deep.equal([
      'Choose a time.',
      'Type your name. Use no more than 100 characters.',
      'Type one email address, for example name@example.com.',
    ])
    await page.focusedField.should.equal('name')
    await page.state.should.equal('choosing')
    await requests().text.should.not.contain('book')
  })

  test('books a time and moves the focus to the confirmation', async function () {
    const client = new FakeClient()
    let finish: () => void = () => undefined
    client.answer = start =>
      new Promise(resolve => {
        finish = () =>
          resolve({
            id: 'b1',
            start,
            end: start + HOUR,
            timeZone: SUMMARY.timeZone,
            meetingUrl: 'https://meet.example/b1',
          })
      })
    const page = await show(client)
    await page.chooseTime('4:00 PM')
    await page.time.should.equal('4:00 PM')
    await fillForm(page)
    await page.fill('note', 'About the <b>invoice</b>')
    await page.submit()
    await page.state.should.equal('submitting')
    await page.canSubmit.should.be.false()
    finish()
    await page.state.should.equal('booked')
    await page.confirmation.should.contain(
      'Intro call: Friday, January 15, 2027, 4:00 PM – 5:00 PM',
    )
    await page.confirmation.should.contain('Thank you, Ada Lovelace.')
    await page.meetingLink.should.equal('https://meet.example/b1')
    await page.confirmationHasFocus.should.be.true()
    await requests().text.should.contain(
      'book 2027-01-15T15:00:00.000Z {"name":"Ada Lovelace","email":"ada@example.com","note":"About the <b>invoice</b>"} key ok',
    )
  })

  test('shows the text of the visitor as text, not as markup', async function () {
    const client = new FakeClient()
    const page = await show(client)
    await page.chooseTime('3:00 PM')
    await page.fill('name', '<img src=x>Ada')
    await page.fill('email', 'ada@example.com')
    await page.submit()
    await page.state.should.equal('booked')
    await page.confirmation.should.contain('Thank you, <img src=x>Ada.')
  })

  test('shows no meeting link that is not http or https', async function () {
    const client = new FakeClient()
    client.answer = start =>
      Promise.resolve({
        id: 'b1',
        start,
        end: start + HOUR,
        timeZone: SUMMARY.timeZone,
        meetingUrl: 'javascript:alert(1)',
      })
    const page = await show(client)
    await page.chooseTime('3:00 PM')
    await fillForm(page)
    await page.submit()
    await page.state.should.equal('booked')
    await page.meetingLink.should.be.null()
    await page.confirmation.should.contain('The invitation is in your email.')
  })

  test('offers the next open times when the slot was taken (FR-A4)', async function () {
    const client = new FakeClient()
    client.answer = start => {
      client.open = client.open.filter(open => open.start !== start)
      return Promise.reject(failure('SLOT_TAKEN'))
    }
    const page = await show(client)
    await page.chooseTime('3:00 PM')
    await fillForm(page)
    await page.submit()
    await page.state.should.equal('taken')
    await page.message.should.equal('Someone booked this time a moment ago. These times are open:')
    await page.offered.should.deep.equal([
      'Friday, January 15, 2027, 4:00 PM – 5:00 PM',
      'Friday, January 15, 2027, 5:00 PM – 6:00 PM',
      'Saturday, January 16, 2027, 3:00 PM – 4:00 PM',
    ])
    await page.times.should.deep.equal(['4:00 PM', '5:00 PM'])
    await page.chooseOffered('Friday, January 15, 2027, 5:00 PM – 6:00 PM')
    await page.state.should.equal('choosing')
    await page.time.should.equal('5:00 PM')
    client.answer = new FakeClient().answer
    await page.submit()
    await page.state.should.equal('booked')
  })

  test('says when there are too many requests', async function () {
    const client = new FakeClient()
    client.answer = () => Promise.reject(failure('RATE_LIMITED'))
    const page = await show(client)
    await page.chooseTime('3:00 PM')
    await fillForm(page)
    await page.submit()
    await page.state.should.equal('limited')
    await page.message.should.equal('Too many attempts. Wait some minutes, then try again.')
    await page.canSubmit.should.be.true()
  })

  test('marks the field that the server refused', async function () {
    const client = new FakeClient()
    client.answer = () => Promise.reject(failure('INVALID_INPUT', 'visitor.email'))
    const page = await show(client)
    await page.chooseTime('3:00 PM')
    await fillForm(page)
    await page.submit()
    await page.state.should.equal('choosing')
    await page.invalidFields.should.deep.equal(['email'])
  })

  test('says when the booking failed for a different reason', async function () {
    const client = new FakeClient()
    client.answer = () => Promise.reject(failure('CALENDAR_FAILED'))
    const page = await show(client)
    await page.chooseTime('3:00 PM')
    await fillForm(page)
    await page.submit()
    await page.state.should.equal('failed')
    await page.message.should.equal('The booking did not complete. Try again.')
  })

  test('sends the same key again for the same booking, and a new key for a different one', async function () {
    // The answer of the first request does not come back: the server can have the booking.
    const client = new FakeClient()
    client.answer = () => Promise.reject(new TypeError('Failed to fetch'))
    const page = await show(client)
    await page.chooseTime('3:00 PM')
    await fillForm(page)
    await page.submit()
    await page.submit()
    await page.chooseTime('4:00 PM')
    await page.submit()
    await page.fill('name', 'Ada King')
    await page.submit()
    await page.state.should.equal('failed')
    await keyOrder().should.equal('1 1 2 3')
  })

  test('passes the axe audit with problems, after a taken slot and when booked', async function () {
    const client = new FakeClient()
    client.answer = start => {
      client.open = client.open.filter(open => open.start !== start)
      return Promise.reject(failure('SLOT_TAKEN'))
    }
    const page = await show(client)
    await page.state.should.equal('choosing')
    await a11yAuditChecked()
    await page.submit()
    await page.invalidFields.should.deep.equal(['name', 'email'])
    await a11yAuditChecked()
    await page.chooseTime('3:00 PM')
    await fillForm(page)
    await page.submit()
    await page.state.should.equal('taken')
    await a11yAuditChecked()
    client.answer = new FakeClient().answer
    await page.chooseOffered('Friday, January 15, 2027, 4:00 PM – 5:00 PM')
    await page.submit()
    await page.state.should.equal('booked')
    await a11yAuditChecked()
  })

  test('moves between the times with the arrow keys', async function () {
    const page = await show(new FakeClient())
    await page.chooseTime('3:00 PM')
    await page.pressOnTime('3:00 PM', 'ArrowDown')
    await page.focusedTime.should.equal('4:00 PM')
    await page.time.should.equal('4:00 PM')
  })

  test('shows the texts and the look of the host, and no default brand (DEC-9)', async function () {
    const texts: BookingTexts = {
      loading: 'Lädt.',
      unavailable: 'Nicht verfügbar.',
      retry: 'Nochmal',
      timesIn: 'Zeiten in {zone}.',
      usePageZone: 'Zeiten in {zone} zeigen',
      dayPicker: 'Tag',
      slotPicker: 'Uhrzeit',
      noSlots: 'Keine Zeiten.',
      formTitle: 'Ihre Angaben',
      name: 'Ihr Name',
      email: 'E-Mail-Adresse',
      note: 'Nachricht',
      nameProblem: 'Name fehlt.',
      emailProblem: 'E-Mail fehlt.',
      noteProblem: 'Nachricht zu lang.',
      chooseSlot: 'Uhrzeit wählen.',
      submit: 'Jetzt buchen',
      submitting: 'Wird gebucht',
      slotTaken: 'Vergeben.',
      rateLimited: 'Zu viele Versuche.',
      failed: 'Fehler.',
      bookedTitle: 'Gebucht',
      bookedWhen: '{title} am {when}',
      bookedThanks: 'Danke, {name}.',
      joinMeeting: 'Zum Treffen',
      noMeeting: 'Einladung per E-Mail.',
      brand: 'Acme Termine',
    }
    const client = new FakeClient()
    await render(
      <template>
        <div
          style="--inlay-booking-accent: rgb(10, 80, 40); --inlay-booking-accent-foreground: rgb(255, 255, 255); --inlay-booking-radius: 2px; --inlay-booking-font: Georgia, serif"
        >
          <BookingPage
            @client={{client}}
            @pageId="intro"
            @visitorTimeZone="Europe/Berlin"
            @locale="de-DE"
            @now={{now}}
            @texts={{texts}}
          />
        </div>
      </template>,
    )
    const page = new BookingPageHarness(ember())
    await page.state.should.equal('choosing')
    await page.text.should.contain('Acme Termine')
    await page.text.should.contain('Jetzt buchen')
    await page.text.should.contain('Ihr Name')
    await page.text.should.not.contain('Inlay')
    for (const text of [
      DEFAULT_BOOKING_TEXTS.brand,
      DEFAULT_BOOKING_TEXTS.submit,
      DEFAULT_BOOKING_TEXTS.formTitle,
      DEFAULT_BOOKING_TEXTS.note,
      DEFAULT_BOOKING_TEXTS.dayPicker,
      DEFAULT_BOOKING_TEXTS.slotPicker,
      'Times are in',
      'Show the times in',
    ])
      await page.text.should.not.contain(text)
    await page.look.should.deep.equal({
      accent: 'rgb(10, 80, 40)',
      radius: '2px',
      font: 'Georgia, serif',
    })
  })
})
