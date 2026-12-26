// After a call, and each kind of trouble in it, in a real browser: a fake camera, a relay in
// memory, and a real call. Each test has its own room.
import { expect, test } from '@playwright/test'
import type { Browser, Locator, Page } from '@playwright/test'
import { failOnPageErrors } from './page-errors'

failOnPageErrors()

const RELAY = `ws://localhost:${process.env['MEET_RELAY_PORT'] ?? 5196}`
const HOUR = 60 * 60 * 1000

const call = (page: Page) => page.locator('[data-test-inlay-meeting-call]')
const left = (page: Page) => page.locator('[data-test-meet-left]')
const rows = (page: Page) => page.locator('[data-test-meet-left-document]')
const control = (page: Page, name: string) =>
  page.getByRole('group', { name: 'Meeting controls' }).getByRole('button', { name, exact: true })

async function join(page: Page, name: string): Promise<void> {
  await expect(page.locator('[data-test-inlay-meeting-preview]')).toBeVisible()
  await page.getByLabel('Your name').fill(name)
  await page.getByRole('button', { name: /^Join/ }).click()
  await expect(call(page)).toHaveAttribute('data-state', 'connected')
}

async function person(browser: Browser, link: string, name: string): Promise<Page> {
  const page = await (await browser.newContext()).newPage()
  await page.goto(link)
  await join(page, name)
  return page
}

const shot = (page: Page, name: string) =>
  page.screenshot({ path: test.info().outputPath(`${name}.png`) })

const box = async (locator: Locator) => {
  const found = await locator.boundingBox()
  if (!found) throw new Error('The element has no box.')
  return found
}

/** A day from now in the zone of the test browser, as a date field takes it. */
const TOMORROW = new Date(Date.now() + 24 * HOUR).toLocaleDateString('en-CA', {
  timeZone: 'America/Edmonton',
})

/** Sets up a meeting for tomorrow with a deck and a board, and joins its call. */
async function planAndJoin(page: Page): Promise<void> {
  await page.goto(`/meet?relay=${RELAY}`)
  await page.getByRole('button', { name: 'Plan one' }).click()
  await page.getByRole('button', { name: 'By hand' }).click()
  const field = (name: string) => page.getByLabel(name, { exact: true })
  await field('Name').fill('Restore drill review')
  await field('Date').fill(TOMORROW)
  await field('Start').fill('14:30')
  for (const [kind, title] of [
    ['Slides', 'Readout'],
    ['Board', 'Actions'],
  ] as const) {
    await field('Kind of the new document').selectOption({ label: kind })
    await field('Title of the new document').fill(title)
    await field('Title of the new document').press('Enter')
  }
  await page.getByRole('button', { name: 'Open the room' }).click()
  await page.getByRole('button', { name: 'Go to the room' }).click()
  await expect(page.locator('[data-test-meet-share-sheet]')).toHaveCount(0)
  await join(page, 'Joe')
}

/** An icon beside a title and a line, and the action at the right. */
async function expectPattern(row: Locator, title: string, action?: string): Promise<void> {
  await expect(row).toBeVisible()
  const icon = await box(row.locator('svg').first())
  const text = await box(row.getByText(title, { exact: true }))
  expect(icon.x + icon.width).toBeLessThanOrEqual(text.x)
  expect(icon.y).toBeLessThan(text.y + text.height + 20)
  if (action === undefined) return expect(row.getByRole('button')).toHaveCount(0)
  const button = await box(row.getByRole('button', { name: action }))
  expect(button.x).toBeGreaterThanOrEqual(text.x + text.width)
}

