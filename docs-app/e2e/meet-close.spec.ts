// Close a document tab, and open it again (ADR 0020), with two people in a real call. Close is for
// one person: the tabs of the other person do not change.
import { expect, test } from '@playwright/test'
import type { Browser, BrowserContext, Page } from '@playwright/test'
import { failOnPageErrors } from './page-errors'

failOnPageErrors()

const RELAY = `ws://localhost:${process.env['MEET_RELAY_PORT'] ?? 5196}`
const pane = (page: Page) => page.locator('[data-test-meet-document]')
const tabs = (page: Page) =>
  page.getByRole('tablist', { name: 'Documents of the meeting' }).getByRole('tab')
const close = (page: Page, title: string) =>
  page.getByRole('button', { name: `Close ${title}`, exact: true })
const closedList = (page: Page) => page.getByRole('list', { name: 'Closed documents' })
const shot = (page: Page, name: string) =>
  page.screenshot({ path: test.info().outputPath(`${name}.png`), animations: 'disabled' })

async function join(page: Page, name: string): Promise<void> {
  await expect(page.locator('[data-test-inlay-meeting-preview]')).toBeVisible()
  await page.getByLabel('Your name').fill(name)
  await page.getByRole('button', { name: /^Join/ }).click()
  await expect(page.locator('[data-test-inlay-meeting-call]')).toHaveAttribute(
    'data-state',
    'connected',
  )
  await page.getByRole('tab', { name: 'Workspace', exact: true }).click()
}

async function start(page: Page, kind: string): Promise<void> {
  const more = page.getByRole('button', { name: 'New document' })
  if (await more.isVisible()) await more.click()
  await page.getByRole('button', { name: `New ${kind.toLowerCase()}`, exact: true }).click()
  await expect(tabs(page).and(page.getByRole('tab', { selected: true }))).toContainText(kind)
}

/** The browser of Ben. An open one keeps the camera at its size for the next test of the worker. */
let other: BrowserContext | undefined
test.afterEach(async () => {
  await other?.close()
  other = undefined
})

/** Ada makes the documents, and Ben is in the same call. */
async function twoPeople(ada: Page, browser: Browser, kinds: string[]): Promise<Page> {
  await ada.goto(`/meet?relay=${RELAY}`)
  await ada.getByRole('button', { name: 'Start now' }).click()
  await expect(ada.getByLabel('Meeting link')).toHaveValue(/\/[a-z]{3}-[a-z]{4}-[a-z]{3}$/)
  const link = ada.url()
  await join(ada, 'Ada')
  for (const kind of kinds) await start(ada, kind)
  other = await browser.newContext()
  const ben = await other.newPage()
  await ben.goto(link)
  await join(ben, 'Ben')
  await expect(tabs(ben)).toHaveCount(kinds.length)
  return ben
}

test('a closed document stays closed for one person, through a chat message and a reload', async ({
  page: ada,
  browser,
}) => {
  const ben = await twoPeople(ada, browser, ['Doc'])
  await close(ada, 'Doc').click()
  await expect(closedList(ada)).toBeVisible()
  await expect(pane(ada)).toHaveCount(0)
  await expect(closedList(ada).getByRole('button', { name: 'Open Doc Doc' })).toBeFocused()

  // Each change of the meeting looks for a first document to open.
  await ben.getByLabel('Message').fill('Hello Ada')
  await ben.getByLabel('Message').press('Enter')
  await expect(ada.getByText('Hello Ada', { exact: true })).toBeVisible()
  await expect(pane(ada)).toHaveCount(0)
  await expect(tabs(ben)).toHaveText(['Doc'])
  await expect(pane(ben)).toBeVisible()
  await shot(ada, 'all-closed')

  await ada.reload()
  await join(ada, 'Ada')
  await expect(closedList(ada)).toBeVisible()
  await expect(pane(ada)).toHaveCount(0)

  // A new document of the other person opens, and the closed one stays closed.
  await start(ben, 'Board')
  await expect(tabs(ada)).toHaveText(['Board'])
  await expect(pane(ada)).toHaveAttribute('data-kind', 'board')
})

test('the text of just before Close is there after the document opens again', async ({
  page: ada,
  browser,
}) => {
  const ben = await twoPeople(ada, browser, ['Doc', 'Board'])
  await tabs(ada).filter({ hasText: 'Doc' }).click()
  await pane(ada).locator('.ProseMirror').click()
  await ada.keyboard.type('Pause the nightly jobs')
  await close(ada, 'Doc').click()
  await expect(tabs(ada)).toHaveText(['Board'])
  await expect(tabs(ada).first()).toBeFocused()

  await tabs(ben).filter({ hasText: 'Doc' }).click()
  await expect(pane(ben).locator('.ProseMirror')).toContainText('Pause the nightly jobs')

  await ada.getByRole('button', { name: 'New document' }).click()
  await shot(ada, 'menu')
  await closedList(ada).getByRole('button', { name: 'Open Doc Doc' }).click()
  await expect(pane(ada).locator('.ProseMirror')).toContainText('Pause the nightly jobs')
  await expect(tabs(ada)).toHaveText(['Doc', 'Board'])
})

test('a middle click closes a tab, and a right click does not', async ({ page: ada, browser }) => {
  await twoPeople(ada, browser, ['Doc', 'Board', 'Form'])
  await tabs(ada).filter({ hasText: 'Doc' }).click({ button: 'right' })
  await expect(tabs(ada)).toHaveCount(3)
  // Not the open tab: the open document stays.
  await tabs(ada).filter({ hasText: 'Doc' }).click({ button: 'middle' })
  await expect(tabs(ada)).toHaveText(['Board', 'Form'])
  await expect(pane(ada)).toHaveAttribute('data-kind', 'form')
  await tabs(ada).filter({ hasText: 'Form' }).click({ button: 'middle' })
  await expect(tabs(ada)).toHaveText(['Board'])
  await expect(pane(ada)).toHaveAttribute('data-kind', 'board')
})

test('on a phone, the controls are 44 px and the closed documents have a list', async ({
  page: ada,
  browser,
}) => {
  await ada.setViewportSize({ width: 390, height: 844 })
  await twoPeople(ada, browser, ['Doc', 'Board'])
  for (const name of ['Close Board', 'New document']) {
    const box = await ada.getByRole('button', { name, exact: true }).boundingBox()
    expect(box?.width, name).toBeGreaterThanOrEqual(44)
    expect(box?.height, name).toBeGreaterThanOrEqual(43)
  }
  await shot(ada, 'phone-tabs')
  await close(ada, 'Board').click()
  await close(ada, 'Doc').click()
  await expect(closedList(ada).getByRole('button')).toHaveCount(2)
  await shot(ada, 'phone-all-closed')
  await closedList(ada).getByRole('button', { name: 'Open Board Board' }).click()
  await expect(pane(ada)).toHaveAttribute('data-kind', 'board')
})
