// The routes of the meet page in a real browser. Each place of the page has a URL. Back and Forward
// go through the places, and the call stays connected.
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { answerForMapService } from './map-service'
import { failOnPageErrors } from './page-errors'

failOnPageErrors()
test.beforeEach(async ({ context }) => {
  await answerForMapService(context)
})
// The tests of a worker share one browser, and its camera has one size. A second person who stays
// in a call keeps that size for the next test. So each test closes the other contexts.
test.afterEach(async ({ browser, context }) => {
  for (const other of browser.contexts()) if (other !== context) await other.close()
})

const RELAY = `ws://localhost:${process.env['MEET_RELAY_PORT'] ?? 5196}`
const CODE = '[a-z]{3}-[a-z]{4}-[a-z]{3}'

const call = (page: Page) => page.locator('[data-test-inlay-meeting-call]')
const layout = (page: Page) => page.locator('[data-test-meet-layout]')
const panel = (page: Page) => page.locator('[data-test-inlay-meeting-panel]')
const mode = (page: Page, name: string) => page.getByRole('tab', { name, exact: true })
const documents = (page: Page) => page.getByRole('tablist', { name: 'Documents of the meeting' })
const path = (page: Page) => new URL(page.url()).pathname
const param = (page: Page, name: string) => new URL(page.url()).searchParams.get(name)

async function startRoom(page: Page): Promise<void> {
  await page.goto(`/meet?relay=${RELAY}`)
  await page.getByRole('button', { name: 'Start now' }).click()
  await expect(page).toHaveURL(new RegExp(`/${CODE}\\?`))
}

async function join(page: Page, name = 'Ana'): Promise<void> {
  await expect(page.locator('[data-test-inlay-meeting-preview]')).toBeVisible()
  await page.getByLabel('Your name').fill(name)
  await page.getByRole('button', { name: /^Join/ }).click()
  await expect(call(page)).toHaveAttribute('data-state', 'connected')
}

/** Marks the element of the call. A new page of the call has no mark. */
const mark = (page: Page) =>
  call(page).evaluate(element => element.setAttribute('data-mark', 'one'))

async function sameCall(page: Page): Promise<void> {
  await expect(call(page)).toHaveAttribute('data-mark', 'one')
  await expect(call(page)).toHaveAttribute('data-state', 'connected')
}

async function start(page: Page, kind: string): Promise<string> {
  const more = page.getByRole('button', { name: 'New document' })
  const menu = await more.isVisible()
  if (menu) await more.click()
  await page.getByRole('button', { name: `New ${kind.toLowerCase()}`, exact: true }).click()
  await expect(documents(page).getByRole('tab', { selected: true })).toContainText(kind)
  await expect(page).toHaveURL(new RegExp(`/${CODE}/workspace/d-[0-9a-f]+\\?`))
  // The menu gives the focus back when it is gone, and that closes a menu that opened before.
  if (menu) await expect(more).toBeFocused()
  return path(page)
}

test('Back and Forward go through the modes, and the call stays', async ({ page }) => {
  await startRoom(page)
  await join(page)
  await mark(page)
  const grid = path(page)
  await mode(page, 'Stage').click()
  await expect.poll(() => path(page)).toBe(`${grid}/stage`)
  await mode(page, 'Workspace').click()
  await expect.poll(() => path(page)).toBe(`${grid}/workspace`)

  await page.goBack()
  await expect(layout(page)).toHaveAttribute('data-state', 'stage')
  expect(path(page)).toBe(`${grid}/stage`)
  await page.goBack()
  await expect(layout(page)).toHaveAttribute('data-state', 'grid')
  expect(path(page)).toBe(grid)
  await page.goForward()
  await expect(layout(page)).toHaveAttribute('data-state', 'stage')
  await sameCall(page)
  // The page reads its relay from the query, so each place keeps it.
  expect(param(page, 'relay')).toBe(RELAY)
})

