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
const room = (page: Page) => page.getByRole('region', { name: 'Meet room' })
const prejoin = (page: Page) => page.locator('[data-test-inlay-meeting-prejoin]')
const panel = (page: Page) => page.locator('[data-test-inlay-meeting-panel]')
const control = (page: Page, name: string) =>
  page.getByRole('group', { name: 'Meeting controls' }).getByRole('button', { name, exact: true })

/**
 * The day of the meeting: a week from now. The relay gives no short link for a meeting that is
 * more than 31 days ahead (relay/src/codes.ts), so a fixed date fails at some time.
 */
const DAY = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)
const DATE = DAY.toISOString().slice(0, 10)
const part = (options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', ...options }).format(DAY)
const WHEN = `${part({ weekday: 'long' })} ${part({ day: 'numeric' })} ${part({ month: 'long' })}`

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
  await page.getByRole('button', { name: 'Set up a meeting' }).click()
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
  await field(page, 'Time zone').selectOption({ label: 'Mountain (Denver)' })
  for (const item of ['Minutes of the last meeting', 'Budget', 'Questions']) {
    await field(page, 'New agenda item').fill(item)
    await field(page, 'New agenda item').press('Enter')
  }
  await field(page, 'Kind of the new document').selectOption({ label: 'Slides' })
  await field(page, 'Title of the new document').fill('Budget deck')
  await field(page, 'Title of the new document').press('Enter')
  await field(page, 'Brand name').fill('Acme Legal')
  await field(page, 'Paste hex codes').fill('#1e3a5f #fbf8f3')
  await setup(page).getByRole('button', { name: 'Use these' }).click()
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
    `${WHEN} · 2:30 to 3:30 PM Mountain`,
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
  await guest.getByRole('button', { name: 'Join now' }).click()
  await expect(guest.locator('[data-test-inlay-meeting-call]')).toHaveAttribute(
    'data-state',
    'connected',
  )
  await expect.poll(() => livery(guest)).toEqual(ACME)

  // The agenda with the minutes of each item, in the panel.
  await control(guest, 'Chat').click()
  await panel(guest).getByRole('tab', { name: 'Agenda' }).click()
  await expect(panel(guest)).toContainText('3 items · 15 min')
  await expect
    .poll(() =>
      lines(panel(guest).getByRole('list', { name: 'Agenda items' }).getByRole('listitem')),
    )
    .toEqual([
      expect.stringMatching(/^Minutes of the last meeting\b.*\b5 min/),
      expect.stringMatching(/^Budget\b.*\b5 min/),
      expect.stringMatching(/^Questions\b.*\b5 min/),
    ])

  // The new document of the setup is a real document of the room: the guest opens it.
  await panel(guest).getByRole('tab', { name: 'Docs' }).click()
  await expect(panel(guest).locator('[data-test-inlay-meeting-document-title]')).toHaveText([
    'Budget deck',
  ])
  await panel(guest).getByRole('button', { name: 'Open Budget deck' }).click()
  await guest.getByRole('tab', { name: 'Workspace', exact: true }).click()
  await expect(
    guest
      .getByRole('tablist', { name: 'Documents of the meeting' })
      .getByRole('tab', { name: 'Budget deck' }),
  ).toHaveAttribute('aria-selected', 'true')
  await expect(guest.locator('.meet-doc [data-test-inlay-slides]')).toBeVisible()
  await context.close()
})

test('a plain room of Start a room keeps the look of the page', async ({ page }) => {
  await page.goto(`/meet?relay=${RELAY}`)
  await page.getByRole('button', { name: 'Start a room' }).click()
  await expect(prejoin(page)).toBeVisible()
  await expect(prejoin(page).locator('[data-test-inlay-meeting-prejoin-title]')).toHaveCount(0)
  await expect(room(page)).not.toHaveAttribute('data-livery', /.*/)
  await expect(page.getByRole('banner')).toContainText('Inlay')
})

test('Back on the setup page goes to the start screen, with no room in the link', async ({
  page,
}) => {
  await page.goto(`/meet?relay=${RELAY}`)
  await page.getByRole('button', { name: 'Set up a meeting' }).click()
  await expect(setup(page)).toBeVisible()
  await page.getByRole('button', { name: 'Back', exact: true }).click()
  await expect(setup(page)).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Start a room' })).toBeVisible()
  expect(new URL(page.url()).hash).toBe('')
})
