// The frame of a document of a meeting, in a real browser: one name, one row with the tools, the
// people and Share, and a new document with nothing in it.
import { expect, test } from '@playwright/test'
import type { Browser, Locator, Page } from '@playwright/test'
import { answerForMapService } from './map-service'
import { failOnPageErrors } from './page-errors'

failOnPageErrors()
test.beforeEach(async ({ context }) => {
  await answerForMapService(context)
})

const RELAY = `ws://localhost:${process.env['MEET_RELAY_PORT'] ?? 5196}`
const KINDS = [
  'Doc',
  'Board',
  'Slides',
  'Sheet',
  'Outline',
  'Whiteboard',
  'Code',
  'Map',
  'Poll',
  'Form',
] as const

const pane = (page: Page) => page.locator('[data-test-meet-document]')
const row = (page: Page) => page.locator('[data-test-meet-doc-row]')
const people = (page: Page) => row(page).getByRole('list', { name: 'People in the file' })
const documents = (page: Page) => page.getByRole('tablist', { name: 'Documents of the meeting' })

const box = async (locator: Locator) => {
  const found = await locator.boundingBox()
  if (!found) throw new Error('The element has no box.')
  return found
}

const shot = (page: Page, name: string) =>
  page.screenshot({ path: test.info().outputPath(`${name}.png`) })

async function join(page: Page, name: string): Promise<void> {
  await expect(page.locator('[data-test-inlay-meeting-preview]')).toBeVisible()
  await page.getByLabel('Your name').fill(name)
  await page.getByRole('button', { name: /^Join/ }).click()
  await expect(page.locator('[data-test-inlay-meeting-call]')).toHaveAttribute(
    'data-state',
    'connected',
  )
}

/** Starts a room and goes to its workspace. Gives the link of the room. */
async function workspace(page: Page): Promise<string> {
  await page.goto(`/meet?relay=${RELAY}`)
  await page.getByRole('button', { name: 'Start now' }).click()
  await expect(page.getByLabel('Meeting link')).toHaveValue(/\/[a-z]{3}-[a-z]{4}-[a-z]{3}$/)
  const link = page.url()
  await join(page, 'Ada Park')
  await page.getByRole('tab', { name: 'Workspace', exact: true }).click()
  return link
}

async function start(page: Page, kind: string): Promise<void> {
  const more = page.getByRole('button', { name: 'New document' })
  if (await more.isVisible()) await more.click()
  await page.getByRole('button', { name: `New ${kind.toLowerCase()}`, exact: true }).click()
  await expect(documents(page).getByRole('tab', { selected: true })).toContainText(kind)
  await expect(pane(page)).toBeVisible()
}

async function guest(browser: Browser, link: string): Promise<Page> {
  const page = await (await browser.newContext()).newPage()
  await page.goto(link)
  await join(page, 'Ben')
  await page.getByRole('tab', { name: 'Workspace', exact: true }).click()
  return page
}

test('each kind has its name on the tab only, and one row of 48 px with the people and Share', async ({
  page,
}) => {
  test.slow()
  await workspace(page)
  for (const kind of KINDS) {
    await start(page, kind)
    const tabs = await box(page.locator('.meet-doc-bar'))
    expect(tabs.height, kind).toBeCloseTo(44, 0)
    // The people and Share are in the 48 px below the tabs, for a kind with tools and without.
    const share = row(page).getByRole('button', { name: 'Share' })
    await expect(people(page).getByRole('listitem')).toHaveCount(1)
    await expect(people(page)).toContainText('AP')
    for (const one of [share, people(page)]) {
      const found = await box(one)
      expect(found.y, kind).toBeGreaterThanOrEqual(tabs.y + tabs.height)
      expect(found.y + found.height, kind).toBeLessThanOrEqual(tabs.y + tabs.height + 48)
      // Nothing covers it.
      await one.click({ trial: true })
    }
    // No second name, and no second list of people.
    await expect(page.getByLabel('File name')).toHaveCount(0)
    await expect(page.locator('[data-test-demo-app-name]')).toHaveCount(0)
    await expect(page.getByRole('list', { name: 'People in the file' })).toHaveCount(1)
    // The tools are in the same row, and they end before the people.
    const tools = pane(page).locator(
      ':is(.demo-window-tools, .doc-tools, .inlay-map-toolbar) :is(button, select):visible',
    )
    const end = (await box(people(page))).x
    for (const tool of await tools.all()) {
      const found = await box(tool)
      expect(found.x + found.width, kind).toBeLessThanOrEqual(end)
      expect(found.y + found.height, kind).toBeLessThanOrEqual(tabs.y + tabs.height + 48)
    }
    await shot(page, `new-${kind.toLowerCase()}`)
  }
  // The zoom of the whiteboard is in the row too.
  await documents(page).getByRole('tab', { name: 'Whiteboard' }).click()
  const zoom = await box(pane(page).getByRole('group', { name: 'Zoom' }))
  const bar = await box(page.locator('.meet-doc-bar'))
  expect(zoom.y + zoom.height).toBeLessThanOrEqual(bar.y + bar.height + 48)
})