test('Back and Forward go through the documents', async ({ page }) => {
  await startRoom(page)
  await join(page)
  await mark(page)
  await mode(page, 'Workspace').click()
  const board = await start(page, 'Board')
  const outline = await start(page, 'Outline')
  expect(outline).not.toBe(board)

  await page.goBack()
  await expect(documents(page).getByRole('tab', { selected: true })).toContainText('Board')
  expect(path(page)).toBe(board)
  await page.goForward()
  await expect(documents(page).getByRole('tab', { selected: true })).toContainText('Outline')
  expect(path(page)).toBe(outline)
  await page.goBack()
  await page.goBack()
  await expect(layout(page)).toHaveAttribute('data-state', 'grid')
  await sameCall(page)
})

test('a link opens its document and its tab of the panel after the join', async ({
  page,
  browser,
}) => {
  await startRoom(page)
  await join(page)
  await mode(page, 'Workspace').click()
  await start(page, 'Board')
  await start(page, 'Outline')
  await documents(page).getByRole('tab', { name: 'Board' }).click()
  await panel(page).getByRole('tab', { name: 'Transcript' }).click()
  await expect.poll(() => param(page, 'panel')).toBe('transcript')
  const link = page.url()

  const ben = await (await browser.newContext()).newPage()
  await ben.goto(link)
  await join(ben, 'Ben')
  await expect(documents(ben).getByRole('tab', { selected: true })).toContainText('Board')
  await expect(panel(ben)).toHaveAttribute('data-state', 'transcript')
  expect(ben.url()).toBe(link)
  // The link shows the transcript. It does not start it.
  await expect(ben.locator('[data-test-inlay-meeting-transcript-notice]')).toHaveCount(0)
})

test('panel=closed keeps the panel closed, and a tab of the panel adds no history', async ({
  page,
}) => {
  await startRoom(page)
  await join(page)
  await mode(page, 'Stage').click()
  await expect(panel(page)).toBeVisible()
  expect(param(page, 'panel')).toBeNull()
  await panel(page).getByRole('tab', { name: 'Agenda' }).click()
  await expect.poll(() => param(page, 'panel')).toBe('agenda')
  await page.getByRole('button', { name: 'Panel', exact: true }).click()
  await expect.poll(() => param(page, 'panel')).toBe('closed')

  await page.reload()
  await join(page)
  await expect(layout(page)).toHaveAttribute('data-state', 'stage')
  await expect(panel(page)).toHaveCount(0)
  await page.goBack()
  await expect(layout(page)).toHaveAttribute('data-state', 'grid')
})

test('Back changes the tab of the open panel', async ({ page }) => {
  await startRoom(page)
  await join(page)
  await mode(page, 'Stage').click()
  await panel(page).getByRole('tab', { name: 'Agenda' }).click()
  await expect.poll(() => param(page, 'panel')).toBe('agenda')
  await mode(page, 'Workspace').click()
  await panel(page).getByRole('tab', { name: 'Transcript' }).click()
  await expect.poll(() => param(page, 'panel')).toBe('transcript')
  await page.goBack()
  await expect(layout(page)).toHaveAttribute('data-state', 'stage')
  await expect(panel(page)).toHaveAttribute('data-state', 'agenda')
})

test('on a phone, Back closes the sheet of the panel', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await startRoom(page)
  await join(page)
  await mark(page)
  const grid = path(page)
  await page.getByRole('button', { name: 'Chat', exact: true }).click()
  await expect.poll(() => param(page, 'panel')).toBe('chat')
  await page.goBack()
  await expect(panel(page)).toHaveCount(0)
  expect(path(page)).toBe(grid)
  // The control that closes the sheet takes its entry away, so the next Back leaves the stage.
  await mode(page, 'Stage').click()
  await expect.poll(() => path(page)).toBe(`${grid}/stage`)
  await page.getByRole('button', { name: 'Chat', exact: true }).click()
  await expect.poll(() => param(page, 'panel')).toBe('chat')
  await page.getByRole('button', { name: 'Close the panel' }).click()
  await expect.poll(() => param(page, 'panel')).toBeNull()
  await page.goBack()
  await expect(layout(page)).toHaveAttribute('data-state', 'grid')
  await sameCall(page)
})