test.describe('after the call', () => {
  test.use({ timezoneId: 'America/Edmonton' })

  test('the screen names the meeting, the people who are there and its documents, and Open goes back to one', async ({
    page,
    browser,
  }) => {
    test.slow()
    await planAndJoin(page)
    const ana = await person(browser, page.url(), 'Ana Lima')
    const documents = page.getByRole('tablist', { name: 'Documents of the meeting' })
    await documents.getByRole('tab', { name: 'Actions' }).click()
    for (const card of ['Restore the backup', 'Call the vendor']) {
      await page.getByRole('button', { name: 'New card' }).first().click()
      await page.keyboard.type(card)
      await page.keyboard.press('Enter')
      await page.keyboard.press('Escape')
    }
    const cards = await page.locator('[data-test-meet-document] [data-item-id]').count()
    expect(cards).toBeGreaterThanOrEqual(2)
    await control(page, 'Leave').click()

    const title = left(page).getByRole('heading', { name: 'You left Restore drill review' })
    await expect(title).toBeVisible()
    await expect(title).toHaveCSS('font-size', '32px')
    await expect(left(page)).toContainText('Your camera and microphone are off.')
    await expect(left(page)).toContainText('Ana is still there.')
    await expect(page.locator('[data-test-meet-title]')).toHaveText('Restore drill review')

    // Join again goes back, and Start a new meeting starts over: they are two controls.
    const again = await box(left(page).getByRole('button', { name: 'Join again' }))
    const fresh = await box(left(page).getByRole('button', { name: 'Start a new meeting' }))
    expect(fresh.x - (again.x + again.width)).toBeCloseTo(10, 0)
    expect(again.height).toBeCloseTo(48, 0)

    await expect(rows(page)).toHaveCount(2)
    await expect(rows(page).nth(0)).toContainText(/Readout\s*Slides/)
    await expect(rows(page).nth(1)).toContainText(`Board, ${cards} cards`)
    const icon = await box(rows(page).first().locator('svg'))
    const name = await box(rows(page).first().getByText('Readout'))
    expect(icon.x + icon.width).toBeLessThanOrEqual(name.x)
    expect((await box(rows(page).first())).height).toBeGreaterThanOrEqual(56)

    // The relay keeps a planned room until a day after the meeting: tomorrow, 3:00 PM, and a day.
    const end = new Date(`${TOMORROW}T00:00:00Z`)
    end.setUTCDate(end.getUTCDate() + 1)
    const day = (options: Intl.DateTimeFormatOptions) =>
      end.toLocaleDateString('en-US', { ...options, timeZone: 'UTC' })
    await expect(left(page).locator('[data-test-meet-left-note]')).toHaveText(
      `The room is open until ${day({ weekday: 'short' })} ${day({ month: 'short', day: 'numeric' })}, 3:00 PM.`,
    )
    await shot(page, 'left')

    // Open: the join screen, and then the document of the row.
    await left(page).getByRole('button', { name: 'Open Readout' }).click()
    await expect(page.getByLabel('Your name')).toHaveValue('Joe')
    await join(page, 'Joe')
    await expect(page.locator('[data-test-meet-document]')).toHaveAttribute('data-kind', 'slides')
    await expect(documents.getByRole('tab', { selected: true })).toContainText('Readout')
    await ana.context().close()
  })

  test('a room that is closed has no list and no Join again', async ({ page }) => {
    await page.goto(`/meet?relay=${RELAY}`)
    await page.getByRole('button', { name: 'Start now' }).click()
    await join(page, 'Ada')
    await page.getByRole('tab', { name: 'Workspace' }).click()
    await page.getByRole('button', { name: 'New board' }).click()
    await expect(page.locator('[data-test-meet-document]')).toBeVisible()
    await control(page, 'Leave').click()
    await expect(left(page).getByRole('heading', { name: 'You left the meeting' })).toBeVisible()
    await expect(rows(page)).toHaveCount(1)
    // A room with no time closes 24 hours after it opened.
    await page.clock.setSystemTime(Date.now() + 25 * HOUR)
    await expect(rows(page)).toHaveCount(0, { timeout: 15_000 })
    await expect(left(page)).toContainText(
      'The room is closed, so its documents are not here any more.',
    )
    await expect(left(page).getByRole('button')).toHaveText(['Start a new meeting'])
    await shot(page, 'left-closed')
  })

  test.describe('on a phone', () => {
    test.use({ viewport: { width: 390, height: 844 }, hasTouch: true })

    test('each control is in the screen, and a finger hits it', async ({ page }) => {
      await planAndJoin(page)
      await control(page, 'Leave').tap()
      await expect(rows(page)).toHaveCount(2)
      for (const button of await left(page).getByRole('button').all()) {
        const found = await box(button)
        expect(found.height).toBeGreaterThanOrEqual(44)
        expect(found.x).toBeGreaterThanOrEqual(8)
        expect(found.x + found.width).toBeLessThanOrEqual(382)
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
        390,
      )
      await shot(page, 'phone-left')
    })
  })
})

