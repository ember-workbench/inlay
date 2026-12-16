// The meet page in a real browser: a fake camera, a relay in memory, and a real call between two
// browsers. Each test has its own room.
import { expect, test } from '@playwright/test'
import type { Browser, Locator, Page } from '@playwright/test'

const RELAY = 'ws://localhost:5196'

const call = (page: Page) => page.locator('[data-test-inlay-meeting-call]')
const tiles = (page: Page) => page.locator('[data-test-inlay-meeting-tile]')
const panel = (page: Page) => page.locator('[data-test-inlay-meeting-panel]')
const layout = (page: Page) => page.locator('[data-test-meet-layout]')
const control = (page: Page, name: string) =>
  page.getByRole('group', { name: 'Meeting controls' }).getByRole('button', { name, exact: true })
const mode = (page: Page, name: string) => page.getByRole('tab', { name, exact: true })

/** Starts a new room and gives its link. */
async function startRoom(page: Page): Promise<string> {
  await page.goto(`/meet?relay=${RELAY}`)
  await page.getByRole('button', { name: 'Start a room' }).click()
  // The join screen shows the id of the meeting only. The link of the page is the link to send.
  await expect(page.getByLabel('Meeting ID')).toHaveValue(/^[a-z0-9-]{36}$/)
  await expect(page.getByRole('button', { name: 'Copy link' })).toBeVisible()
  return page.url()
}

/** Checks the camera and joins the call as `name`. */
async function join(page: Page, name: string): Promise<void> {
  await expect(page.locator('[data-test-inlay-meeting-preview]')).toBeVisible()
  await page.getByLabel('Your name').fill(name)
  await page.getByRole('button', { name: 'Join now' }).click()
  await expect(call(page)).toHaveAttribute('data-state', 'connected')
}

/** A second person in a browser of their own. */
async function person(browser: Browser, link: string, name: string): Promise<Page> {
  const context = await browser.newContext()
  const page = await context.newPage()
  await page.goto(link)
  await join(page, name)
  return page
}

/** Saves a picture of the page with the results of the test, to compare with the artboards. */
const shot = (page: Page, name: string) =>
  page.screenshot({ path: test.info().outputPath(`${name}.png`) })

const box = async (locator: Locator) => {
  const found = await locator.boundingBox()
  if (!found) throw new Error('The element has no box.')
  return found
}

test('a person starts a room, checks the camera and joins the call', async ({ page }) => {
  await startRoom(page)
  await join(page, 'Ada')

  await expect(tiles(page)).toHaveCount(1)
  await expect(tiles(page).first().locator('video')).toBeVisible()
  await expect(page.locator('[data-test-meet-people]')).toHaveText('1 of 4 people')
  for (const name of [
    'Mute microphone',
    'Turn off camera',
    'Share screen',
    'Raise hand',
    'React',
    'Chat',
    'Leave',
  ])
    await expect(control(page, name)).toBeVisible()
})

test('the grid follows the artboard: the tiles fill the page above a bar of controls', async ({
  page,
}) => {
  await startRoom(page)
  await join(page, 'Ada')

  const tile = await box(tiles(page).first())
  const bar = await box(page.getByRole('group', { name: 'Meeting controls' }))
  // The tile has the width of the page, and the bar is at the end of the window.
  expect(tile.width).toBeGreaterThan(1300)
  expect(tile.height).toBeGreaterThan(600)
  expect(bar.y + bar.height).toBeCloseTo(900, 0)
  expect(tile.y + tile.height).toBeLessThanOrEqual(bar.y + 1)
  // A control is a square with an icon. The leave control has its name.
  const mute = await box(control(page, 'Mute microphone'))
  expect(mute.width).toBeCloseTo(56, 0)
  expect(mute.height).toBeCloseTo(56, 0)
  await shot(page, 'grid')
})

test('two people are in one call and send messages', async ({ page, browser }) => {
  const link = await startRoom(page)
  await join(page, 'Ada')
  const ben = await person(browser, link, 'Ben')

  await expect(tiles(page)).toHaveCount(2)
  await expect(tiles(ben)).toHaveCount(2)
  await expect(page.locator('[data-test-meet-people]')).toHaveText('2 of 4 people')

  await control(page, 'Chat').click()
  await panel(page).getByPlaceholder('Write a message').fill('Hello Ben')
  await panel(page).getByRole('button', { name: 'Send' }).click()

  await control(ben, 'Chat').click()
  const message = panel(ben).locator('[data-test-inlay-meeting-chat-message]')
  await expect(message).toHaveCount(1)
  await expect(message.locator('[data-test-inlay-meeting-chat-name]')).toHaveText('Ada')
  await expect(message.locator('[data-test-inlay-meeting-chat-text]')).toHaveText('Hello Ben')
  // The own message of a person has the name "You".
  await expect(panel(page).locator('[data-test-inlay-meeting-chat-name]')).toHaveText('You')
  await shot(page, 'grid-chat')
  await mode(ben, 'Stage').click()
  await shot(ben, 'stage-two-people')
})