test('a new document has nothing in it, and says how to start', async ({ page }) => {
  await workspace(page)
  for (const [kind, title, line] of [
    ['Doc', 'Nothing written yet', 'Type here, or paste your notes'],
    ['Board', 'No cards yet', 'Add one, or paste a list to get a card per line'],
    ['Whiteboard', 'A blank wall', 'Drop a note, or draw'],
  ] as const) {
    await start(page, kind)
    const empty = pane(page).locator('[data-test-doc-empty]')
    await expect(empty).toContainText(line)
    // The icon is beside the two lines.
    const icon = await box(empty.locator('svg').first())
    const text = await box(empty.getByText(title))
    expect(icon.x + icon.width, kind).toBeLessThanOrEqual(text.x)
  }
  await start(page, 'Doc')
  await expect(pane(page).locator('.ProseMirror')).toHaveText('')
  await start(page, 'Board')
  await expect(pane(page).locator('[data-item-id]')).toHaveCount(0)
  await start(page, 'Slides')
  await expect(pane(page).getByRole('textbox', { name: 'Slide title' })).toHaveCount(0)
  await start(page, 'Whiteboard')
  await expect(pane(page).locator('.wbd')).toBeVisible()
  await expect(pane(page).locator('.spline-node')).toHaveCount(0)
  // A sheet has its rows and columns, so a person can type in the first cell.
  await start(page, 'Sheet')
  await expect(pane(page).getByRole('gridcell').first()).toBeVisible()
  await expect(pane(page).getByText('Laptops')).toHaveCount(0)
})

test('Share opens the invite, and a new name of a document shows to each person', async ({
  page,
  browser,
}) => {
  const link = await workspace(page)
  await start(page, 'Board')
  await row(page).getByRole('button', { name: 'Share' }).click()
  const sheet = page.locator('[data-test-meet-share-sheet]')
  await expect(sheet).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(sheet).toHaveCount(0)

  const ben = await guest(browser, link)
  await expect(documents(ben).getByRole('tab')).toHaveText(['Board'])
  const tab = documents(page).getByRole('tab', { name: 'Board' })
  const name = page.getByRole('textbox', { name: 'File name' })
  await tab.dblclick()
  await expect(name).toBeFocused()
  await name.fill('Actions')
  await name.press('Enter')
  await expect(name).toHaveCount(0)
  await expect(documents(page).getByRole('tab')).toHaveText(['Actions'])
  await expect(documents(ben).getByRole('tab')).toHaveText(['Actions'])
  await expect(people(ben).getByRole('listitem')).toHaveCount(2)
  // The keyboard: F2 opens the field, and Esc keeps the old name.
  await documents(page).getByRole('tab', { name: 'Actions' }).focus()
  await page.keyboard.press('F2')
  await name.fill('Other')
  await name.press('Escape')
  await expect(documents(page).getByRole('tab')).toHaveText(['Actions'])
  await ben.context().close()
})

test('the comments of a doc open at the side, with room at their edges', async ({ page }) => {
  await workspace(page)
  await start(page, 'Doc')
  const comments = pane(page).getByRole('complementary', { name: /^Comments of/ })
  await expect(comments).toHaveCount(0)
  await pane(page).getByRole('button', { name: 'Comment', exact: true }).click()
  const side = await box(comments)
  const hint = await box(comments.getByText('No comments'))
  expect(side.width).toBeCloseTo(300, 0)
  expect(hint.x - side.x).toBeGreaterThanOrEqual(16)
  expect(hint.y - side.y).toBeGreaterThanOrEqual(16)
  await shot(page, 'doc-comments')
})

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true })

  test('the tabs and the row are in the screen, and a finger hits Share', async ({ page }) => {
    await workspace(page)
    for (const kind of ['Doc', 'Board', 'Whiteboard']) {
      await start(page, kind)
      const share = await box(row(page).getByRole('button', { name: 'Share' }))
      expect(share.height, kind).toBeGreaterThanOrEqual(44)
      expect(share.x + share.width, kind).toBeLessThanOrEqual(390)
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
        390,
      )
      // The tools are on one row: they scroll at the side.
      const tools = pane(page).locator(':is(.demo-window-tools, .doc-tools, .inlay-map-toolbar)')
      if (await tools.count()) expect((await box(tools)).height, kind).toBeLessThanOrEqual(52)
      // No tool is on an other one.
      const places = await tools.getByRole('button').evaluateAll(all =>
        all
          .map(one => one.getBoundingClientRect())
          .filter(({ width }) => width > 0)
          .map(({ left, right }) => ({ left, right }))
          .sort((a, b) => a.left - b.left),
      )
      for (const [index, place] of places.entries())
        if (index > 0) expect(place.left, kind).toBeGreaterThanOrEqual(places[index - 1]!.right - 1)
      await shot(page, `phone-${kind.toLowerCase()}`)
    }
  })

  test('the comments of a doc are closed, and open from a control as a sheet', async ({ page }) => {
    await workspace(page)
    await start(page, 'Doc')
    const comments = pane(page).getByRole('complementary', { name: /^Comments of/ })
    await expect(comments).toHaveCount(0)
    // The page of the text has the whole pane below the row.
    const text = await box(pane(page).locator('.demo-docs-page'))
    const all = await box(pane(page))
    expect(text.y + text.height).toBeCloseTo(all.y + all.height, 0)
    expect(text.height).toBeCloseTo(all.height - 48, 0)

    const open = pane(page).getByRole('button', { name: 'Comment', exact: true })
    const control = await box(open)
    expect(control.x).toBeGreaterThanOrEqual(0)
    expect(control.x + control.width).toBeLessThanOrEqual(
      (await box(row(page).getByRole('button', { name: 'Share' }))).x,
    )
    expect(control.height).toBeGreaterThanOrEqual(44)
    await open.tap()
    // The words have room at both sides of the sheet.
    const hint = await box(comments.getByText('No comments'))
    expect(hint.x).toBeGreaterThanOrEqual(16)
    await shot(page, 'phone-doc-comments')
    await comments.getByRole('button', { name: 'Close the comments' }).tap()
    await expect(comments).toHaveCount(0)
  })
})
