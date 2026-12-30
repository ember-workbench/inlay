// The setup page of the meet page in a real browser: a host sets up a meeting by hand and opens
// its room on the relay in memory. A guest opens the link in a browser of their own, and sees the
// name, the time, the agenda, the documents and the livery of the setup.
import { expect, test } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'
import { failOnPageErrors } from './page-errors'

failOnPageErrors()

const RELAY = `ws://localhost:${process.env['MEET_RELAY_PORT'] ?? 5196}`

const setup = (page: Page) => page.locator('[data-test-inlay-meeting-setup]')
const field = (page: Page, label: string) => setup(page).getByLabel(label, { exact: true })
/** The time zone. Its list has the same label while it is open, so the role finds the field. */
const zoneField = (page: Page) =>
  setup(page).getByRole('combobox', { name: 'Time zone', exact: true })
const room = (page: Page) => page.getByRole('region', { name: 'Meet room' })
const prejoin = (page: Page) => page.locator('[data-test-inlay-meeting-prejoin]')
const panel = (page: Page) => page.locator('[data-test-inlay-meeting-panel]')

/**
 * The day of the meeting: a week from now. The relay gives no short link for a meeting that is
 * more than 31 days ahead (relay/src/codes.ts), so a fixed date fails at some time.
 */
const DAY = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)
const DATE = DAY.toISOString().slice(0, 10)
const part = (options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', ...options }).format(DAY)
const WHEN = `${part({ weekday: 'short' })} ${part({ month: 'short', day: 'numeric' })}`

/** The short link of a room, as the page shows it. */
const SHORT_LINK = /\/[a-z]{3}-[a-z]{4}-[a-z]{3}$/

/** The text of each element, on one line. */
async function lines(locator: Locator): Promise<string[]> {
  return (await locator.allInnerTexts()).map(text => text.replace(/\s+/gu, ' ').trim())
}

/** A value of the livery of the room, as the browser computes it. */
const computed = (locator: Locator, name: string) =>
  locator.evaluate(
    (element, property) => getComputedStyle(element).getPropertyValue(property),
    name,
  )

/** The custom properties of the livery on the room. */
async function livery(page: Page): Promise<Record<string, string>> {
  const values: Record<string, string> = {}
  for (const name of ['accent', 'accent-foreground', 'background', 'foreground', 'tile', 'radius'])
    values[name] = (await computed(room(page), `--inlay-meeting-${name}`)).trim()
  return values
}

/** The livery of the setup below, as each page of the room must show it. */
const ACME = {
  accent: '#1e3a5f',
  'accent-foreground': '#ffffff',
  background: '#fbf8f3',
  foreground: '#172026',
  tile: '#ece6da',
  radius: '14px',
}

/** Sets up the meeting "Board review" by hand, and opens its room. Gives the link of the room. */
async function setUpAndOpen(page: Page): Promise<string> {
  await page.goto(`/meet?relay=${RELAY}`)
  await page.getByRole('button', { name: 'Plan one' }).click()
  await expect(setup(page)).toBeVisible()
  // The meet page has the interview of the agent and no library of documents. This host works
  // by hand.
  await page
    .getByRole('group', { name: 'How to set up the meeting' })
    .getByRole('button', { name: 'By hand' })
    .click()
  await expect(field(page, 'Existing document to link')).toHaveCount(0)
  await field(page, 'Name').fill('Board review')
  await field(page, 'Date').fill(DATE)
  await field(page, 'Start').fill('14:30')
  await field(page, 'Length').selectOption({ label: '60 minutes' })
  await zoneField(page).fill('denver')
  await zoneField(page).press('Enter')
  await expect(zoneField(page)).toHaveValue('Mountain, Denver')
  for (const item of ['Minutes of the last meeting', 'Budget', 'Questions']) {
    await field(page, 'New agenda item').fill(item)
    await field(page, 'New agenda item').press('Enter')
  }
  await field(page, 'Kind of the new document').selectOption({ label: 'Slides' })
  await field(page, 'Title of the new document').fill('Budget deck')
  await field(page, 'Title of the new document').press('Enter')
  // The look is one line, with no field and no file.
  await expect(field(page, 'Brand name')).toHaveCount(0)
  await expect(setup(page).getByRole('region', { name: 'Look' })).toContainText('Inlay default')
  await setup(page).getByRole('button', { name: 'Change the look' }).click()
  await field(page, 'Brand name').fill('Acme Legal')
  await setup(page).getByRole('button', { name: 'Paste hex codes' }).click()
  await field(page, 'Hex codes').fill('#1e3a5f #fbf8f3')
  await setup(page).getByRole('button', { name: 'Use these' }).click()
  await setup(page).getByText('More choices').click()
  await field(page, 'Video tile').fill('#ece6da')
  await field(page, 'Corners').selectOption({ label: 'Round, 14 px' })
  await field(page, 'Font').selectOption({ label: 'Georgia, serif' })
  await setup(page).getByRole('button', { name: 'Open the room' }).click()

  // The share sheet of the new room has its short link. The link of the page is the link to send.
  const sheet = page.locator('[data-test-meet-share-sheet]')
  await expect(sheet.getByLabel('Meeting link')).toHaveValue(SHORT_LINK)
  await sheet.getByRole('button', { name: 'Go to the room' }).click()
  await expect(sheet).toHaveCount(0)
  await expect(page.getByLabel('Meeting link')).toHaveValue(SHORT_LINK)
  await expect(page).toHaveURL(/\/[a-z]{3}-[a-z]{4}-[a-z]{3}\?/)
  return page.url()
}

/** Checks the name, the time, the brand and the livery of the setup on the join screen. */
async function expectSetUpRoom(page: Page): Promise<void> {
  await expect(prejoin(page)).toBeVisible()
  await expect(prejoin(page).locator('[data-test-inlay-meeting-prejoin-title]')).toHaveText(
    'Board review',
  )
  await expect(prejoin(page).locator('[data-test-inlay-meeting-prejoin-when]')).toHaveText(
    `${WHEN}, 2:30 to 3:30 PM Mountain`,
  )
  await expect(page.locator('[data-test-meet-brand]')).toHaveText('Acme Legal')
  await expect(page.getByRole('banner')).not.toContainText('Inlay')
  await expect.poll(() => livery(page)).toEqual(ACME)
  await expect(room(page)).toHaveCSS('background-color', 'rgb(251, 248, 243)')
  await expect(room(page)).toHaveCSS('font-family', /^Georgia/)
}

test('a host sets up a meeting by hand, and a guest of the link sees it in its room', async ({
  page,
  browser,
}) => {
  const link = await setUpAndOpen(page)
  await expectSetUpRoom(page)

  // The guest, in a browser of their own.
  const context = await browser.newContext()
  const guest = await context.newPage()
  await guest.goto(link)
  await expectSetUpRoom(guest)
  await guest.getByLabel('Your name').fill('Ben')
  await guest.getByRole('button', { name: /^Join/ }).click()
  await expect(guest.locator('[data-test-inlay-meeting-call]')).toHaveAttribute(
    'data-state',
    'connected',
  )
  await expect.poll(() => livery(guest)).toEqual(ACME)

  // The meeting has a document, so the call starts in the workspace, with its panel open.
  await expect(guest.locator('[data-test-meet-layout]')).toHaveAttribute('data-state', 'workspace')
  // The agenda with the minutes of each item, in the panel.
  await panel(guest).getByRole('tab', { name: 'Agenda' }).click()
  await expect(panel(guest)).toContainText('3 items · 15 min')
  await expect
    .poll(() =>
      lines(panel(guest).getByRole('list', { name: 'Agenda items' }).getByRole('listitem')),
    )
    .toEqual([
      // The current item has the mark Now in the place of its minutes.
      expect.stringMatching(/^Minutes of the last meeting\b.*\bNow\b/),
      expect.stringMatching(/^Budget\b.*\b5 min/),
      expect.stringMatching(/^Questions\b.*\b5 min/),
    ])

  // The new document of the setup is a real document of the room: the guest opens it.
  await panel(guest).getByRole('tab', { name: 'Docs' }).click()
  await expect(panel(guest).locator('[data-test-inlay-meeting-document-title]')).toHaveText([
    'Budget deck',
  ])
  await expect(
    guest
      .getByRole('tablist', { name: 'Documents of the meeting' })
      .getByRole('tab', { name: 'Budget deck' }),
  ).toHaveAttribute('aria-selected', 'true')
  // The deck of the setup is new, so it has no slide.
  const deck = guest.locator('[data-test-meet-document][data-kind="slides"]')
  await expect(deck).toContainText('No slides yet')
  await context.close()
})

test.describe('from Edmonton', () => {
  test.use({ timezoneId: 'America/Edmonton' })

  /** Fills the time of the setup page by hand, and gives the meeting a document. */
  async function plan(page: Page): Promise<void> {
    await page.goto(`/meet?relay=${RELAY}`)
    await page.getByRole('button', { name: 'Plan one' }).click()
    await page.getByRole('button', { name: 'By hand' }).click()
    await field(page, 'Name').fill('Restore drill review')
    await field(page, 'Date').fill(DATE)
    await field(page, 'Start').fill('14:30')
  }

  test('the time zone starts from the browser, and each zone is there with a search', async ({
    page,
  }) => {
    await plan(page)
    const zone = zoneField(page)
    // Not each option of the page: the other fields are native selects with options too.
    const options = page.locator('[data-test-inlay-setup-zone-option]')
    await expect(zone).toHaveValue('Mountain, Edmonton')
    await expect(setup(page).getByText('Time zone comes from this computer.')).toBeVisible()

    // The list has each IANA zone of the browser, and a search finds one of them.
    const count = await page.evaluate(() => Intl.supportedValuesOf('timeZone').length)
    await zone.click()
    await expect.poll(() => options.count()).toBeGreaterThanOrEqual(count)
    await zone.fill('kathmandu')
    await expect(options).toHaveCount(1)
    await zone.press('Enter')
    await expect(zone).toHaveValue(/Kathmandu$/)
    await expect(setup(page).getByText('Time zone comes from this computer.')).toHaveCount(0)
  })

  test('one date format: the setup, the invite and the join screen', async ({ page }) => {
    await plan(page)
    const when = `${WHEN}, 2:30 to 3:00 PM Mountain`
    await expect(setup(page).locator('[data-test-inlay-setup-when]')).toHaveText(when)
    // Free time in the agenda is not a warning: it has the grey of the notes.
    const total = setup(page).locator('[data-test-inlay-setup-total]')
    await expect(total).toHaveText('0 of 30 min planned')
    const grey = await computed(total, 'color')
    for (const item of ['One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven']) {
      await field(page, 'New agenda item').fill(item)
      await field(page, 'New agenda item').press('Enter')
    }
    await expect(total).toHaveText('35 of 30 min, 5 over')
    expect(await computed(total, 'color')).not.toBe(grey)

    await setup(page).getByRole('button', { name: 'Open the room' }).click()
    await expect(page.locator('[data-test-meet-share-when]')).toHaveText(when)
    await page.getByRole('button', { name: 'Go to the room' }).click()
    // The dialog keeps the focus until it is gone.
    await expect(page.locator('[data-test-meet-share-sheet]')).toHaveCount(0)
    await expect(prejoin(page).locator('[data-test-inlay-meeting-prejoin-when]')).toHaveText(when)
  })

  test('with no brand, the call has the name Inlay, and it opens the first document', async ({
    page,
  }) => {
    await plan(page)
    await field(page, 'Title of the new document').fill('Drill board')
    await field(page, 'Title of the new document').press('Enter')
    await setup(page).getByRole('button', { name: 'Open the room' }).click()
    await page.getByRole('button', { name: 'Go to the room' }).click()
    // The dialog keeps the focus until it is gone.
    await expect(page.locator('[data-test-meet-share-sheet]')).toHaveCount(0)
    await expect(page.getByRole('banner')).toContainText('Inlay')
    await expect(page.getByRole('banner')).not.toContainText('Meetings')
    await page.getByLabel('Your name').fill('Joe')
    await page.getByRole('button', { name: /^Join/ }).click()
    await expect(page.locator('[data-test-inlay-meeting-call]')).toHaveAttribute(
      'data-state',
      'connected',
    )
    // The document of the setup is open: the workspace is not an empty page.
    await expect(
      page.getByRole('tab', { name: 'Drill board', exact: true, selected: true }),
    ).toBeVisible()
    const document = page.locator('[data-test-meet-document][data-kind="board"]')
    await expect(document).toBeVisible()
    expect((await document.boundingBox())!.height).toBeGreaterThan(500)
    await expect(page.getByRole('banner')).toContainText('Inlay')
  })
})

test('the look of the setup is one line at each size, and it has no theme file', async ({
  page,
}) => {
  await page.goto(`/meet?relay=${RELAY}`)
  await page.getByRole('button', { name: 'Plan one' }).click()
  await page.getByRole('button', { name: 'By hand' }).click()
  await field(page, 'Name').fill('Restore drill review')
  const look = setup(page).getByRole('region', { name: 'Look' })
  for (const size of [
    { width: 1440, height: 900 },
    { width: 390, height: 844 },
  ]) {
    await page.setViewportSize(size)
    await expect(look).toBeVisible()
    expect((await look.boundingBox())!.height).toBeLessThanOrEqual(64)
    await expect(setup(page).locator('input[type="color"]')).toHaveCount(0)
    await expect(setup(page)).not.toContainText('--inlay-meeting')
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      size.width,
    )
    await page.screenshot({ path: test.info().outputPath(`setup-${size.width}.png`) })
  }
  await look.getByRole('button', { name: 'Change the look' }).click()
  await expect(setup(page).locator('input[type="color"]').first()).toBeVisible()
  await expect(look).toContainText('White on the main colour is easy to read, 5.5 to 1.')
  await page.screenshot({ path: test.info().outputPath('setup-look.png') })
  // On a phone, each field of the look is in the screen.
  await page.setViewportSize({ width: 390, height: 844 })
  await expect(field(page, 'Brand name')).toBeVisible()
  const ends = await look
    .locator('input:visible, button:visible')
    .evaluateAll(all => all.map(one => Math.round(one.getBoundingClientRect().right)))
  expect(Math.max(...ends)).toBeLessThanOrEqual(390 - 8)
  await page.screenshot({ path: test.info().outputPath('setup-look-phone.png') })
})

test('a plain room of Start now keeps the look of the page', async ({ page }) => {
  await page.goto(`/meet?relay=${RELAY}`)
  await page.getByRole('button', { name: 'Start now' }).click()
  await expect(prejoin(page)).toBeVisible()
  await expect(prejoin(page).locator('[data-test-inlay-meeting-prejoin-title]')).toHaveCount(0)
  await expect(room(page)).not.toHaveAttribute('data-livery', /.*/)
  await expect(page.getByRole('banner')).toContainText('Inlay')
})

test('Back on the setup page goes to the start screen, with no room in the link', async ({
  page,
}) => {
  await page.goto(`/meet?relay=${RELAY}`)
  await page.getByRole('button', { name: 'Plan one' }).click()
  await expect(setup(page)).toBeVisible()
  await page.getByRole('button', { name: 'Back', exact: true }).click()
  await expect(setup(page)).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Start now' })).toBeVisible()
  expect(new URL(page.url()).pathname).toBe('/meet')
  expect(new URL(page.url()).searchParams.has('room')).toBe(false)
})