test('a dropped connection says so in one row, and the words of that time sync later', async ({
  page,
  browser,
}) => {
  test.slow()
  // The test stands between the page and the relay, so it can drop each connection.
  const drops = new Set<() => Promise<unknown>>()
  await page.routeWebSocket(new RegExp(RELAY.replace(/^ws:\/\//, '')), socket => {
    const server = socket.connectToServer()
    drops.add(() => Promise.all([server.close(), socket.close({ code: 1012 })]))
  })
  await page.goto(`/meet?relay=${RELAY}`)
  await page.getByRole('button', { name: 'Start now' }).click()
  await expect(page.getByLabel('Meeting link')).toHaveValue(/\/[a-z]{3}-[a-z]{4}-[a-z]{3}$/)
  const link = page.url()
  await join(page, 'Ada')
  await page.getByRole('tab', { name: 'Workspace' }).click()
  await page.getByRole('button', { name: 'New doc' }).click()
  const text = (one: Page) => one.locator('[data-test-meet-document] .ProseMirror')
  await expect(text(page)).toBeVisible()
  const ben = await person(browser, link, 'Ben')
  await ben.getByRole('tab', { name: 'Workspace' }).click()
  await expect(text(ben)).toBeVisible()

  await page.context().setOffline(true)
  for (const drop of drops) await drop()
  const row = page.locator('[data-test-meet-reconnecting]')
  await expectPattern(row, 'Reconnecting')
  await expect(row).toContainText('You can still read and type. It syncs when you are back.')
  await expect(page.getByText('Reconnecting', { exact: true })).toHaveCount(1)
  // The tile keeps the name of the person while the page hears nothing from the relay.
  await expect(page.locator('.meet-call figcaption').filter({ hasText: 'Ben' })).toHaveCount(1)
  await shot(page, 'reconnecting')
  await text(page).click()
  await page.keyboard.type('Typed with no connection. ')
  await expect(text(page)).toContainText('Typed with no connection.')
  await expect(text(ben)).not.toContainText('Typed with no connection.')

  await page.context().setOffline(false)
  await expect(row).toHaveCount(0, { timeout: 60_000 })
  await expect(text(ben)).toContainText('Typed with no connection.', { timeout: 60_000 })
  await ben.context().close()
})

test('a screen that is not shared says so, and Try again asks once more', async ({ page }) => {
  await page.addInitScript(() => {
    let asked = 0
    navigator.mediaDevices.getDisplayMedia = () => {
      document.documentElement.dataset['asked'] = String(++asked)
      return Promise.reject(new DOMException('No', 'NotAllowedError'))
    }
  })
  await page.goto(`/meet?relay=${RELAY}`)
  await page.getByRole('button', { name: 'Start now' }).click()
  await join(page, 'Ada')
  await control(page, 'Present').click()
  await page.getByRole('button', { name: /^Your screen/ }).click()
  const row = page.locator('[data-test-meet-share-refused]')
  await expectPattern(row, 'Your screen was not shared', 'Try again')
  await expect(row).toContainText('The browser said no, or you closed its window.')
  await shot(page, 'share-refused')
  await row.getByRole('button', { name: 'Try again' }).click()
  await expect(page.locator('html')).toHaveAttribute('data-asked', '2')
  await expect(row).toBeVisible()
})
