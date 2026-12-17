// The samples of booking/page.md. Each region is a code block of that page, and
// tests/unit/samples-test.ts checks that the page shows the code that runs here.
import { module, test } from 'qunit'
import { setupRenderingTest } from 'ember-qunit'
import { render } from '@ember/test-helpers'
import { ember } from '@harnessed-ts/ember'
import { BookingPage } from '@inlay-ts/ember'
import type { BookingPageClient, BookingTexts } from '@inlay-ts/ember'
import { BookingPageHarness } from '@inlay-ts/test-support'

/** The clock of the samples: a Thursday before the open times. */
const now = () => Date.parse('2027-01-14T12:00:00Z')

module('Guide | booking', function (hooks) {
  setupRenderingTest(hooks)

  test('a visitor books an open time on the public page', async function () {
    // #region client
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
    // #endregion
    // #region render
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
    // #endregion
    // #region harness
    const page = new BookingPageHarness(ember())
    await page.zone.should.equal('Times are in Europe/Berlin.')
    await page.chooseTime('4:00 PM')
    await page.fill('name', 'Ada Lovelace')
    await page.fill('email', 'ada@example.com')
    await page.submit()
    await page.state.should.equal('booked')
    await page.confirmation.should.contain('Thank you, Ada Lovelace.')
    await page.meetingLink.should.equal('https://meet.example/b1')
    // #endregion
  })

  test('the zone switch shows the times on the clock of the page', async function () {
    const open = Date.parse('2027-01-15T15:00:00Z')
    const client: BookingPageClient = {
      page: async () => ({
        id: 'intro',
        title: 'Intro call',
        timeZone: 'America/New_York',
        slotMinutes: 60,
        maxDaysAhead: 30,
      }),
      slots: async () => [{ start: open, end: open + 3_600_000 }],
      book: async () => Promise.reject(new Error('not in this sample')),
      checkVisitor: () => [],
    }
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
    const page = new BookingPageHarness(ember())
    // #region switch-zone
    await page.times.should.deep.equal(['4:00 PM'])
    await page.switchZone()
    await page.zone.should.equal('Times are in America/New York.')
    await page.times.should.deep.equal(['10:00 AM'])
    // #endregion
  })

  test('the livery of a host: texts and CSS custom properties', async function () {
    const open = Date.parse('2027-01-15T15:00:00Z')
    const client: BookingPageClient = {
      page: async () => ({
        id: 'intro',
        title: 'Intro call',
        timeZone: 'America/New_York',
        slotMinutes: 60,
        maxDaysAhead: 30,
      }),
      slots: async () => [{ start: open, end: open + 3_600_000 }],
      book: async () => Promise.reject(new Error('not in this sample')),
      checkVisitor: () => [],
    }
    // #region texts
    const texts: Partial<BookingTexts> = {
      submit: 'Book a call',
      brand: 'Acme bookings',
    }
    // #endregion
    // #region livery
    await render(
      <template>
        <div
          style='--inlay-booking-accent: rgb(10, 80, 40); --inlay-booking-radius: 2px; --inlay-booking-font: Georgia, serif'
        >
          <BookingPage @client={{client}} @pageId='intro' @texts={{texts}} @now={{now}} />
        </div>
      </template>,
    )
    // #endregion
    const page = new BookingPageHarness(ember())
    await page.state.should.equal('choosing')
    await page.text.should.contain('Book a call')
    await page.text.should.contain('Acme bookings')
    await page.text.should.not.contain('Inlay')
    await page.look.should.deep.equal({
      accent: 'rgb(10, 80, 40)',
      radius: '2px',
      font: 'Georgia, serif',
    })
  })
})