test('Back from a room goes to the start and stops the call, and Forward opens the room', async ({
  page,
}) => {
  await startRoom(page)
  const room = path(page)
  await join(page)
  await page.goBack()
  await expect(page.getByRole('button', { name: 'Start now' })).toBeVisible()
  await expect(call(page)).toHaveCount(0)
  expect(path(page)).toBe('/meet')
  expect(param(page, 'room')).toBeNull()
  await page.goForward()
  await expect(page.locator('[data-test-inlay-meeting-preview]')).toBeVisible()
  expect(path(page)).toBe(room)
})

test('the setup page has a URL, and Back and Forward keep its draft', async ({ page }) => {
  await page.goto(`/meet?relay=${RELAY}`)
  await page.getByRole('button', { name: 'Plan one' }).click()
  await expect.poll(() => path(page)).toBe('/meet/new')
  await page.getByRole('button', { name: 'By hand' }).click()
  await page.getByLabel('Name', { exact: true }).fill('Board review')
  await page.goBack()
  await expect(page.getByRole('button', { name: 'Start now' })).toBeVisible()
  await page.goForward()
  await page.getByRole('button', { name: 'By hand' }).click()
  await expect(page.getByLabel('Name', { exact: true })).toHaveValue('Board review')
  await page.goto(`/meet/new?relay=${RELAY}`)
  await expect(page.locator('[data-test-meet-setup]')).toBeVisible()
})

test('an old link with the room and the mode in the hash goes to its route', async ({ page }) => {
  const room = '3f0c2a4e-1b5d-4c6f-8a7b-9d0e1f2a3b4c'
  await page.goto(`/meet?relay=${RELAY}#room=${room}&mode=stage`)
  await expect(page).toHaveURL(new RegExp(`/${CODE}/stage\\?`))
  expect(new URL(page.url()).hash).toBe('')
  await join(page)
  await expect(layout(page)).toHaveAttribute('data-state', 'stage')
  const code = path(page).split('/')[1]
  await page.goto('about:blank')
  await page.goto(`/${code}?relay=${RELAY}#mode=workspace`)
  await expect.poll(() => path(page)).toBe(`/${code}/workspace`)
})

test('Back on the stage of a presenter gives the place that comes after the stage', async ({
  page,
  browser,
}) => {
  await startRoom(page)
  const link = page.url()
  await join(page)
  await mode(page, 'Workspace').click()
  await start(page, 'Board')
  const ben = await (await browser.newContext()).newPage()
  await ben.goto(link)
  await join(ben, 'Ben')
  const grid = path(ben)
  await mode(ben, 'Stage').click()
  await expect.poll(() => path(ben)).toBe(`${grid}/stage`)
  await page.getByRole('button', { name: 'Present', exact: true }).click()
  await page.locator('[data-test-meet-present-row]').click()
  await expect(ben.locator('[data-test-meet-stage-title]')).toBeVisible()
  // The stage is not a place of Ben, so the address stays.
  expect(path(ben)).toBe(`${grid}/stage`)
  await ben.goBack()
  await expect(ben.locator('[data-test-meet-stage-title]')).toBeVisible()
  await page.getByRole('button', { name: 'Stop presenting' }).first().click()
  await expect(layout(ben)).toHaveAttribute('data-state', 'grid')
  expect(path(ben)).toBe(grid)
})

test('a direct load of the setup page adds no history, in a dark browser', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' })
  await page.goto(`/meet/new?relay=${RELAY}`)
  const before = await page.evaluate(() => history.length)
  await expect(page.getByRole('button', { name: 'By hand' })).toBeVisible()
  await expect.poll(() => path(page)).toBe('/meet/new')
  expect(await page.evaluate(() => history.length)).toBe(before)
})

const phone = { width: 390, height: 844 }
const wide = { width: 1280, height: 800 }
const chat = (page: Page) => page.getByRole('button', { name: 'Chat', exact: true })
const message = (page: Page) => panel(page).getByPlaceholder('Message')
const stopPresenting = (page: Page) =>
  page.getByRole('button', { name: 'Stop presenting' }).first().click()

async function present(page: Page, title = 'Board'): Promise<void> {
  await page.getByRole('button', { name: 'Present', exact: true }).click()
  await page.locator('[data-test-meet-present-row]').filter({ hasText: title }).click()
}