test('a raised hand and a reaction show on the tile of the person, in each mode', async ({
  page,
  browser,
}) => {
  const link = await startRoom(page)
  await join(page, 'Ada')
  const ben = await person(browser, link, 'Ben')
  const adaAtBen = ben.getByRole('figure', { name: 'Ada' })

  await control(page, 'Raise hand').click()
  await expect(control(page, 'Raise hand')).toHaveAttribute('aria-pressed', 'true')
  await expect(adaAtBen.getByRole('img', { name: 'Hand raised' })).toBeVisible()

  await control(page, 'React').click()
  // The reactions are a bar above the controls. A reaction goes up the screen of each person.
  await page
    .getByRole('toolbar', { name: 'Reactions' })
    .getByRole('button', { name: 'Thumbs up' })
    .click()
  await expect(ben.locator('[data-test-meet-float]')).toContainText('Ada')
  await expect(page.locator('[data-test-meet-float]')).toContainText('You')
  await expect(adaAtBen.getByRole('img', { name: 'Thumbs up' })).toBeVisible()
  await shot(ben, 'grid-hand')

  // The hand control is in each mode, and it keeps its state.
  for (const name of ['Stage', 'Workspace', 'Grid']) {
    await mode(page, name).click()
    await expect(control(page, 'Raise hand')).toHaveAttribute('aria-pressed', 'true')
    await expect(control(page, 'React')).toBeVisible()
  }

  // The panel of the stage has the hands in a tab, with their number.
  await mode(ben, 'Stage').click()
  await panel(ben).getByRole('tab', { name: 'Hands 1' }).click()
  await expect(panel(ben).locator('[data-test-inlay-meeting-hand]')).toHaveText('Ada')

  await control(page, 'Raise hand').click()
  await expect(adaAtBen.getByRole('img', { name: 'Hand raised' })).toHaveCount(0)
})

test('the stage follows the artboard: the panel is at the side, above a bar with names', async ({
  page,
}) => {
  await startRoom(page)
  await join(page, 'Ada')
  await mode(page, 'Stage').click()
  await expect(layout(page)).toHaveAttribute('data-state', 'stage')

  const side = await box(page.locator('.meet-panel'))
  const bar = await box(page.getByRole('group', { name: 'Meeting controls' }))
  const tile = await box(tiles(page).first())
  expect(side.x + side.width).toBeCloseTo(1440, 0)
  expect(side.width).toBeLessThanOrEqual(420)
  expect(Math.abs(side.y + side.height - bar.y)).toBeLessThan(4)
  expect(tile.x + tile.width).toBeLessThanOrEqual(side.x)
  expect(bar.width).toBeCloseTo(1440, 0)
  // Each control of the stage shows a short name.
  await expect(control(page, 'Mute microphone')).toHaveText('Mute')
  await expect(control(page, 'Raise hand')).toHaveText('Hand')
  // The icons are the same in each mode: Leave shows its icon here as in the rail of the workspace,
  // and the two copy controls of the page use one icon.
  await expect(control(page, 'Leave').locator('svg')).toBeVisible()
  const copyIcon = (await page.locator('.meet-copy svg').innerHTML()).replace(/\s+/g, ' ')
  expect(copyIcon).toContain('<rect')

  // The tabs of the panel are in one row, and the message field is at the end of the panel.
  const tabs = panel(page).getByRole('tab')
  await expect(tabs).toHaveCount(4)
  const first = await box(tabs.first())
  const last = await box(tabs.last())
  expect(last.y).toBeCloseTo(first.y, 0)
  const field = await box(panel(page).getByPlaceholder('Write a message'))
  expect(field.y + field.height).toBeGreaterThan(bar.y - 40)
  await shot(page, 'stage')
})

