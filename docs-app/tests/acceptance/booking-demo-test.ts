import { module, test } from 'qunit'
import { setupApplicationTest } from 'docs-app/tests/helpers'
import { visit } from '@ember/test-helpers'
import { testId } from '@harnessed-ts/core'
import { ember } from '@harnessed-ts/ember'
import { BookingPageHarness } from '@inlay-ts/test-support'

/** Kolay loads the prose of a page after the route. */
const TIMEOUT = 15000

module('Acceptance | booking demo', function (hooks) {
  setupApplicationTest(hooks)

  test('a visitor books a time on the live booking page, and the time is no longer open', async function () {
    await visit('/booking/demo')
    const page = BookingPageHarness.at(ember(), testId('inlay-booking-page'))
    await page.self.waitFor('visible', { timeout: TIMEOUT })
    await page.title.should.equal('Intro call')
    await page.state.should.equal('choosing')
    const [day] = await page.days()
    await page.chooseDay(day ?? '')
    const [time, ...others] = await page.times()
    await page.chooseTime(time ?? '')
    await page.fill('name', 'Ada Lovelace')
    await page.fill('email', 'ada@example.com')
    await page.submit()
    await page.state.should.equal('booked')
    await page.meetingLink.should.equal('https://meet.example/demo-1')
    await visit('/booking/slots')
    await visit('/booking/demo')
    await page.self.waitFor('visible', { timeout: TIMEOUT })
    await page.chooseDay(day ?? '')
    await page.times.should.deep.equal(others)
  })
})