/** A person in the call, in the grid, with a board in the meeting. */
async function gridWithBoard(page: Page): Promise<string> {
  await startRoom(page)
  await join(page)
  await mark(page)
  const grid = path(page)
  await mode(page, 'Workspace').click()
  await start(page, 'Board')
  await mode(page, 'Grid').click()
  await expect.poll(() => path(page)).toBe(grid)
  // The panel of the workspace is still open. The grid of the test has none.
  await page.getByRole('button', { name: 'Panel', exact: true }).click()
  await expect.poll(() => param(page, 'panel')).toBeNull()
  return grid
}

test('Back after Present goes to the place before it, and the call stays', async ({ page }) => {
  const grid = await gridWithBoard(page)
  await present(page)
  await expect.poll(() => path(page)).toContain(`${grid}/workspace/d-`)
  await page.goBack()
  await expect(layout(page)).toHaveAttribute('data-state', 'grid')
  await sameCall(page)
})

test('on a phone, the presented document shows when the sheet closes', async ({ page }) => {
  await gridWithBoard(page)
  await page.setViewportSize(phone)
  await chat(page).click()
  await expect.poll(() => param(page, 'panel')).toBe('chat')
  await panel(page).getByRole('tab', { name: 'Docs' }).click()
  await panel(page).getByRole('button', { name: 'Present Board' }).click()
  await expect(layout(page)).toHaveAttribute('data-state', 'workspace')
  await page.getByRole('button', { name: 'Close the panel' }).click()
  await expect(panel(page)).toHaveCount(0)
  await expect.poll(() => param(page, 'panel')).toBeNull()
  await expect(layout(page)).toHaveAttribute('data-state', 'workspace')
  await sameCall(page)
})

test('a wider window keeps the panel and the text of a message', async ({ page }) => {
  await page.setViewportSize(phone)
  await startRoom(page)
  await join(page)
  await chat(page).click()
  await expect.poll(() => param(page, 'panel')).toBe('chat')
  await message(page).fill('Not sent yet')
  const before = await page.evaluate(() => history.length)
  await page.setViewportSize(wide)
  await expect(page.getByRole('button', { name: 'Panel', exact: true })).toBeVisible()
  // The old page went back in the history here, and that closed the panel some time later.
  await page.waitForTimeout(500)
  await expect(message(page)).toHaveValue('Not sent yet')
  expect(await page.evaluate(() => history.length)).toBe(before)
})

test('a panel that becomes a sheet gets an entry, so Back closes it', async ({ page }) => {
  await page.setViewportSize(wide)
  await startRoom(page)
  await join(page)
  await mark(page)
  const grid = path(page)
  await page.getByRole('button', { name: 'Panel', exact: true }).click()
  await expect.poll(() => param(page, 'panel')).toBe('chat')
  const before = await page.evaluate(() => history.length)
  await page.setViewportSize(phone)
  await expect.poll(() => page.evaluate(() => history.length)).toBe(before + 1)
  await page.goBack()
  await expect(panel(page)).toHaveCount(0)
  expect(path(page)).toBe(grid)
  await sameCall(page)
})

test('a sheet gets an entry also after the place below an older sheet changed', async ({
  page,
  browser,
}) => {
  await startRoom(page)
  await join(page)
  const ben = await (await browser.newContext({ viewport: phone })).newPage()
  await ben.goto(page.url())
  await join(ben, 'Ben')
  await mark(ben)
  await mode(ben, 'Workspace').click()
  await chat(ben).click()
  await expect.poll(() => param(ben, 'panel')).toBe('chat')
  // The first document of a different person changes the place below the sheet.
  await mode(page, 'Workspace').click()
  const board = await start(page, 'Board')
  await expect.poll(() => path(ben)).toBe(board)
  await chat(ben).click()
  await expect(panel(ben)).toHaveCount(0)
  await ben.setViewportSize(wide)
  await ben.getByRole('button', { name: 'Panel', exact: true }).click()
  await panel(ben).getByRole('tab', { name: 'Agenda' }).click()
  await expect.poll(() => param(ben, 'panel')).toBe('agenda')
  const entries = () => ben.evaluate(() => history.length)
  const before = await entries()
  await ben.setViewportSize(phone)
  await expect.poll(entries).toBe(before + 1)
  await expect(panel(ben)).toBeVisible()
  await ben.goBack()
  await expect(panel(ben)).toHaveCount(0)
  expect(path(ben)).toBe(board)
  await sameCall(ben)
})