test('the workspace starts each type of document', async ({ page }) => {
  await startRoom(page)
  await join(page, 'Ada')
  await mode(page, 'Workspace').click()
  await expect(layout(page)).toHaveAttribute('data-state', 'workspace')

  // The controls are a rail at the start of the page, as on the artboard.
  const rail = await box(page.getByRole('group', { name: 'Meeting controls' }))
  expect(rail.x).toBeCloseTo(0, 0)
  expect(rail.width).toBeCloseTo(72, 0)

  const documents = page.getByRole('tablist', { name: 'Documents of the meeting' })
  for (const [kind, title] of [
    ['board', 'Board'],
    ['slides', 'Slides'],
    ['sheet', 'Sheet'],
    ['outline', 'Outline'],
    ['whiteboard', 'Whiteboard'],
    ['code', 'Code'],
    ['map', 'Map'],
    ['poll', 'Poll'],
    ['form', 'Form'],
  ] as const) {
    // With no document, the start menu is on the page. After that, it is behind a control.
    if (kind !== 'board') await page.getByRole('button', { name: 'New document' }).click()
    else await shot(page, 'workspace-start')
    await page.getByRole('button', { name: `New ${kind}`, exact: true }).click()
    await expect(page.locator(`[data-test-meet-document][data-kind="${kind}"]`)).toBeVisible()
    await expect(
      documents.getByRole('tab', { name: title, exact: true, selected: true }),
    ).toBeVisible()
  }
  await expect(documents.getByRole('tab')).toHaveCount(9)
  await page.getByRole('button', { name: 'New document' }).click()
  await shot(page, 'workspace-menu')
  await page.keyboard.press('Escape')

  // A tab opens its document again.
  await documents.getByRole('tab', { name: 'Board', exact: true }).click()
  await expect(page.locator('[data-test-meet-document][data-kind="board"]')).toBeVisible()
  await shot(page, 'workspace-board')
})

test('a person leaves the call and joins again', async ({ page }) => {
  await startRoom(page)
  await join(page, 'Ada')
  await control(page, 'Leave').click()

  await expect(page.getByText('You left the meeting')).toBeVisible()
  await expect(call(page)).toHaveCount(0)
  await page.getByRole('button', { name: 'Join again' }).click()
  await join(page, 'Ada')
  await expect(tiles(page)).toHaveCount(1)
})