test('Back on the join screen also forgets the document of Open again', async ({
  page,
  browser,
}) => {
  const grid = await gridWithBoard(page)
  const ben = await (await browser.newContext()).newPage()
  await ben.goto(page.url())
  await join(ben, 'Ben')
  await present(page)
  await expect(ben.locator('[data-test-meet-stage-title]')).toBeVisible()
  await ben.getByRole('button', { name: 'Leave', exact: true }).click()
  await ben.getByRole('button', { name: /^Open.*Board/ }).click()
  await expect(ben).toHaveURL(/\/workspace\/d-/)
  await ben.goBack()
  await expect.poll(() => path(ben)).toBe(grid)
  await stopPresenting(page)
  await join(ben, 'Ben')
  await expect(layout(ben)).toHaveAttribute('data-state', 'grid')
  expect(path(ben)).toBe(grid)
})

test('on the stage of a presenter, Back closes the sheet of a phone', async ({ page, browser }) => {
  await gridWithBoard(page)
  const ben = await (await browser.newContext({ viewport: phone })).newPage()
  await ben.goto(page.url())
  await join(ben, 'Ben')
  await mark(ben)
  await chat(ben).click()
  await expect.poll(() => param(ben, 'panel')).toBe('chat')
  await present(page)
  await expect(ben.locator('[data-test-meet-stage-title]')).toBeAttached()
  await ben.goBack()
  await expect(panel(ben)).toHaveCount(0)
  await expect(ben.getByText('Ana presents Board.')).toBeAttached()
  await sameCall(ben)
})

test('Back on the stage also changes the panel that comes after the stage', async ({
  page,
  browser,
}) => {
  await gridWithBoard(page)
  const ben = await (await browser.newContext({ viewport: wide })).newPage()
  await ben.goto(page.url())
  await join(ben, 'Ben')
  await mode(ben, 'Stage').click()
  await expect(panel(ben)).toBeVisible()
  await present(page)
  await expect(ben.locator('[data-test-meet-stage-title]')).toBeVisible()
  await ben.goBack()
  await stopPresenting(page)
  await expect(layout(ben)).toHaveAttribute('data-state', 'grid')
  await expect(panel(ben)).toHaveCount(0)
  expect(param(ben, 'panel')).toBeNull()
})

test('the document of a link opens after the stage of a presenter', async ({ page, browser }) => {
  await startRoom(page)
  await join(page)
  await mode(page, 'Workspace').click()
  await start(page, 'Board')
  const outline = await start(page, 'Outline')
  const link = page.url()
  await present(page, 'Board')
  const ben = await (await browser.newContext()).newPage()
  await ben.goto(link)
  await join(ben, 'Ben')
  await expect(ben.locator('[data-test-meet-stage-title]')).toBeVisible()
  await stopPresenting(page)
  await expect(documents(ben).getByRole('tab', { selected: true })).toContainText('Outline')
  expect(path(ben)).toBe(outline)
})

test('a new room does not have the document of the old room in its URL', async ({ page }) => {
  await startRoom(page)
  await join(page)
  await mode(page, 'Workspace').click()
  const old = await start(page, 'Board')
  await page.getByRole('button', { name: 'Leave', exact: true }).click()
  await page.getByRole('button', { name: 'Start a new meeting' }).click()
  await join(page)
  await expect(page).toHaveURL(new RegExp(`/${CODE}/workspace\\?`))
  expect(path(page).split('/')[1]).not.toBe(old.split('/')[1])
})

for (const place of ['/meet', '/meet/new', '/abc-defg-hjk/stage', '/abc-defg-hjk/workspace/d-1'])
  test(`${place} has the light colours before the app starts`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'light' })
    await page.addInitScript(() =>
      document.addEventListener(
        'readystatechange',
        () => ((window as { first?: string }).first ??= document.documentElement.className),
      ),
    )
    await page.goto(`${place}?relay=${RELAY}`)
    expect(await page.evaluate(() => (window as { first?: string }).first)).toContain('light')
  })