// The phone layouts (the "Phone" artboards): one column, the modes below the header, the controls
// in a bar at the end, and the panel between the people and the bar.
test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true })

  const bar = (page: Page) => page.getByRole('group', { name: 'Meeting controls' })
  const noSideScroll = async (page: Page) =>
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)

  test('the join screen fits the screen', async ({ page }) => {
    await startRoom(page)
    await expect(page.locator('[data-test-inlay-meeting-preview]')).toBeVisible()
    await noSideScroll(page)
    const joinNow = await box(page.getByRole('button', { name: 'Join now' }))
    expect(joinNow.y + joinNow.height).toBeLessThanOrEqual(844)
    expect(joinNow.height).toBeGreaterThanOrEqual(44)
    await shot(page, 'phone-join')
  })

  test('the grid has the modes below the header and the controls in a bar at the end', async ({
    page,
  }) => {
    await startRoom(page)
    await join(page, 'Ada')
    await noSideScroll(page)

    // The header has one row: the count of people and the copy control are in it.
    const header = await box(page.getByRole('banner'))
    const copy = await box(page.getByRole('button', { name: 'Copy link' }))
    expect(header.height).toBeLessThanOrEqual(60)
    expect(copy.y).toBeGreaterThanOrEqual(header.y)
    expect(copy.y + copy.height).toBeLessThanOrEqual(header.y + header.height)
    await expect(page.locator('[data-test-meet-people]')).toContainText('of 4')
    await expect(page.locator('[data-test-meet-people] .meet-wide')).toBeHidden()

    // The modes are one row below the header, as wide as the page.
    const modes = await box(page.getByRole('tablist', { name: 'Mode' }))
    expect(modes.y).toBeGreaterThanOrEqual(header.y + header.height)
    expect(modes.width).toBeGreaterThan(340)
    expect(modes.height).toBeLessThanOrEqual(48)

    // The controls are one row at the end of the screen. A finger can hit each one.
    const controls = bar(page).getByRole('button')
    const group = await box(bar(page))
    expect(group.y + group.height).toBeCloseTo(844, 0)
    const boxes = await Promise.all((await controls.all()).map(box))
    expect(boxes.length).toBeGreaterThanOrEqual(5)
    for (const control of boxes) {
      expect(control.width).toBeGreaterThanOrEqual(44)
      expect(control.height).toBeGreaterThanOrEqual(44)
      expect(Math.abs(control.y - boxes[0]!.y)).toBeLessThan(2)
      expect(control.x + control.width).toBeLessThanOrEqual(390)
    }

    // The tile fills the space between the modes and the bar.
    const tile = await box(tiles(page).first())
    expect(tile.y).toBeGreaterThanOrEqual(modes.y + modes.height)
    expect(tile.y + tile.height).toBeLessThanOrEqual(group.y + 1)
    expect(tile.height).toBeGreaterThan(500)
    await shot(page, 'phone-grid')
  })

  test('the reactions bar has a row of its own, above the controls', async ({ page }) => {
    await startRoom(page)
    await join(page, 'Ada')
    await control(page, 'React').click()
    const reactions = await box(page.getByRole('toolbar', { name: 'Reactions' }))
    const tile = await box(tiles(page).first())
    const group = await box(bar(page))
    expect(reactions.y).toBeGreaterThanOrEqual(tile.y + tile.height - 1)
    expect(reactions.y + reactions.height).toBeLessThanOrEqual(group.y + 1)
    expect(reactions.x).toBeGreaterThanOrEqual(0)
    expect(reactions.x + reactions.width).toBeLessThanOrEqual(390)
    await shot(page, 'phone-reactions')
  })

  test('in each mode the Chat control opens the panel between the people and the bar', async ({
    page,
  }) => {
    await startRoom(page)
    await join(page, 'Ada')
    for (const name of ['Grid', 'Stage', 'Workspace']) {
      await mode(page, name).click()
      await expect(panel(page)).toHaveCount(0)
      await control(page, 'Chat').click()
      await expect(panel(page)).toBeVisible()
      const side = await box(page.locator('.meet-panel'))
      const tile = await box(tiles(page).first())
      const group = await box(bar(page))
      expect(side.width).toBeCloseTo(390, 0)
      expect(side.y).toBeGreaterThanOrEqual(tile.y + tile.height - 1)
      expect(Math.abs(side.y + side.height - group.y)).toBeLessThan(4)
      expect(side.height).toBeGreaterThan(300)
      await expect(panel(page).getByPlaceholder('Write a message')).toBeVisible()
      // The Chat control is light while the panel is open, as each control that is on.
      await expect(control(page, 'Chat')).toHaveAttribute('aria-pressed', 'true')
      const light = await control(page, 'Mute microphone').evaluate(
        element => getComputedStyle(element).color,
      )
      await expect(control(page, 'Chat')).toHaveCSS('background-color', light)
      await shot(page, `phone-${name.toLowerCase()}-panel`)
      // The same control closes the panel.
      await control(page, 'Chat').click()
      await expect(panel(page)).toHaveCount(0)
    }
  })

  test('the stage has the large tile above the bar', async ({ page }) => {
    await startRoom(page)
    await join(page, 'Ada')
    await mode(page, 'Stage').click()
    const tile = await box(tiles(page).first())
    const group = await box(bar(page))
    expect(tile.width).toBeGreaterThan(340)
    expect(tile.height).toBeGreaterThan(450)
    expect(tile.y + tile.height).toBeLessThanOrEqual(group.y + 1)
    await shot(page, 'phone-stage')
  })

  test('the workspace has the people in a strip, the start menu in two columns, and a document', async ({
    page,
  }) => {
    await startRoom(page)
    await join(page, 'Ada')
    await mode(page, 'Workspace').click()
    await noSideScroll(page)
    const tile = await box(tiles(page).first())
    expect(tile.height).toBeLessThanOrEqual(72)
    expect(tile.height).toBeGreaterThanOrEqual(48)
    expect(tile.width).toBeLessThanOrEqual(100)

    const kinds = page.getByRole('button', { name: /^New / })
    await expect(kinds).toHaveCount(9)
    const first = await box(kinds.nth(0))
    const second = await box(kinds.nth(1))
    const third = await box(kinds.nth(2))
    expect(second.y).toBeCloseTo(first.y, 0)
    expect(third.y).toBeGreaterThan(first.y + first.height - 1)
    const last = await box(kinds.nth(8))
    const group = await box(bar(page))
    expect(last.y + last.height).toBeLessThanOrEqual(group.y)
    await shot(page, 'phone-workspace-start')

    await kinds.nth(0).click()
    const document = page.locator('[data-test-meet-document]')
    await expect(document).toBeVisible()
    const shown = await box(document)
    expect(shown.y).toBeGreaterThan(tile.y + tile.height)
    expect(shown.y + shown.height).toBeLessThanOrEqual(group.y + 1)
    await noSideScroll(page)
    await shot(page, 'phone-workspace-board')
  })

  test('two people in the grid are one above the other', async ({ page, browser }) => {
    const link = await startRoom(page)
    await join(page, 'Ada')
    const other = await person(browser, link, 'Ben')
    await expect(tiles(page)).toHaveCount(2)
    const first = await box(tiles(page).nth(0))
    const second = await box(tiles(page).nth(1))
    expect(second.y).toBeGreaterThanOrEqual(first.y + first.height)
    expect(first.width).toBeGreaterThan(340)
    await shot(page, 'phone-two-people')
    await other.context().close()
  })
})
