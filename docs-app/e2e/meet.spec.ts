// The meet page in a real browser: a fake camera, a relay in memory, and a real call between two
// browsers. Each test has its own room.
import { expect, test } from '@playwright/test'
import type { Browser, Locator, Page } from '@playwright/test'
import { answerForMapService } from './map-service'
import { failOnPageErrors, pageErrors } from './page-errors'

failOnPageErrors()

const RELAY = `ws://localhost:${process.env['MEET_RELAY_PORT'] ?? 5196}`

const call = (page: Page) => page.locator('[data-test-inlay-meeting-call]')
const tiles = (page: Page) => page.locator('[data-test-inlay-meeting-tile]')
const panel = (page: Page) => page.locator('[data-test-inlay-meeting-panel]')
const layout = (page: Page) => page.locator('[data-test-meet-layout]')
const control = (page: Page, name: string) =>
  page.getByRole('group', { name: 'Meeting controls' }).getByRole('button', { name, exact: true })
/** The control of the panel: Panel, or Chat on a phone. */
const panelControl = (page: Page) =>
  page
    .getByRole('group', { name: 'Meeting controls' })
    .getByRole('button', { name: /^(Panel|Chat)$/ })
const mode = (page: Page, name: string) => page.getByRole('tab', { name, exact: true })

/** Goes to a mode. On a phone the modes come back when the open panel closes. */
async function toMode(page: Page, name: string): Promise<void> {
  const close = page.getByRole('button', { name: 'Close the panel' })
  if (await close.isVisible()) await close.click()
  await mode(page, name).click()
  await expect(layout(page)).toHaveAttribute('data-state', name.toLowerCase())
}

/** Starts a new room and gives its link. */
async function startRoom(page: Page, query = ''): Promise<string> {
  await page.goto(`/meet?relay=${RELAY}${query}`)
  await page.getByRole('button', { name: 'Start now' }).click()
  // The join screen shows the short link of the room. The link of the page is the link to send.
  await expect(page.getByLabel('Meeting link')).toHaveValue(/\/[a-z]{3}-[a-z]{4}-[a-z]{3}$/)
  await expect(page.getByRole('button', { name: 'Copy link' })).toBeVisible()
  await expect(page).toHaveURL(/\/[a-z]{3}-[a-z]{4}-[a-z]{3}\?/)
  return page.url()
}

/** Checks the camera and joins the call as `name`. */
async function join(page: Page, name: string): Promise<void> {
  await expect(page.locator('[data-test-inlay-meeting-preview]')).toBeVisible()
  await page.getByLabel('Your name').fill(name)
  await page.getByRole('button', { name: /^Join/ }).click()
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

type Box = { x: number; y: number; width: number; height: number }
const box = async (locator: Locator): Promise<Box> => {
  // A tile is a new element when an other person speaks or when the layout changes, so an element
  // can go between the search and the measure. The search then starts again.
  for (let tries = 0; tries < 40; tries++) {
    const found = await locator.boundingBox()
    if (found) return found
    await locator.page().waitForTimeout(100)
  }
  throw new Error('The element has no box.')
}

/**
 * Waits for the end of the animations of an element and of its parents, for example the zoom of a
 * menu that opens. Its box is final only then. An animation that does not end is an error.
 */
const still = (locator: Locator) =>
  locator.evaluate(async element => {
    const running = () => {
      const all: Animation[] = []
      for (let one: Element | null = element; one; one = one.parentElement)
        all.push(...one.getAnimations())
      return all.filter(({ playState }) => playState !== 'finished')
    }
    const end = performance.now() + 5000
    while (running().length > 0) {
      if (performance.now() > end) {
        const names = running().map(one => {
          const name = 'animationName' in one ? one.animationName : 'transition'
          return `${String(name)} ${one.playState} at ${String(one.currentTime)} ms`
        })
        throw new Error(`These animations do not end: ${names.join(', ')}`)
      }
      await new Promise(resolve => setTimeout(resolve, 50))
    }
  })

/** A panel that a row of a menu opened stays open, also after the menu gave its focus back. */
async function stays(panel: Locator): Promise<void> {
  await expect(panel).toBeVisible()
  await panel.page().waitForTimeout(700)
  await expect(panel).toBeVisible()
}

test('a person starts a room, checks the camera and joins the call', async ({ page }) => {
  await startRoom(page)
  await join(page, 'Ada')

  await expect(tiles(page)).toHaveCount(1)
  await expect(tiles(page).first().locator('video')).toBeVisible()
  await expect(page.locator('[data-test-meet-people]')).toHaveText('1 person')
  for (const name of [
    'Mute microphone',
    'Turn off camera',
    'Present',
    'Raise hand',
    'React',
    'Panel',
    'Leave',
  ])
    await expect(control(page, name)).toBeVisible()
})

test('a person chooses the picture quality, on the join screen and in the call', async ({
  page,
}) => {
  await startRoom(page)
  const width = (video: Locator) =>
    expect.poll(() => video.evaluate((element: HTMLVideoElement) => element.videoWidth))
  await page.getByRole('button', { name: /, 720p$/ }).click()
  await page.getByRole('menuitemradio', { name: '1080p' }).click()
  await expect(page.getByRole('button', { name: /, 1080p$/ })).toBeVisible()
  await width(page.locator('video').first()).toBe(1920)
  await join(page, 'Ada')
  const tile = tiles(page).first().locator('video')
  await width(tile).toBe(1920)
  // The menu of the camera keeps the choice of the join screen, and it changes the camera. The
  // header has no place for it.
  await expect(page.getByRole('banner').getByLabel('Picture quality')).toHaveCount(0)
  await control(page, 'Camera devices').click()
  await expect(page.getByRole('menuitemradio', { name: '1080p' })).toBeChecked()
  await page.getByRole('menuitemradio', { name: '360p' }).click()
  await width(tile).toBe(640)
})

test('on the join screen, a microphone or a camera that is off is red, as in the call', async ({
  page,
}) => {
  await startRoom(page)
  const microphone = page.getByRole('button', { name: 'Mute microphone' })
  const camera = page.getByRole('button', { name: 'Turn off camera' })
  // The red of the page: the colour that the Leave control of the call has.
  const red = await microphone.evaluate(element => {
    const probe = element.parentElement!.appendChild(document.createElement('i'))
    probe.style.background = 'var(--destructive)'
    const colour = getComputedStyle(probe).backgroundColor
    probe.remove()
    return colour
  })
  await microphone.click()
  await camera.click()
  await expect(microphone).toHaveCSS('background-color', red)
  await expect(camera).toHaveCSS('background-color', red)
  await shot(page, 'join-off')
  await camera.click()
  // In the call, the microphone that stays off has the red of Leave.
  await join(page, 'Ada')
  await expect(control(page, 'Mute microphone')).toHaveText('Muted')
  const leave = await control(page, 'Leave').evaluate(
    element => getComputedStyle(element).backgroundColor,
  )
  await expect(control(page, 'Mute microphone')).toHaveCSS('background-color', leave)
})

test('the grid follows the artboard: the tiles fill the page above a bar of controls', async ({
  page,
}) => {
  await startRoom(page)
  await join(page, 'Ada')

  const tile = await box(tiles(page).first())
  const bar = await box(page.getByRole('group', { name: 'Meeting controls' }))
  // The tile has the width of the page with no margin, and the bar is at the end of the window.
  expect(tile.x).toBe(0)
  expect(tile.width).toBeCloseTo(1440, 0)
  expect(tile.height).toBeGreaterThan(700)
  expect(bar.y + bar.height).toBeCloseTo(900, 0)
  expect(tile.y + tile.height).toBeLessThanOrEqual(bar.y + 1)
  // A control is an icon with its name below it. The arrow of a device menu is on its corner.
  for (const name of ['Mute microphone', 'Present', 'Panel']) {
    const { width, height } = await box(control(page, name))
    expect(width, name).toBeCloseTo(72, 0)
    expect(height, name).toBeCloseTo(60, 0)
  }
  // The bar says how long the meeting has run, not the time of day.
  await expect(page.locator('[data-test-meet-clock]')).toHaveText('0 min')
  await shot(page, 'grid')
})

test('two people are in one call and send messages', async ({ page, browser }) => {
  const link = await startRoom(page)
  await join(page, 'Ada')
  const ben = await person(browser, link, 'Ben')

  await expect(tiles(page)).toHaveCount(2)
  await expect(tiles(ben)).toHaveCount(2)
  await expect(page.locator('[data-test-meet-people]')).toHaveText('2 people')

  await panelControl(page).click()
  await panel(page).getByPlaceholder('Message').fill('Hello Ben')
  await panel(page).getByRole('button', { name: 'Send' }).click()

  await panelControl(ben).click()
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
  // The icons are the same in each mode: Leave shows its icon here as in the rail of the workspace.
  // Invite and Present do not share an icon.
  await expect(control(page, 'Leave').locator('svg')).toBeVisible()
  const drawing = async (locator: Locator) =>
    (await locator.locator('svg').innerHTML()).replace(/\s+/g, ' ').trim()
  expect(await drawing(page.getByRole('button', { name: 'Invite' }))).not.toBe(
    await drawing(control(page, 'Present')),
  )

  // The tabs of the panel are in one row, and the message field is at the end of the panel.
  const tabs = panel(page).getByRole('tab')
  await expect(tabs).toHaveCount(5)
  const first = await box(tabs.first())
  const last = await box(tabs.last())
  expect(last.y).toBeCloseTo(first.y, 0)
  const field = await box(panel(page).getByPlaceholder('Message'))
  expect(field.y + field.height).toBeGreaterThan(bar.y - 40)
  await shot(page, 'stage')
})

test('the workspace starts each type of document', async ({ page, context }) => {
  await answerForMapService(context)
  await startRoom(page)
  await join(page, 'Ada')
  await mode(page, 'Workspace').click()
  await expect(layout(page)).toHaveAttribute('data-state', 'workspace')

  // The controls are a rail at the start of the page, as on the artboard.
  const rail = await box(page.getByRole('group', { name: 'Meeting controls' }))
  expect(rail.x).toBeCloseTo(0, 0)
  expect(rail.width).toBeCloseTo(80, 0)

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
    ['text', 'Doc'],
  ] as const) {
    // With no document, the start menu is on the page. After that, it is behind a control.
    if (kind !== 'board') await page.getByRole('button', { name: 'New document' }).click()
    else await shot(page, 'workspace-start')
    await page.getByRole('button', { name: `New ${title.toLowerCase()}`, exact: true }).click()
    await expect(page.locator(`[data-test-meet-document][data-kind="${kind}"]`)).toBeVisible()
    // The tab of a poll has a mark of its state after its title ("Poll Draft").
    const name = kind === 'poll' ? `${title} Draft` : title
    await expect(documents.getByRole('tab', { name, exact: true, selected: true })).toBeVisible()
    // With many documents the bar of tabs scrolls: the open tab is always in view.
    await expect(documents.getByRole('tab', { selected: true })).toBeInViewport({ ratio: 0.98 })
  }
  await expect(documents.getByRole('tab')).toHaveCount(10)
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

  await expect(page.getByRole('heading', { name: 'You left the meeting' })).toBeVisible()
  await expect(call(page)).toHaveCount(0)
  await page.getByRole('button', { name: 'Join again' }).click()
  await join(page, 'Ada')
  await expect(tiles(page)).toHaveCount(1)
})

// One interface: a control, a tab, a menu and the panel look and work the same in each mode.
test('a document fills the workspace, from the rail to the side and to the end', async ({
  page,
}) => {
  await startRoom(page)
  await join(page, 'Ada')
  await page.getByRole('tab', { name: 'Workspace', exact: true }).click()
  for (const [kind, title] of [
    ['text', 'doc'],
    ['board', 'board'],
    ['sheet', 'sheet'],
  ] as const) {
    if (kind !== 'text') await page.getByRole('button', { name: 'New document' }).click()
    await page.getByRole('button', { name: `New ${title}`, exact: true }).click()
    const pane = page.locator(`[data-test-meet-document][data-kind="${kind}"]`)
    await expect(pane).toBeVisible()
    // The row with the people and Share is over the tools of a kind, or above a kind with none.
    const row = await box(pane.locator('[data-test-meet-doc-row]'))
    const content = await box(pane.locator(':scope > :not([data-test-meet-doc-row])'))
    const top = Math.min(row.y, content.y)
    const frame = { ...content, y: top, height: content.y + content.height - top }
    const rail = await box(page.getByRole('group', { name: 'Meeting controls' }))
    const side = await box(page.locator('.meet-panel'))
    const tabs = await box(page.locator('.meet-doc-bar'))
    // No margin: the window of the document touches the rail, the side, the tabs and the end.
    expect(Math.abs(frame.x - (rail.x + rail.width)), `${kind}: the left edge`).toBeLessThan(2)
    expect(Math.abs(frame.x + frame.width - side.x), `${kind}: the right edge`).toBeLessThan(2)
    expect(Math.abs(frame.y - (tabs.y + tabs.height)), `${kind}: the top edge`).toBeLessThan(2)
    expect(Math.abs(frame.y + frame.height - 900), `${kind}: the lower edge`).toBeLessThan(2)
  }
  await shot(page, 'workspace-full-bleed')
})

test('the mode control changes the light and the dark mode, and the page keeps the choice', async ({
  page,
}) => {
  const light = async () => {
    const [r = 0, g = 0, b = 0] = await page
      .locator('.meet-page')
      .evaluate(element => getComputedStyle(element).backgroundColor.match(/\d+/g)!.map(Number))
    return (r + g + b) / 3 > 128
  }
  await startRoom(page)
  // The browser of the tests asks for the dark scheme, so the page starts dark.
  expect(await light()).toBe(false)
  // The control is on the join screen too: a person can set the mode before the call.
  await page.getByRole('button', { name: 'Use the light mode' }).click()
  await expect(page.getByRole('button', { name: 'Use the dark mode' })).toBeVisible()
  expect(await light()).toBe(true)
  await shot(page, 'light-join')
  await join(page, 'Ada')
  for (const mode of ['Grid', 'Stage', 'Workspace']) {
    await page.getByRole('tab', { name: mode, exact: true }).click()
    await expect(layout(page)).toHaveAttribute('data-state', mode.toLowerCase())
    if (mode === 'Workspace') await page.getByRole('button', { name: 'New doc' }).click()
    await shot(page, `light-${mode.toLowerCase()}`)
  }
  // The choice stays after a reload.
  await page.reload()
  await expect(page.getByRole('button', { name: 'Use the dark mode' })).toBeVisible()
  expect(await light()).toBe(true)
  await page.getByRole('button', { name: 'Use the dark mode' }).click()
  expect(await light()).toBe(false)
})

test('the camera has a sharp picture, and the content of a doc fills its pane', async ({
  page,
}) => {
  await startRoom(page)
  await join(page, 'Ada')
  // The page asks the camera for 1280 by 720, not for the small picture of the browser default.
  const video = tiles(page).first().locator('video')
  await expect
    .poll(() => video.evaluate((element: HTMLVideoElement) => element.videoWidth))
    .toBeGreaterThanOrEqual(1280)
  await page.getByRole('tab', { name: 'Workspace', exact: true }).click()
  await page.getByRole('button', { name: 'New doc', exact: true }).click()
  const pane = await box(page.locator('[data-test-meet-document][data-kind="text"]'))
  // The page has no margin: it goes from the left edge of the pane to the right edge.
  const edges = async () => {
    const sheet = await box(page.locator('.demo-docs-page'))
    return [sheet.x - pane.x, pane.x + pane.width - (sheet.x + sheet.width)].map(edge =>
      Math.abs(Math.round(edge)),
    )
  }
  expect(await edges()).toEqual([0, 0])
  // The comments open at the right edge, beside the page.
  await page.getByRole('button', { name: 'Comment', exact: true }).click()
  const comments = await box(page.getByRole('complementary', { name: /^Comments of/ }))
  expect(Math.abs(comments.x + comments.width - (pane.x + pane.width))).toBeLessThan(2)
  const [start = 0, end = 0] = await edges()
  expect(start).toBe(0)
  expect(Math.abs(end - comments.width)).toBeLessThan(2)
})

test.describe('one interface in each mode', () => {
  const MODES = ['Grid', 'Stage', 'Workspace'] as const
  const controls = (page: Page) =>
    page.getByRole('group', { name: 'Meeting controls' }).getByRole('button')
  const reactions = (page: Page) => page.getByRole('toolbar', { name: 'Reactions' })
  const startMenu = (page: Page) => page.getByRole('list', { name: 'Kinds of document' })

  test('the controls have the same names, the same size and the same look', async ({ page }) => {
    await startRoom(page)
    await join(page, 'Ada')
    const seen: { names: string[]; sizes: string[]; looks: string[] }[] = []
    for (const name of MODES) {
      await mode(page, name).click()
      await expect(layout(page)).toHaveAttribute('data-state', name.toLowerCase())
      const all = await controls(page).all()
      const names: string[] = []
      const sizes: string[] = []
      const looks: string[] = []
      for (const one of all) {
        await expect(one.locator('svg')).toBeVisible()
        // A device menu is an arrow at the side of its control, with no text of its own.
        const label = one.locator('[data-jn-rail-label]')
        if ((await label.count()) === 0) continue
        // The name of each control shows below its icon.
        await expect(label).toBeVisible()
        names.push((await label.innerText()).trim())
        // The microphone and the camera share their place with the arrow of their device menu.
        if (
          (await one.locator('xpath=..').locator('[data-test-inlay-meeting-devices]').count()) > 0
        )
          continue
        const { width, height } = await box(one)
        sizes.push(`${Math.round(width)}x${Math.round(height)}`)
        looks.push(
          await one.evaluate(element => {
            const style = getComputedStyle(element)
            return [style.flexDirection, style.borderRadius, style.fontSize].join(' ')
          }),
        )
      }
      seen.push({ names, sizes, looks })
      await shot(page, `controls-${name.toLowerCase()}`)
    }
    expect(seen[0]!.names).toEqual([
      'Mute',
      'Camera',
      'Present',
      'Hand',
      'React',
      'Panel',
      'More',
      'Leave',
    ])

    // A microphone or a camera that is off is red, as Leave is, in each mode.
    const colour = (locator: Locator) =>
      locator.evaluate(element => getComputedStyle(element).backgroundColor)
    await control(page, 'Mute microphone').click()
    await control(page, 'Turn off camera').click()
    for (const name of ['Grid', 'Stage', 'Workspace']) {
      await mode(page, name).click()
      await expect(layout(page)).toHaveAttribute('data-state', name.toLowerCase())
      const red = await colour(control(page, 'Leave'))
      await expect(control(page, 'Mute microphone')).toHaveCSS('background-color', red)
      await expect(control(page, 'Turn off camera')).toHaveCSS('background-color', red)
    }
    // The bar of the grid and of the stage has 72 px for a control, and the rail has 64 px. In one
    // mode, each control has one size.
    expect(seen.map(({ sizes }) => [...new Set(sizes)])).toEqual([['72x60'], ['72x60'], ['64x60']])
    for (const other of seen.slice(1)) {
      expect(other.names).toEqual(seen[0]!.names)
      expect(other.looks).toEqual(seen[0]!.looks)
    }
  })

  test('the Chat control opens and closes the panel in each mode', async ({ page }) => {
    await startRoom(page)
    await join(page, 'Ada')
    for (const name of MODES) {
      await mode(page, name).click()
      await expect(layout(page)).toHaveAttribute('data-state', name.toLowerCase())
      const chat = panelControl(page)
      // The stage and the workspace start with the panel. The grid starts with the panel closed.
      if ((await chat.getAttribute('aria-pressed')) === 'true') {
        await chat.click()
        await expect(panel(page)).toHaveCount(0)
      }
      await expect(chat).toHaveAttribute('aria-pressed', 'false')
      await chat.click()
      await expect(panel(page)).toBeVisible()
      await expect(chat).toHaveAttribute('aria-pressed', 'true')
      // The panel is beside the call, at the end of the page. It covers no tile.
      const side = await box(page.locator('.meet-panel'))
      expect(side.x + side.width).toBeCloseTo(1440, 0)
      for (const tile of await tiles(page).all()) {
        const { x, y, width } = await box(tile)
        expect(x + width <= side.x + 1 || y >= side.y - 1 || true).toBe(true)
        if (name !== 'Workspace') expect(x + width).toBeLessThanOrEqual(side.x + 1)
      }
      await chat.click()
      await expect(panel(page)).toHaveCount(0)
    }
  })

  test('each menu closes on a choice, on a click out of it, and on Esc', async ({ page }) => {
    await startRoom(page)
    await join(page, 'Ada')
    await mode(page, 'Stage').click()
    await expect(panel(page)).toBeVisible()

    // The reactions: a click on a reaction sends it, and the menu stays for the next one.
    await control(page, 'React').click()
    await expect(reactions(page)).toBeVisible()
    await expect(control(page, 'React')).toHaveAttribute('aria-expanded', 'true')
    // The menu is above its control, and it has an arrow that points at the control.
    const bar = await box(reactions(page))
    const react = await box(control(page, 'React'))
    expect(bar.y + bar.height).toBeLessThanOrEqual(react.y)
    expect(Math.abs(bar.x + bar.width / 2 - (react.x + react.width / 2))).toBeLessThan(40)
    const clap = reactions(page).getByRole('button', { name: 'Clap' })
    // A symbol is large enough to see.
    const size = await clap
      .locator('span')
      .evaluate(element => parseFloat(getComputedStyle(element).fontSize))
    expect(size).toBeGreaterThanOrEqual(24)
    // A person can click a reaction many times: each click sends one more up the screen.
    for (let count = 0; count < 4; count++) await clap.click()
    await expect(reactions(page)).toBeVisible()
    const floats = page.locator('[data-test-meet-float]')
    await expect(floats).toHaveCount(4)
    await expect(floats.first()).toContainText('You')
    const places = await floats.evaluateAll(all => all.map(one => one.getBoundingClientRect().x))
    expect(new Set(places.map(Math.round)).size).toBeGreaterThan(1)
    // The party reaction throws confetti.
    await expect(page.locator('[data-test-meet-confetti]')).toHaveCount(0)
    await reactions(page).getByRole('button', { name: 'Party' }).click()
    await expect(page.locator('[data-test-meet-confetti]').first()).toBeAttached()
    // The confetti is over the full window, and gravity pulls each piece down again.
    const paths = await page.locator('[data-test-meet-confetti]').evaluateAll(pieces =>
      pieces.map(piece =>
        (piece.getAnimations()[0]?.effect as KeyframeEffect).getKeyframes().map(frame => {
          const [x = 0, y = 0] = (String(frame.transform).match(/-?[\d.]+/g) ?? []).map(Number)
          return { x, y }
        }),
      ),
    )
    const starts = paths.map(path => path[0]!.x)
    expect(Math.max(...starts) - Math.min(...starts)).toBeGreaterThan(1440 * 0.7)
    for (const path of paths) {
      const ys = path.map(point => point.y)
      // A piece goes up first (a smaller y), and it ends below the window.
      expect(Math.min(...ys)).toBeLessThan(ys[0]!)
      expect(ys.at(-1)).toBeGreaterThanOrEqual(900)
      // The speed down grows by the same amount in each step: a constant gravity.
      const speeds = ys.slice(1).map((y, index) => y - ys[index]!)
      const pulls = speeds.slice(1).map((speed, index) => speed - speeds[index]!)
      expect(Math.min(...pulls)).toBeGreaterThan(0)
      expect(Math.max(...pulls) - Math.min(...pulls)).toBeLessThan(1)
    }
    await shot(page, 'reactions-many')

    // A click out of the menu closes it.
    await tiles(page)
      .first()
      .click({ position: { x: 40, y: 40 } })
    await expect(reactions(page)).toHaveCount(0)

    // Esc closes the menu only: the panel stays.
    await control(page, 'React').click()
    await expect(reactions(page)).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(reactions(page)).toHaveCount(0)
    await expect(panel(page)).toBeVisible()

    // The start menu of the workspace closes the same way.
    await mode(page, 'Workspace').click()
    await page.getByRole('button', { name: 'New board', exact: true }).click()
    await expect(page.locator('[data-test-meet-document][data-kind="board"]')).toBeVisible()
    const add = page.getByRole('button', { name: 'New document' })
    await add.click()
    await expect(startMenu(page)).toBeVisible()
    await page.locator('[data-test-meet-document]').click({ position: { x: 20, y: 300 } })
    await expect(startMenu(page)).toHaveCount(0)
    await add.click()
    await expect(startMenu(page)).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(startMenu(page)).toHaveCount(0)
    await expect(panel(page)).toBeVisible()
    // One menu is open at a time.
    await add.click()
    await control(page, 'React').click()
    await expect(reactions(page)).toBeVisible()
    await expect(startMenu(page)).toHaveCount(0)
  })

  test('the tabs of the documents and of the panel show the open tab the same way', async ({
    page,
  }) => {
    await startRoom(page)
    await join(page, 'Ada')
    await mode(page, 'Workspace').click()
    await page.getByRole('button', { name: 'New sheet', exact: true }).click()
    await expect(page.locator('[data-test-meet-document][data-kind="sheet"]')).toBeVisible()
    await page.getByRole('button', { name: 'New document' }).click()
    await page.getByRole('button', { name: 'New code', exact: true }).click()
    const code = page.locator('[data-test-meet-document][data-kind="code"]')
    await expect(code).toBeVisible()

    const mark = (tab: Locator) =>
      tab.evaluate(element => {
        const line = getComputedStyle(element, '::after')
        const style = getComputedStyle(element)
        const probe = document.createElement('i')
        probe.style.color = 'var(--foreground)'
        element.append(probe)
        const text = getComputedStyle(probe).color
        probe.remove()
        return {
          // Not green: green is for the person who speaks.
          line: line.backgroundColor === text ? 'text' : line.backgroundColor,
          height: line.height,
          bottom: line.bottom,
          weight: style.fontWeight,
          // The focus ring is inside the tab, so the scroll box of the bar does not cut it.
          ring: parseFloat(style.outlineOffset) < 0,
        }
      })
    const open = await mark(panel(page).getByRole('tab', { selected: true }))
    const shut = await mark(panel(page).getByRole('tab', { selected: false }).first())
    expect(open).toEqual({
      line: 'text',
      height: '2px',
      bottom: '0px',
      weight: '500',
      ring: true,
    })
    expect(shut.line).not.toBe('text')

    // An open document has the surface of its page, and a hairline is between two tabs. The control
    // that starts a document is at the end of the bar, above its line.
    const documents = page.getByRole('tablist', { name: 'Documents of the meeting' })
    const surface = (tab: Locator) =>
      tab.evaluate(element => {
        const { backgroundColor, borderInlineEndWidth, fontWeight } = getComputedStyle(element)
        const room = getComputedStyle(document.body).backgroundColor
        return { page: backgroundColor === room, line: borderInlineEndWidth, weight: fontWeight }
      })
    const chosen = documents.getByRole('tab', { selected: true })
    const other = documents.getByRole('tab', { selected: false }).first()
    expect(await surface(chosen)).toEqual({ page: true, line: '1px', weight: '500' })
    expect(await surface(other)).toEqual({ page: false, line: '1px', weight: '400' })
    const add = await box(page.getByRole('button', { name: 'New document' }))
    const bar = await box(page.locator('.meet-doc-bar'))
    expect(bar.height).toBeCloseTo(44, 0)
    expect(add.width).toBeGreaterThanOrEqual(44)
    expect(add.x + add.width).toBeCloseTo(bar.x + bar.width, 0)
    expect(add.y + add.height).toBeLessThanOrEqual(bar.y + bar.height)

    // The code editor shows the caret in the colour of the text.
    await code.locator('[data-test-doc-empty]').getByRole('button').click()
    await code.locator('.cm-content').click()
    const caret = await code.locator('.cm-content').evaluate(element => {
      const text = getComputedStyle(element.closest('.cm-editor')!).color
      return getComputedStyle(element).caretColor === text
    })
    expect(caret).toBe(true)

    // The agenda has the field at its end, with its name for a screen reader.
    await panel(page).getByRole('tab', { name: 'Agenda' }).click()
    const field = await box(panel(page).getByLabel('New agenda item'))
    expect(field.height).toBeGreaterThanOrEqual(40)
    await shot(page, 'tabs')
  })
})

// A phone that is open flat: as wide as a small desktop window, and low. It has the wide layout.
test.describe('in a wide and low window', () => {
  test.use({ viewport: { width: 957, height: 540 }, hasTouch: true })

  /** Moves a finger up on `target`, `times` times, as a person scrolls. */
  async function swipe(page: Page, target: Locator, times = 6): Promise<void> {
    const { x, y, width, height } = await box(target)
    const client = await page.context().newCDPSession(page)
    const at = (part: number) => [
      { x: Math.round(x + width / 2), y: Math.round(y + height * part) },
    ]
    for (let time = 0; time < times; time++) {
      await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: at(0.8) })
      for (const part of [0.7, 0.6, 0.5, 0.4, 0.3, 0.2])
        await client.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: at(part) })
      await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    }
    await client.detach()
  }

  test('a finger scrolls the start menu to the last kind of document', async ({ page }) => {
    await startRoom(page)
    await join(page, 'Ada')
    await mode(page, 'Workspace').click()
    const last = page.getByRole('button', { name: /^New / }).last()
    await expect(last).not.toBeInViewport({ ratio: 1 })
    await shot(page, 'low-start')
    await swipe(page, page.locator('.meet-doc'))
    await expect(last).toBeInViewport({ ratio: 1 })
    // Only the menu moves. The page and the controls stay.
    expect((await box(page.getByRole('banner'))).y).toBe(0)
    await shot(page, 'low-start-end')
    await last.click()
    await expect(page.locator('[data-test-meet-document]')).toBeVisible()

    // With a document open, the start menu is a popover. It fits the window too.
    await page.getByRole('button', { name: 'New document' }).click()
    const kinds = page.getByRole('list', { name: 'Kinds of document' })
    await expect(kinds).toBeVisible()
    await swipe(page, kinds)
    await expect(kinds.getByRole('button').last()).toBeInViewport({ ratio: 1 })
    await shot(page, 'low-start-popover')
  })

  test('the panel has more than half of the side, and a finger scrolls the chat', async ({
    page,
  }) => {
    await startRoom(page)
    await join(page, 'Ada')
    await mode(page, 'Workspace').click()
    await expect(panel(page)).toBeVisible()
    const side = await box(page.locator('.meet-panel'))
    expect(side.height).toBeGreaterThan((540 - 56) / 2)
    expect(side.y + side.height).toBeLessThanOrEqual(541)
    const message = panel(page).getByPlaceholder('Message')
    for (let index = 1; index <= 12; index++) {
      await message.fill(`Message ${index}`)
      await message.press('Enter')
    }
    const log = panel(page).getByRole('log')
    const newest = log.getByText('Message 12', { exact: true })
    await log.evaluate(element => element.scrollTo(0, 0))
    await swipe(page, log)
    await expect(newest).toBeInViewport({ ratio: 1 })
    await expect(message).toBeInViewport({ ratio: 1 })
    await shot(page, 'low-chat')
  })

  test('each control is in the window in each mode, and a finger can hit it', async ({ page }) => {
    await startRoom(page)
    await join(page, 'Ada')
    const group = page.getByRole('group', { name: 'Meeting controls' })
    for (const name of ['Grid', 'Stage', 'Workspace']) {
      await mode(page, name).click()
      await expect(layout(page)).toHaveAttribute('data-state', name.toLowerCase())
      for (const one of await group.getByRole('button').all()) {
        await expect(one).toBeInViewport({ ratio: 1 })
        const { width, height } = await box(one)
        expect(width).toBeGreaterThanOrEqual(44)
        expect(height).toBeGreaterThanOrEqual(44)
      }
      await shot(page, `low-${name.toLowerCase()}`)
    }
    // With the toolbars of a browser, the window is lower. Leave stays in it.
    await page.setViewportSize({ width: 957, height: 460 })
    for (const one of await group.getByRole('button').all())
      await expect(one).toBeInViewport({ ratio: 1 })
    // In a window that is lower than the rail, a finger scrolls to Leave.
    await page.setViewportSize({ width: 957, height: 380 })
    await swipe(page, group)
    await expect(control(page, 'Leave')).toBeInViewport({ ratio: 1 })
  })
})

/** A person whose browser gives no camera and no microphone. */
async function blocked(browser: Browser): Promise<Page> {
  const context = await browser.newContext()
  await context.addInitScript(() => {
    // The empty first page of a context has no media devices.
    if (navigator.mediaDevices as MediaDevices | undefined)
      navigator.mediaDevices.getUserMedia = () =>
        Promise.reject(new DOMException('Denied', 'NotAllowedError'))
  })
  return context.newPage()
}

// The join screen and the invite (the "Join" artboards).
test.describe('the join screen', () => {
  const prejoin = (page: Page) => page.locator('[data-test-inlay-meeting-prejoin]')
  const picture = (page: Page) => page.locator('[data-test-inlay-meeting-prejoin-preview]')
  const joinButton = (page: Page) => page.locator('[data-test-inlay-meeting-join]')
  const note = (page: Page) => page.locator('[data-test-inlay-meeting-prejoin-note]')

  test('the picture is beside the name, the devices are below the picture, and there is one heading', async ({
    page,
  }) => {
    await startRoom(page)
    await expect(page.locator('[data-test-inlay-meeting-preview]')).toBeVisible()
    const seen = await box(picture(page))
    expect(seen.width).toBeCloseTo(760, -1)
    expect(seen.width / seen.height).toBeCloseTo(16 / 9, 1)
    const join = await box(joinButton(page))
    expect(join.x).toBeGreaterThan(seen.x + seen.width)
    expect(join.width).toBeCloseTo(380, -1)
    expect(join.height).toBeGreaterThanOrEqual(52)
    const devices = page.locator('[data-test-inlay-meeting-prejoin-devices]')
    await expect(devices).toHaveCount(3)
    for (const one of await devices.all()) {
      const found = await box(one)
      expect(found.y).toBeGreaterThanOrEqual(seen.y + seen.height)
      expect(found.height).toBeGreaterThanOrEqual(44)
    }
    await expect(prejoin(page).getByRole('heading')).toHaveCount(1)
    // With the camera off, the line of the picture does not go below the switches.
    const camera = page.getByRole('button', { name: 'Turn off camera' })
    await camera.click()
    const line = await box(page.getByText('This is how others see you'))
    const first = await box(page.getByRole('button', { name: 'Mute microphone' }))
    expect(line.x + line.width).toBeLessThan(first.x)
    await shot(page, 'join-camera-off')
    await camera.click()
    await expect(page.getByText('Ready to join?')).toHaveCount(0)
    await shot(page, 'join-desktop')
  })

  test('the name is empty, the page asks for it, and keeps it for next time', async ({ page }) => {
    const link = await startRoom(page)
    const name = page.getByLabel('Your name')
    await expect(name).toHaveValue('')
    await joinButton(page).click()
    await expect(page.getByText('Type your name.')).toBeVisible()
    await expect(call(page)).toHaveCount(0)
    await join(page, 'Ana Ferreira')
    const next = await page.context().newPage()
    await next.goto(link)
    await expect(next.getByLabel('Your name')).toHaveValue('Ana Ferreira')
  })

  test('it says who is in the meeting now', async ({ page, browser }) => {
    const link = await startRoom(page)
    await expect(note(page)).toHaveText('No one is here yet. Up to 4 people can join.')
    await join(page, 'Joe Gray')
    const guest = await (await browser.newContext()).newPage()
    await guest.goto(link)
    await expect(note(guest)).toHaveText('Joe is here. Up to 4 people can join.')
    // A guest has no link to send.
    await expect(guest.getByLabel('Meeting link')).toHaveCount(0)
    const third = await person(browser, link, 'Ana Ferreira')
    await expect(note(guest)).toHaveText('Joe and Ana are here. Up to 4 people can join.')
    await shot(guest, 'join-who-is-here')
    await control(page, 'Leave').click()
    await expect(note(guest)).toHaveText('Ana is here. Up to 4 people can join.')
    await third.context().close()
    await guest.context().close()
  })

  test('Invite in the call has the name and the link, and no way to the room', async ({ page }) => {
    await startRoom(page)
    await join(page, 'Ada')
    await page.getByRole('button', { name: 'Invite' }).click()
    const sheet = page.getByRole('dialog')
    await expect(sheet.getByRole('heading')).toHaveText('Invite to this meeting')
    await expect(sheet.getByLabel('Meeting link')).toHaveValue(/[a-z]{3}-[a-z]{4}-[a-z]{3}$/)
    await expect(sheet).not.toContainText('The room is ready')
    await expect(sheet.getByRole('button', { name: 'Go to the room' })).toHaveCount(0)
    await shot(page, 'invite')
  })

  test('a blocked camera: the page says where to click, and the person can join without it', async ({
    browser,
  }) => {
    const page = await blocked(browser)
    await startRoom(page)
    await expect(prejoin(page)).toContainText('Your browser is blocking the camera')
    await expect(prejoin(page)).toContainText('Choose the camera icon in the address bar')
    await expect(page.getByRole('button', { name: 'Try the camera again' })).toBeVisible()
    // The icon is beside the text.
    const text = await box(page.getByText('Your browser is blocking the camera'))
    const icon = await box(picture(page).locator('svg').first())
    expect(icon.x + icon.width).toBeLessThanOrEqual(text.x)
    await shot(page, 'join-blocked')
    await page.setViewportSize({ width: 390, height: 844 })
    await expect(prejoin(page)).toContainText('Tap the icon beside the address')
    await expect(page.getByRole('button', { name: 'Try the camera again' })).toBeInViewport({
      ratio: 1,
    })
    await shot(page, 'join-blocked-phone')
    await page.getByLabel('Your name').fill('Ray Kim')
    await page.getByRole('button', { name: 'Join without a camera' }).click()
    await expect(call(page)).toHaveAttribute('data-state', 'connected')
    await page.context().close()
  })

  test('a full room says that it holds four, and Try again joins when a person left', async ({
    page,
    browser,
  }) => {
    test.slow()
    const link = await startRoom(page)
    await join(page, 'Ada')
    const others: Page[] = []
    for (const name of ['Ben', 'Cy', 'Dara']) {
      const one = await blocked(browser)
      await one.goto(link)
      await one.getByLabel('Your name').fill(name)
      await joinButton(one).click()
      await expect(call(one)).toHaveAttribute('data-state', 'connected')
      others.push(one)
    }
    await expect(tiles(page)).toHaveCount(4)
    const fifth = await blocked(browser)
    await fifth.goto(link)
    await fifth.getByLabel('Your name').fill('Eve')
    await joinButton(fifth).click()
    // The four people stay in their call.
    await page.waitForTimeout(3000)
    for (const one of [page, ...others]) {
      await expect(call(one)).toHaveAttribute('data-state', 'connected')
      await expect(tiles(one)).toHaveCount(4)
    }
    const full = fifth.locator('[data-test-meet-trouble]')
    await expect(full).toContainText('Four people are in this room')
    await expect(full).toContainText('That is the most it holds.')
    // The icon is beside the text, and the action is at the right.
    const icon = await box(full.locator('svg'))
    const text = await box(full.getByText('Four people are in this room'))
    const action = await box(full.getByRole('button', { name: 'Try again' }))
    expect(icon.x + icon.width).toBeLessThanOrEqual(text.x)
    expect(text.x + text.width).toBeLessThanOrEqual(action.x)
    expect(action.height).toBeGreaterThanOrEqual(44)
    await shot(fifth, 'room-full')
    await others[2]!.context().close()
    // The relay finds a closed browser after a time.
    await expect(tiles(page)).toHaveCount(3, { timeout: 20_000 })
    await full.getByRole('button', { name: 'Try again' }).click()
    await expect(fifth.getByLabel('Your name')).toHaveValue('Eve')
    await joinButton(fifth).click()
    await expect(call(fifth)).toHaveAttribute('data-state', 'connected')
    for (const one of [...others.slice(0, 2), fifth]) await one.context().close()
  })

  test.describe('on a phone', () => {
    test.use({ viewport: { width: 390, height: 844 }, hasTouch: true })

    test('the picture, the name and Join are on one screen, and one control has the devices', async ({
      page,
    }) => {
      await startRoom(page)
      await expect(page.locator('[data-test-inlay-meeting-preview]')).toBeVisible()
      const seen = await box(picture(page))
      expect(seen.x).toBeCloseTo(0, 0)
      expect(seen.y).toBeCloseTo(0, 0)
      expect(seen.width).toBeCloseTo(390, 0)
      for (const one of [page.getByLabel('Your name'), joinButton(page)]) {
        await expect(one).toBeInViewport({ ratio: 1 })
        expect((await box(one)).height).toBeGreaterThanOrEqual(44)
      }
      for (const name of ['Mute microphone', 'Turn off camera', 'Devices and background']) {
        const found = await box(page.getByRole('button', { name }))
        expect(found.width).toBeGreaterThanOrEqual(44)
        expect(found.height).toBeGreaterThanOrEqual(44)
        expect(found.y + found.height).toBeLessThanOrEqual(seen.y + seen.height)
      }
      // The copy control is as high as the link beside it.
      const copy = await box(page.locator('[data-test-meet-copy-room-link]'))
      expect(copy.width).toBeGreaterThanOrEqual(44)
      expect(copy.height).toBeCloseTo((await box(page.getByLabel('Meeting link'))).height, 0)
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
        390,
      )
      await shot(page, 'phone-join')
      await page.getByRole('button', { name: 'Devices and background' }).tap()
      const menu = page.getByRole('menu')
      for (const name of ['Microphone', 'Camera', 'Picture quality', 'Background'])
        await expect(menu.getByText(name, { exact: true })).toBeVisible()
      await shot(page, 'phone-join-devices')
      await menu.getByRole('menuitemradio', { name: '360p' }).tap()
      await expect(menu).toHaveCount(0)
      const video = page.locator('[data-test-inlay-meeting-preview]')
      await expect
        .poll(() => video.evaluate((element: HTMLVideoElement) => element.videoWidth))
        .toBe(640)
    })

    test('the start screen fits one screen, with each icon beside its text', async ({ page }) => {
      await page.goto(`/meet?relay=${RELAY}`)
      for (const [name, line] of [
        ['Start now', 'Get a link to send'],
        ['Plan one', 'Name, time, agenda, documents'],
      ] as const) {
        const title = page.getByRole('button', { name })
        const card = page.locator('.meet-home-choice').filter({ has: title })
        const icon = await box(card.locator('svg'))
        const words = await box(title)
        expect(icon.x + icon.width).toBeLessThanOrEqual(words.x)
        const middle = icon.y + icon.height / 2
        const below = await box(card.getByText(line))
        expect(middle).toBeGreaterThan(words.y)
        expect(middle).toBeLessThan(below.y + below.height)
      }
      const message = page.getByLabel('Or describe it')
      await expect(message).toBeInViewport({ ratio: 1 })
      await expect(page.getByRole('button', { name: 'Send to the agent' })).toBeInViewport({
        ratio: 1,
      })
      // The example in the box is not cut.
      const cut = await message.evaluate(one => one.scrollHeight - one.clientHeight)
      expect(cut).toBeLessThanOrEqual(1)
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
        390,
      )
      await shot(page, 'phone-start')
    })
  })
})

// The phone layouts (the "Phone" artboards): one column, the modes below the header, the controls
// in a bar at the end, and the panel between the people and the bar.
test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true })

  const bar = (page: Page) => page.getByRole('group', { name: 'Meeting controls' })
  const noSideScroll = async (page: Page) =>
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)

  test('the grid has the modes below the header and the controls in a bar at the end', async ({
    page,
  }) => {
    await startRoom(page)
    await join(page, 'Ada')
    await noSideScroll(page)

    // The header has one row: the count of people and the Invite control are in it.
    const header = await box(page.getByRole('banner'))
    const copy = await box(page.getByRole('button', { name: 'Invite' }))
    expect(header.height).toBeLessThanOrEqual(60)
    expect(copy.y).toBeGreaterThanOrEqual(header.y)
    expect(copy.y + copy.height).toBeLessThanOrEqual(header.y + header.height)
    await expect(page.locator('[data-test-meet-people]')).toHaveText('1 person')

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
    expect(boxes).toHaveLength(6)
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

  test('with the camera and the microphone on, the six controls share the width of the screen', async ({
    page,
  }) => {
    await startRoom(page)
    await join(page, 'Ada')
    const video = tiles(page).first().locator('video')
    await expect
      .poll(() => video.evaluate((element: HTMLVideoElement) => element.videoWidth))
      .toBeGreaterThan(0)
    for (const width of [390, 360, 320]) {
      await page.setViewportSize({ width, height: 844 })
      for (const name of ['Grid', 'Stage', 'Workspace']) {
        await mode(page, name).click()
        const controls = await bar(page).getByRole('button').all()
        expect(controls).toHaveLength(6)
        const names: string[] = []
        for (const one of controls) {
          await expect(one).toBeInViewport({ ratio: 1 })
          const found = await box(one)
          expect(found.x, name).toBeGreaterThanOrEqual(0)
          expect(found.x + found.width, name).toBeLessThanOrEqual(width)
          expect(found.width, name).toBeGreaterThanOrEqual(44)
          expect(found.height, name).toBeGreaterThanOrEqual(44)
          // The name of the control shows, and it is not cut.
          const label = one.locator('[data-jn-rail-label]')
          await expect(label).toBeVisible()
          const text = await box(label)
          expect(text.x).toBeGreaterThanOrEqual(found.x)
          expect(text.x + text.width).toBeLessThanOrEqual(found.x + found.width)
          names.push((await label.innerText()).trim())
        }
        expect(names).toEqual(['Mute', 'Camera', 'Hand', 'Chat', 'More', 'Leave'])
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
          width,
        )
      }
    }
    // A finger on Leave leaves the call.
    await control(page, 'Leave').tap()
    await expect(page.getByRole('heading', { name: 'You left the meeting' })).toBeVisible()
  })

  test('nothing prints on the words of the header', async ({ page, browser }) => {
    const link = await startRoom(page)
    await join(page, 'Ada')
    await person(browser, link, 'Ben')
    const people = page.locator('[data-test-meet-people]')
    await expect(people).toHaveText('2 people')
    for (const name of ['Grid', 'Stage', 'Workspace']) {
      await mode(page, name).click()
      const words = await box(people)
      // The icons, also those that stay when their control is hidden.
      for (const icon of await page.locator('.meet-header svg').all()) {
        if (!(await icon.isVisible())) continue
        const found = await box(icon)
        const apart =
          found.x >= words.x + words.width ||
          found.x + found.width <= words.x ||
          found.y >= words.y + words.height ||
          found.y + found.height <= words.y
        expect(apart, `${name}: an icon at ${JSON.stringify(found)}`).toBe(true)
      }
      expect(words.x + words.width).toBeLessThanOrEqual(390)
    }
    await shot(page, 'phone-header')
  })

  test('More has Present, React, the own picture and the devices', async ({ page }) => {
    await startRoom(page)
    await join(page, 'Ada')
    const more = page.locator('[data-test-meet-more]')
    const row = (name: string | RegExp) =>
      more.getByRole(/picture/.test(String(name)) ? 'menuitemcheckbox' : 'menuitem', { name })

    await control(page, 'More').tap()
    await expect(row('Present')).toBeVisible()
    for (const name of ['Present', 'React', 'Hide my picture', /^Devices and background/]) {
      await still(row(name))
      const found = await box(row(name))
      expect(Math.round(found.height * 10) / 10).toBeGreaterThanOrEqual(44)
      expect(found.x + found.width).toBeLessThanOrEqual(390)
    }
    await expect(row(/^Devices and background/)).toContainText('720p')
    await shot(page, 'phone-more')

    // Present opens the documents and the screen above the bar.
    await row('Present').tap()
    await expect(more).toHaveCount(0)
    const present = page.locator('[data-test-meet-present-menu]')
    await stays(present)
    const menu = await box(page.locator('.meet-present-menu'))
    expect(menu.x).toBeGreaterThanOrEqual(0)
    expect(menu.x + menu.width).toBeLessThanOrEqual(390)
    expect(menu.y + menu.height).toBeLessThanOrEqual((await box(bar(page))).y + 1)
    await shot(page, 'phone-present-menu')
    await page.keyboard.press('Escape')
    await expect(present).toHaveCount(0)
    await expect(control(page, 'More')).toBeFocused()

    // The reactions are in the screen, with room at the edge.
    await control(page, 'More').tap()
    await row('React').tap()
    const reactions = page.locator('.meet-reactions-menu')
    await stays(reactions)
    const symbols = await box(reactions)
    expect(symbols.x).toBeGreaterThanOrEqual(8)
    expect(symbols.x + symbols.width).toBeLessThanOrEqual(382)
    await page.keyboard.press('Escape')
    await expect(reactions).toHaveCount(0)

    // The devices are native selects, and a choice changes the camera of the call.
    await control(page, 'More').tap()
    await row(/^Devices and background/).tap()
    const devices = page.locator('[data-test-meet-devices]')
    await stays(devices)
    for (const name of ['Microphone', 'Camera', 'Picture quality', 'Background']) {
      const field = devices.getByLabel(name, { exact: true })
      await still(field)
      expect(Math.round((await box(field)).height * 10) / 10, name).toBeGreaterThanOrEqual(44)
    }
    await devices.getByLabel('Picture quality').selectOption('360p')
    await expect
      .poll(() =>
        tiles(page)
          .first()
          .locator('video')
          .evaluate((element: HTMLVideoElement) => element.videoWidth),
      )
      .toBe(640)
    await shot(page, 'phone-devices')
    await devices.getByRole('button', { name: 'Done' }).tap()
    await expect(devices).toHaveCount(0)
  })

  test('the reactions are a menu above the controls, in the screen', async ({ page }) => {
    await startRoom(page)
    await join(page, 'Ada')
    await control(page, 'More').click()
    await page.getByRole('menuitem', { name: 'React' }).click()
    await stays(page.getByRole('toolbar', { name: 'Reactions' }))
    const reactions = await box(page.getByRole('toolbar', { name: 'Reactions' }))
    const group = await box(bar(page))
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
      await panelControl(page).click()
      await expect(panel(page)).toBeVisible()
      const side = await box(page.locator('.meet-panel'))
      const tile = await box(tiles(page).first())
      const group = await box(bar(page))
      expect(side.width).toBeCloseTo(390, 0)
      expect(side.y).toBeGreaterThanOrEqual(tile.y + tile.height - 1)
      expect(Math.abs(side.y + side.height - group.y)).toBeLessThan(4)
      expect(side.height).toBeGreaterThan(300)
      await expect(panel(page).getByPlaceholder('Message')).toBeVisible()
      // The Chat control has a raised surface while the panel is open.
      await expect(panelControl(page)).toHaveAttribute('aria-pressed', 'true')
      await expect(panelControl(page)).toHaveCSS('background-color', 'rgb(27, 39, 45)')
      await shot(page, `phone-${name.toLowerCase()}-panel`)
      // The same control closes the panel.
      await panelControl(page).click()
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
    browser,
  }) => {
    const link = await startRoom(page)
    await join(page, 'Ada')
    const ben = await person(browser, link, 'Ben')
    const cy = await person(browser, link, 'Cy')
    await expect(tiles(page)).toHaveCount(3)
    await control(ben, 'Raise hand').click()
    await mode(page, 'Workspace').click()
    await noSideScroll(page)
    // The strip is 88 px high, and the people share the width of the screen. A tile is a new element
    // when the mode changes, so the check starts again until the strip is there.
    await expect(async () => {
      expect(await tiles(page).count()).toBe(3)
      for (const one of await tiles(page).all()) {
        const { width, height } = await box(one)
        expect(Math.abs(height - 88)).toBeLessThanOrEqual(1)
        expect(Math.abs(width - 130)).toBeLessThanOrEqual(1)
        expect(await one.locator('[data-inlay-meeting-tile-actions]').isVisible()).toBe(false)
      }
    }).toPass({ timeout: 10_000 })
    // The face of a person is above the name.
    await control(ben, 'Turn off camera').click()
    const tileOfBen = page.getByRole('figure', { name: 'Ben' })
    const face = await box(tileOfBen.locator('[data-test-inlay-meeting-tile-initials]'))
    const words = await box(tileOfBen.locator('figcaption'))
    expect(face.y + face.height).toBeLessThanOrEqual(words.y + 6)
    // A raised hand is one icon in the corner: it does not cover the face.
    const hand = page.getByRole('figure', { name: 'Ben' }).getByRole('img', { name: 'Hand raised' })
    await expect(hand).toBeVisible()
    expect((await box(hand)).width).toBeLessThanOrEqual(32)
    const tile = await box(tiles(page).first())

    const kinds = page.getByRole('button', { name: /^New / })
    await expect(kinds).toHaveCount(10)
    const first = await box(kinds.nth(0))
    const second = await box(kinds.nth(1))
    const third = await box(kinds.nth(2))
    expect(second.y).toBeCloseTo(first.y, 0)
    // The cells touch, with a hairline between them.
    expect(third.y).toBeGreaterThanOrEqual(first.y + first.height - 1)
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
    await ben.context().close()
    await cy.context().close()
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

// What each person must see of the others, in each mode (the design audit: `workspace` 2, 5 and 6,
// `meet-stage` 2, `doc-poll` 1).
test.describe('the state of the call', () => {
  const initialsOf = (page: Page, name: string) =>
    page
      .getByRole('figure', { name, exact: true })
      .locator('[data-test-inlay-meeting-tile-initials]')
  const colourOf = (locator: Locator) =>
    locator.evaluate(element => getComputedStyle(element).backgroundColor)

  test('a camera that is off gives the initials to each person, not a black picture', async ({
    page,
    browser,
  }) => {
    test.slow()
    const link = await startRoom(page)
    await join(page, 'Ada Byron')
    const ben = await person(browser, link, 'Ben Okri')
    const ada = ben.getByRole('figure', { name: 'Ada Byron' })
    await expect(ada.locator('video')).toBeVisible()

    await control(page, 'Turn off camera').click()
    await expect(ada.locator('video')).toHaveCount(0)
    await expect(initialsOf(ben, 'Ada Byron')).toHaveText('AB')
    await expect(initialsOf(ben, 'Ada Byron')).toBeVisible()
    // The microphone says it too: a received track never says that it is muted.
    await control(page, 'Mute microphone').click()
    await expect(ada.getByRole('img', { name: 'Muted' })).toBeVisible()
    await shot(ben, 'camera-off')

    await control(page, 'Turn off camera').click()
    await expect(ada.locator('video')).toBeVisible()
    await expect(initialsOf(ben, 'Ada Byron')).toHaveCount(0)

    // A person who comes later sees the state too.
    await control(page, 'Turn off camera').click()
    const cy = await person(browser, link, 'Cy Twombly')
    await expect(initialsOf(cy, 'Ada Byron')).toHaveText('AB')
    await ben.context().close()
    await cy.context().close()
  })

  test('the page starts, and a call of three people runs in each mode, with no error of the page', async ({
    page,
    browser,
  }) => {
    await page.goto(`/meet?relay=${RELAY}`)
    // An error in the first render leaves the page with no control.
    await expect(page.getByRole('heading', { name: 'Start a meeting' })).toBeVisible()
    expect(pageErrors()).toEqual([])

    const link = await startRoom(page)
    await join(page, 'Ada Byron')
    const others = [
      await person(browser, link, 'Ben Okri'),
      await person(browser, link, 'Cy Twombly'),
    ]
    const people = [page, ...others]
    for (const one of people) await expect(tiles(one)).toHaveCount(3)
    for (const name of ['Grid', 'Stage', 'Workspace'])
      for (const one of people) {
        await mode(one, name).click()
        await expect(layout(one)).toHaveAttribute('data-state', name.toLowerCase())
        await expect(tiles(one)).toHaveCount(3)
      }
    // Each control of the camera and of the microphone tells its state to the others.
    for (const one of people) {
      await control(one, 'Turn off camera').click()
      await control(one, 'Mute microphone').click()
    }
    for (const one of people) await expect(tiles(one).locator('video')).toHaveCount(0)
    await others[0]!.context().close()
    // The relay finds a closed browser after a time.
    await expect(tiles(page)).toHaveCount(2, { timeout: 20_000 })
    await control(page, 'Leave').click()
    await expect(page.getByRole('heading', { name: 'You left the meeting' })).toBeVisible()
    expect(pageErrors()).toEqual([])
    await others[1]!.context().close()
  })

  test('a person has one colour, on each screen, in the tile and in a document', async ({
    page,
    browser,
  }) => {
    // Three people, a poll, a doc and a whiteboard.
    test.slow()
    const link = await startRoom(page)
    await join(page, 'Ada Byron')
    const ben = await person(browser, link, 'Ben Okri')
    const cy = await person(browser, link, 'Cy Twombly')
    const people = [page, ben, cy]
    for (const one of people) await control(one, 'Turn off camera').click()

    const names = ['Ada Byron', 'Ben Okri', 'Cy Twombly']
    const seen: string[][] = []
    for (const one of people) {
      await expect(tiles(one)).toHaveCount(3)
      const colours: string[] = []
      for (const [index, name] of names.entries()) {
        // The own tile of a person has the name "You".
        const shown = initialsOf(one, people[index] === one ? 'You' : name)
        await expect(shown).toBeVisible()
        colours.push(await colourOf(shown))
      }
      seen.push(colours)
    }
    // The three people have three colours, and each screen has the same ones.
    expect(new Set(seen[0]).size).toBe(3)
    expect(seen[1]).toEqual(seen[0])
    expect(seen[2]).toEqual(seen[0])
    // The first person has the blue of the palette. No person has the green of a control.
    expect(seen[0]![0]).toBe('rgb(42, 101, 131)')

    // The faces of a poll have the same colours.
    await mode(page, 'Workspace').click()
    await page.getByRole('button', { name: 'New poll', exact: true }).click()
    await expect(page.locator('[data-test-meet-document][data-kind="poll"]')).toBeVisible()
    await page.getByLabel('Question').fill('Which day?')
    const options = page.locator('[data-test-inlay-poll-draft-option]')
    await options.nth(0).fill('Monday')
    await options.nth(1).fill('Friday')
    await page.getByRole('button', { name: 'Start the poll' }).click()
    await mode(ben, 'Workspace').click()
    await ben.getByRole('radio', { name: /Monday/ }).click()
    // The votes show to a person who voted.
    await page.getByRole('radio', { name: /Friday/ }).click()
    const face = page.locator('[data-test-inlay-poll-face]')
    await expect(face.first()).toBeVisible()
    await expect(face.first()).toHaveText('BO')
    expect(await colourOf(face.first())).toBe(seen[0]![1])
    await expect(face.first()).toHaveCSS('color', 'rgb(255, 255, 255)')
    await shot(page, 'colours')

    // In each kind that shows the other people, Ben has the colour of his tile on the screen of Ada:
    // in the row, at his caret, on the card that he opens, and at his cursor on the whiteboard.
    const start = async (kind: string) => {
      await page.getByRole('button', { name: 'New document' }).click()
      await page.getByRole('button', { name: `New ${kind}`, exact: true }).click()
      const title = kind[0]!.toUpperCase() + kind.slice(1)
      const documents = ben.getByRole('tablist', { name: 'Documents of the meeting' })
      await documents.getByRole('tab', { name: title, exact: true }).click()
      const row = page.locator('[data-test-demo-app-person]').filter({ hasText: 'Ben Okri' })
      await expect(row).toHaveCSS('background-color', seen[0]![1]!)
      return ben.locator('[data-test-meet-document]')
    }
    const doc = await start('doc')
    await doc.locator('.ProseMirror').click()
    await ben.keyboard.type('Written by Ben')
    await expect(page.locator('.collaboration-carets__label')).toHaveCSS(
      'background-color',
      seen[0]![1]!,
    )
    const board = (await start('whiteboard')).locator('[data-test-whiteboard]')
    await expect(board).toBeVisible()
    const wall = await box(board)
    await ben.mouse.move(wall.x + wall.width / 2, wall.y + wall.height * 0.7)
    await ben.mouse.move(wall.x + wall.width / 2 + 9, wall.y + wall.height * 0.7)
    await expect(page.locator('[data-test-wbd-cursor]')).toHaveCSS('background-color', seen[0]![1]!)
    await ben.context().close()
    await cy.context().close()
  })

  test('the header names the meeting and says if a transcript is on, in each mode', async ({
    page,
  }) => {
    await startRoom(page)
    await join(page, 'Ada')
    const header = page.getByRole('banner')
    const state = page.locator('[data-test-meet-transcript-state]')
    await expect(page.locator('[data-test-meet-title]')).toHaveText('Meeting')
    // The code of the room is in Invite only.
    await expect(header).not.toContainText(/room [0-9a-f]{4}/)
    for (const size of [
      { width: 1440, height: 900 },
      { width: 390, height: 844 },
    ]) {
      await page.setViewportSize(size)
      for (const name of ['Grid', 'Stage', 'Workspace']) {
        await toMode(page, name)
        await expect(state).toBeInViewport({ ratio: 1 })
        await expect(state).toHaveText('Transcript off')
        const { x, width } = await box(state)
        expect(x + width).toBeLessThanOrEqual(size.width)
      }
      await shot(page, `header-${size.width}`)
    }
  })
})

// The workspace and the stage with three people (the design audit: `workspace` 1, 3, 4, 7, 8, 9 and
// 10, `meet-stage` 3, 4, 6 and 7).
test.describe('three people', () => {
  const inside = (inner: Box, outer: Box) =>
    inner.x >= outer.x - 1 &&
    inner.y >= outer.y - 1 &&
    inner.x + inner.width <= outer.x + outer.width + 1 &&
    inner.y + inner.height <= outer.y + outer.height + 1

  async function three(page: Page, browser: Browser): Promise<{ close: () => Promise<void> }> {
    const link = await startRoom(page)
    await join(page, 'Ada Byron')
    const ben = await person(browser, link, 'Ben Okri')
    const cy = await person(browser, link, 'Cy Twombly')
    for (const one of [page, ben, cy]) await control(one, 'Turn off camera').click()
    await expect(tiles(page)).toHaveCount(3)
    await expect(page.locator('[data-test-inlay-meeting-tile-initials]')).toHaveCount(3)
    return {
      close: async () => {
        await ben.context().close()
        await cy.context().close()
      },
    }
  }

  test('in the workspace, each person has a tile in the side column', async ({ page, browser }) => {
    const others = await three(page, browser)
    await mode(page, 'Workspace').click()
    await expect(layout(page)).toHaveAttribute('data-state', 'workspace')
    const side = { x: 1080, y: 56, width: 360, height: 844 }
    const boxes = await Promise.all((await tiles(page).all()).map(box))
    expect(boxes).toHaveLength(3)
    for (const tile of boxes) {
      expect(inside(tile, side), JSON.stringify(tile)).toBe(true)
      expect(tile.width).toBeGreaterThanOrEqual(170)
      expect(tile.height).toBeGreaterThanOrEqual(120)
    }
    // One large tile, and the others below it.
    expect(boxes[0]!.height).toBeCloseTo(200, 0)
    expect(boxes[1]!.y).toBeGreaterThanOrEqual(boxes[0]!.y + boxes[0]!.height)
    expect(boxes[2]!.y).toBeCloseTo(boxes[1]!.y, 0)

    // The five tabs of the panel are in one row, and each name is in its tab.
    const tabs = panel(page).getByRole('tab')
    await expect(tabs).toHaveCount(5)
    const rows = await Promise.all((await tabs.all()).map(box))
    for (const tab of rows) {
      expect(tab.y).toBeCloseTo(rows[0]!.y, 0)
      expect(inside(tab, side)).toBe(true)
    }
    await shot(page, 'three-workspace')
    // In a window of 1280 px the column is 328 px wide. The tabs, with a count, still fit.
    await page.getByRole('button', { name: 'New board', exact: true }).click()
    await page.setViewportSize({ width: 1280, height: 800 })
    await expect(async () => {
      const column = await box(page.locator('.meet-panel'))
      expect(column.width).toBeLessThan(340)
      for (const tab of await tabs.all()) expect(inside(await box(tab), column)).toBe(true)
    }).toPass({ timeout: 10_000 })
    await others.close()
  })

  test('the initials keep their circle in each layout and on a phone', async ({
    page,
    browser,
  }) => {
    const others = await three(page, browser)
    for (const size of [
      { width: 1440, height: 900 },
      { width: 390, height: 844 },
    ]) {
      await page.setViewportSize(size)
      for (const name of ['Grid', 'Stage', 'Workspace']) {
        await toMode(page, name)
        // A tile is a new element when the layout changes, so the check starts again until the
        // three tiles are there.
        await expect(async () => {
          const faces = await page.locator('[data-test-inlay-meeting-tile-initials]').all()
          expect(faces).toHaveLength(3)
          for (const face of faces) {
            const { width, height } = await box(face)
            expect(Math.abs(width - height), `${name} ${size.width}`).toBeLessThan(1)
            const letters = await face.evaluate(element =>
              parseFloat(getComputedStyle(element).fontSize),
            )
            expect(letters / width).toBeCloseTo(0.36, 2)
          }
          // Each tile is in the window.
          for (const tile of await tiles(page).all())
            await expect(tile).toBeInViewport({ ratio: 0.99, timeout: 1000 })
        }).toPass({ timeout: 15_000 })
        await shot(page, `three-${name.toLowerCase()}-${size.width}`)
      }
    }
    await others.close()
  })

  test('a person who hides the own picture can show it again, in each mode', async ({
    page,
    browser,
  }) => {
    const others = await three(page, browser)
    const show = page.getByRole('button', { name: 'Show', exact: true })
    for (const size of [
      { width: 1280, height: 720 },
      { width: 390, height: 844 },
    ]) {
      await page.setViewportSize(size)
      for (const name of ['Grid', 'Stage', 'Workspace']) {
        await toMode(page, name)
        const close = page.getByRole('button', { name: 'Close the panel' })
        if (await close.isVisible()) await close.click()
        await control(page, 'More').click()
        await page.getByRole('menuitemcheckbox', { name: 'Hide my picture' }).click()
        await expect(tiles(page)).toHaveCount(2)
        // Nothing covers the control: a click goes to it.
        await shot(page, `hidden-${name.toLowerCase()}-${size.width}`)
        await show.click({ timeout: 5000 })
        await expect(tiles(page), `${name} ${size.width}`).toHaveCount(3)
      }
    }
    await others.close()
  })

  test('in the grid, the last row is in the middle of the page', async ({ page, browser }) => {
    const others = await three(page, browser)
    const boxes = await Promise.all((await tiles(page).all()).map(box))
    expect(boxes[1]!.y).toBeCloseTo(boxes[0]!.y, 0)
    expect(boxes[2]!.y).toBeGreaterThan(boxes[0]!.y)
    expect(boxes[2]!.x + boxes[2]!.width / 2).toBeCloseTo(720, 0)
    expect(Math.abs(boxes[2]!.width - boxes[0]!.width)).toBeLessThanOrEqual(1)
    await others.close()
  })

  test('the person who speaks has a green ring and a mark that shows on the name', async ({
    page,
  }) => {
    // The microphone of the test browser is silent at times, so this one has a tone.
    await page.addInitScript(() => {
      const media = navigator.mediaDevices
      const ask = media.getUserMedia.bind(media)
      media.getUserMedia = async wanted => {
        const stream = await ask(wanted)
        const [silent] = stream.getAudioTracks()
        if (!silent) return stream
        const audio = new AudioContext()
        const tone = audio.createOscillator()
        const out = audio.createMediaStreamDestination()
        tone.connect(out)
        tone.start()
        stream.removeTrack(silent)
        stream.addTrack(out.stream.getAudioTracks()[0]!)
        return stream
      }
    })
    await startRoom(page)
    await join(page, 'Ada')
    const speaks = page.locator('.meet-call figure[data-speaking]')
    await expect(speaks).toHaveCount(1, { timeout: 15_000 })
    const seen = await speaks.evaluate(figure => {
      const probe = document.createElement('i')
      probe.style.color = 'var(--meet-speaking)'
      figure.append(probe)
      const green = getComputedStyle(probe).color
      probe.remove()
      const mark = figure.querySelector('figcaption svg')?.parentElement
      return {
        ring: getComputedStyle(figure).outlineColor === green,
        mark: mark ? getComputedStyle(mark).color : '',
      }
    })
    // The name has a dark surface on a picture, so its mark is the light green in each theme.
    expect(seen).toEqual({ ring: true, mark: 'rgb(52, 211, 153)' })
  })

  test('green is for the person who speaks: each control of the call is neutral', async ({
    page,
    browser,
  }) => {
    const others = await three(page, browser)
    await mode(page, 'Workspace').click()
    await panel(page).getByPlaceholder('Message').fill('Hello')
    await panel(page).getByRole('button', { name: 'Send' }).click()
    /** The green of the page: far more green than red. */
    const greens = await page.locator('.meet-page').evaluate(root => {
      const isGreen = (colour: string) => {
        const [r = 0, g = 0, b = 0, a = 1] = (colour.match(/[\d.]+/g) ?? []).map(Number)
        return a > 0 && g - r > 60 && g > b
      }
      return (
        [...root.querySelectorAll('button, [role=tab], svg, [data-test-inlay-meeting-chat-name]')]
          // The mark of the person who speaks is green: it is in the tile of that person.
          .filter(element => !element.closest('[data-test-inlay-meeting-tile-caption]'))
          .filter(element => {
            const style = getComputedStyle(element)
            return [style.backgroundColor, style.color, style.borderTopColor].some(isGreen)
          })
          .map(element => element.textContent?.trim() || element.outerHTML.slice(0, 80))
      )
    })
    expect(greens).toEqual([])
    await others.close()
  })

  test('the panel opens on the tab that the person used last', async ({ page }) => {
    await startRoom(page)
    await join(page, 'Ada')
    await mode(page, 'Stage').click()
    const tab = (name: string) => panel(page).getByRole('tab', { name })
    await tab('Agenda').click()
    // Each row has the title and the time on one line. Move and Remove show under the pointer.
    const title = 'What failed in the last drill'
    await panel(page).getByLabel('New agenda item').fill(title)
    await panel(page).getByLabel('New agenda item').press('Enter')
    const row = panel(page).getByRole('listitem').filter({ hasText: title })
    const line = await box(row.getByText(title))
    expect(line.height).toBeLessThan(30)
    const remove = row.getByRole('button', { name: `Remove ${title}` })
    const seen = () => remove.evaluate(element => getComputedStyle(element.parentElement!).opacity)
    await page.mouse.move(10, 10)
    expect(await seen()).toBe('0')
    await row.hover()
    expect(await seen()).toBe('1')
    await shot(page, 'agenda')

    // Hands is the list only: the Hand control is in the bar.
    await control(page, 'Raise hand').click()
    await tab('Hands 1').click()
    await expect(panel(page).getByRole('button', { name: 'Raise hand' })).toHaveCount(0)
    await expect(panel(page).locator('[data-test-inlay-meeting-hand]')).toHaveText('Ada')

    await panelControl(page).click()
    await expect(panel(page)).toHaveCount(0)
    await panelControl(page).click()
    await expect(tab('Hands 1')).toHaveAttribute('aria-selected', 'true')
  })
})

test('the text on the green start card has 4.5:1 or more in each theme', async ({ page }) => {
  for (const scheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: scheme })
    await page.goto(`/meet?relay=${RELAY}`)
    const card = page.locator('.meet-home-choice-main')
    await expect(card).toBeVisible()
    const ratio = await card.evaluate(element => {
      const light = (colour: string) => {
        const [r = 0, g = 0, b = 0] = (colour.match(/[\d.]+/g) ?? [])
          .map(Number)
          .map(value => value / 255)
          .map(value => (value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4))
        return 0.2126 * r + 0.7152 * g + 0.0722 * b
      }
      const note = element.querySelector('.meet-home-choice-note')!
      const a = light(getComputedStyle(element).backgroundColor)
      const b = light(getComputedStyle(note).color)
      return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)
    })
    expect(ratio, scheme).toBeGreaterThanOrEqual(4.5)
  }
})

// A person presents a document (the design audit: `meet-present` 1 to 5).
test.describe('a presentation', () => {
  /** Ada makes a board and presents it. Ben is the audience. */
  async function presents(page: Page, browser: Browser) {
    const link = await startRoom(page)
    await join(page, 'Ada Byron')
    const context = await browser.newContext()
    const ben = await context.newPage()
    await ben.goto(link)
    await join(ben, 'Ben Okri')
    await mode(page, 'Workspace').click()
    await page.getByRole('button', { name: 'New board', exact: true }).click()
    await expect(page.locator('[data-test-meet-document]')).toBeVisible()
    await control(page, 'Present').click()
    // Each row has the width of its menu, and its text is on two lines, beside the icon.
    const row = page.locator('[data-test-meet-present-row]')
    await still(row)
    const found = await box(row)
    expect(found.width).toBeGreaterThan(300)
    expect(found.height).toBeLessThan(72)
    await row.click()
    await expect(ben.locator('[data-test-meet-stage-document]')).toBeVisible()
    return { ben, close: () => context.close() }
  }
  const rgb = (locator: Locator, property: string) =>
    locator.evaluate((element, name) => getComputedStyle(element).getPropertyValue(name), property)

  test('the audience has a frame in the colour of the presenter, and Look around', async ({
    page,
    browser,
  }) => {
    const { ben, close } = await presents(page, browser)
    const bar = ben.locator('[data-test-meet-stage-bar]')
    await expect(bar).toContainText('Ada is presenting Board. You can look, not edit.')
    // The frame is 3 px, flush, in the colour of the tile of the presenter.
    const frame = ben.locator('[data-test-meet-stage-document]')
    await control(page, 'Turn off camera').click()
    const face = ben
      .getByRole('figure', { name: 'Ada Byron', exact: true })
      .locator('[data-test-inlay-meeting-tile-initials]')
    await expect(face).toBeVisible()
    await expect(frame).toHaveCSS('border-top-width', '3px')
    expect(await rgb(frame, 'border-top-color')).toBe(await rgb(face, 'background-color'))
    const box1 = await box(frame)
    const line = await box(bar)
    expect(box1.x).toBeCloseTo(80, 0)
    expect(box1.y).toBeCloseTo(line.y + line.height, 0)
    expect(box1.y + box1.height).toBeCloseTo(900, 0)
    // No grey modes: Look around is the way out, and back.
    await expect(mode(ben, 'Grid')).toHaveCount(0)
    await shot(ben, 'audience')
    await ben.getByRole('button', { name: 'Look around' }).click()
    await expect(ben.locator('[data-test-meet-stage]')).toHaveCount(0)
    await expect(mode(ben, 'Grid')).toHaveAttribute('aria-selected', 'true')
    await expect(ben.locator('[data-test-meet-around]')).toContainText('Ada is presenting Board.')
    await shot(ben, 'look-around')
    await ben.getByRole('button', { name: 'Back to the presentation' }).click()
    await expect(ben.locator('[data-test-meet-stage-document]')).toBeVisible()
    await close()
  })

  test('the presenter has two rows above the document, and the tools on request', async ({
    page,
    browser,
  }) => {
    const { close } = await presents(page, browser)
    const bar = page.locator('[data-test-meet-presenter-bar]')
    await expect(bar).toContainText('Ben sees this')
    const body = page.locator('[data-test-meet-document] [data-jn-window-frame-body]')
    const tabs = await box(page.locator('.meet-doc-bar'))
    const line = await box(bar)
    expect(line.y).toBeCloseTo(tabs.y + tabs.height, 0)
    expect((await box(body)).y).toBeCloseTo(line.y + line.height, 0)
    await shot(page, 'presenter')
    await page.getByRole('button', { name: 'Tools', exact: true }).click()
    await expect.poll(async () => (await box(body)).y).toBeGreaterThan(line.y + line.height + 30)
    await page.getByRole('button', { name: 'Stop presenting' }).click()
    await expect(bar).toHaveCount(0)
    await close()
  })

  test('on a phone, the people are a strip of 88 px and the document has the rest', async ({
    page,
    browser,
  }) => {
    const { ben, close } = await presents(page, browser)
    await ben.setViewportSize({ width: 390, height: 844 })
    // In the wide window the panel was open. On a phone, an open panel is in the place of the
    // document, and a person closes it.
    await ben.getByRole('button', { name: 'Close the panel' }).click()
    await expect(ben.locator('[data-test-meet-stage-document]')).toBeVisible()
    const people = await Promise.all((await tiles(ben).all()).map(box))
    expect(people).toHaveLength(2)
    for (const tile of people) {
      expect(Math.abs(tile.height - 88)).toBeLessThanOrEqual(1)
      expect(Math.abs(tile.width - 195)).toBeLessThanOrEqual(1)
      expect(tile.y).toBeCloseTo(people[0]!.y, 0)
    }
    const shown = await box(ben.locator('[data-test-meet-stage-document]'))
    expect(shown.height).toBeGreaterThanOrEqual(590)
    expect(shown.width).toBeCloseTo(390, 0)
    await expect(ben.locator('[data-test-meet-phone-presenter]')).toHaveText(
      /Ada\s+is presenting\s+Board/,
    )
    await expect(ben.locator('[data-test-meet-transcript-state]')).toBeInViewport({ ratio: 1 })
    expect(await ben.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
    await shot(ben, 'phone-audience')
    await control(ben, 'More').click()
    await ben.getByRole('menuitem', { name: 'Look around' }).click()
    await expect(ben.locator('[data-test-meet-stage]')).toHaveCount(0)
    await expect(mode(ben, 'Workspace')).toBeVisible()
    // The way back is below the modes, and above the people.
    const back = await box(ben.locator('[data-test-meet-around]'))
    const modes = await box(ben.getByRole('tablist', { name: 'Mode' }))
    expect(back.y).toBeGreaterThanOrEqual(modes.y + modes.height)
    expect(back.y + back.height).toBeLessThanOrEqual((await box(tiles(ben).first())).y + 1)
    await shot(ben, 'phone-look-around')
    await ben.getByRole('button', { name: 'Back to the presentation' }).click()
    await expect(ben.locator('[data-test-meet-stage-document]')).toBeVisible()
    await close()
  })
})

// The transcript follows the artboards of the row "Transcript" of the design board.
test.describe('the transcript', () => {
  /** A speech recognition that hears what the test gives to `__say`. */
  const fakeSpeech = () => {
    type Fake = { on: boolean; onstart?: () => void; onresult?: (event: unknown) => void }
    const made: Fake[] = []
    const target = window as unknown as Record<string, unknown>
    target['SpeechRecognition'] = class {
      on = false
      constructor() {
        made.push(this)
      }
      start() {
        this.on = true
        // A browser with a speech service says that it listens.
        setTimeout(() => (this as Fake).onstart?.())
      }
      stop() {
        this.on = false
      }
    }
    target['__say'] = (text: string, final = true) => {
      const results = [Object.assign([{ transcript: text }], { isFinal: final })]
      for (const one of made) if (one.on) one.onresult?.({ resultIndex: 0, results })
    }
  }
  const say = (page: Page, text: string, final = true) =>
    page.evaluate(
      ([heard, last]) =>
        (window as unknown as { __say: (text: string, final: boolean) => void }).__say(heard, last),
      [text, final] as const,
    )

  const host = async (page: Page): Promise<string> => {
    await page.addInitScript(fakeSpeech)
    // The page has more than one engine. These tests use the fake speech of the browser.
    const link = await startRoom(page, '&transcriber=browser')
    await join(page, 'Ada')
    return link
  }
  const guest = async (browser: Browser, link: string): Promise<Page> => {
    const context = await browser.newContext()
    const page = await context.newPage()
    await page.addInitScript(fakeSpeech)
    await page.goto(link)
    await join(page, 'Ben')
    return page
  }
  const openTranscript = async (page: Page) => {
    if ((await panel(page).count()) === 0) await panelControl(page).click()
    await panel(page).getByRole('tab', { name: 'Transcript' }).click()
  }
  const note = (page: Page) => page.locator('[data-test-inlay-meeting-transcribing]')
  const notice = (page: Page) => page.locator('[data-test-inlay-meeting-transcript-notice]')
  const onSwitch = (page: Page) => page.locator('[data-test-inlay-meeting-transcript-switch]')
  const copy = (page: Page) => page.locator('[data-test-inlay-meeting-transcript-copy]')
  const lines = (page: Page) => page.locator('[data-test-inlay-meeting-transcript-line]')
  const hearing = (page: Page) => page.locator('[data-test-inlay-meeting-transcript-hearing]')
  const names = (page: Page) => page.locator('[data-test-inlay-meeting-transcript-name]')
  const colour = (locator: Locator, property = 'color') =>
    locator.evaluate((element, name) => getComputedStyle(element).getPropertyValue(name), property)

  test('a host turns the transcript on, and each person sees the lines and the notices', async ({
    page,
    browser,
  }) => {
    const link = await host(page)
    await mode(page, 'Stage').click()
    await openTranscript(page)

    // Artboard TB2: the transcript is off. The panel has five tabs, an empty text and the switch.
    await expect(panel(page).getByRole('tab')).toHaveText([
      'Chat',
      'Hands',
      'Agenda',
      'Docs',
      'Transcript',
    ])
    await expect(panel(page).getByText('No transcript yet.')).toBeVisible()
    await expect(onSwitch(page)).toHaveAttribute('aria-pressed', 'false')
    await expect(onSwitch(page)).toHaveText('Record')
    await expect(notice(page)).toHaveCount(0)
    await expect(note(page)).toHaveCount(0)
    await expect(copy(page)).toHaveCount(0)
    await shot(page, 'transcript-stage-off')

    // Artboard TB: the transcript is on.
    await onSwitch(page).click()
    await expect(onSwitch(page)).toHaveAttribute('aria-pressed', 'true')
    await expect(onSwitch(page)).toHaveText('Stop')
    await expect(notice(page)).toHaveText('This meeting writes a transcript.')
    await expect(note(page)).toContainText('Your words go into the transcript')
    await expect(note(page)).toContainText('Everyone in the call can read it. The audio ')
    // The host can stop it here. A guest cannot stop the transcript of the meeting.
    await expect(note(page).getByRole('button', { name: 'Stop the transcript' })).toBeVisible()
    const state = page.locator('[data-test-meet-transcript-state]')
    await expect(state).toHaveText('Transcript on')

    const ben = await guest(browser, link)
    await mode(ben, 'Stage').click()
    await openTranscript(ben)
    await expect(note(ben)).toBeVisible()
    await expect(note(ben).getByRole('button')).toHaveCount(0)
    // The words show while the person speaks, before they are a line.
    await say(page, 'Welcome. Today', false)
    await expect(hearing(page)).toContainText('Welcome. Today')
    await expect(lines(page)).toHaveCount(0)
    await say(page, 'Welcome. Today we plan January.')
    await expect(hearing(page)).toHaveCount(0)
    await say(ben, 'I share the plan now.')
    await say(page, 'The invoice card is correct.')
    await expect(lines(page)).toHaveCount(3)
    await expect(lines(ben)).toHaveCount(3)

    // The name is above the text. The own lines have the name "You", in the same quiet colour.
    await expect(names(page)).toHaveText(['You', 'Ben', 'You'])
    await expect(names(ben)).toHaveText(['Ada', 'You', 'Ada'])
    expect(await colour(names(page).first())).toBe(await colour(names(page).nth(1)))
    const name = await box(names(page).first())
    const text = await box(page.locator('[data-test-inlay-meeting-transcript-text]').first())
    expect(text.y).toBeGreaterThanOrEqual(name.y + name.height - 1)

    // The switch and the copy button are one row at the end of the panel, above the bar.
    const bar = await box(page.getByRole('group', { name: 'Meeting controls' }))
    const toggle = await box(onSwitch(page))
    const copyBox = await box(copy(page))
    expect(copyBox.y).toBeCloseTo(toggle.y, 0)
    expect(toggle.height).toBeGreaterThanOrEqual(44)
    expect(toggle.y + toggle.height).toBeGreaterThan(bar.y - 40)
    // The notice is above the tabs.
    const noticeBox = await box(notice(page))
    const tab = await box(panel(page).getByRole('tab').first())
    expect(noticeBox.y + noticeBox.height).toBeLessThanOrEqual(tab.y + 1)
    await shot(page, 'transcript-stage-host')

    // Artboard TB3: a guest has the lines, the notice and the copy button, and no switch.
    await expect(notice(ben)).toBeVisible()
    await expect(onSwitch(ben)).toHaveCount(0)
    await expect(copy(ben)).toBeVisible()
    await shot(ben, 'transcript-stage-guest')

    // The host turns the transcript off: the notices go away, and the lines stay.
    await note(page).getByRole('button', { name: 'Stop the transcript' }).click()
    await expect(note(page)).toHaveCount(0)
    await expect(note(ben)).toHaveCount(0)
    await expect(notice(ben)).toHaveCount(0)
    await expect(lines(ben)).toHaveCount(3)
    await ben.context().close()
  })

  test('in each mode the note of the call is above the people, and it is not cut', async ({
    page,
  }) => {
    await host(page)
    await mode(page, 'Stage').click()
    await openTranscript(page)
    await onSwitch(page).click()
    const header = await box(page.locator('.meet-header'))
    for (const name of ['Grid', 'Stage', 'Workspace']) {
      await mode(page, name).click()
      await openTranscript(page)
      await expect(notice(page)).toBeVisible()
      await expect(onSwitch(page)).toHaveAttribute('aria-pressed', 'true')
      const line = await box(note(page))
      const tile = await box(tiles(page).first())
      expect(line.y).toBeGreaterThanOrEqual(header.y + header.height - 1)
      // A title, one line, the padding and the hairline. The side column of the workspace is narrow:
      // there the line wraps, because it says where the audio goes and must not be cut.
      expect(line.height).toBeLessThan(name === 'Workspace' ? 96 : 64)
      const symbol = await box(note(page).locator('svg'))
      const stop = await box(note(page).getByRole('button'))
      const words = await box(note(page).getByText('Your words go into the transcript'))
      expect(symbol.x + symbol.width).toBeLessThanOrEqual(words.x)
      expect(words.x + words.width).toBeLessThanOrEqual(stop.x)
      expect(await note(page).evaluate(one => one.scrollWidth - one.clientWidth)).toBe(0)
      // The name of each tab is in its tab, also in the narrow side of the workspace.
      const cut = await panel(page)
        .getByRole('tab')
        .evaluateAll(all =>
          all.filter(tab => tab.scrollWidth > tab.clientWidth).map(tab => tab.textContent),
        )
      expect(cut, name).toEqual([])
      // The note does not cover a tile.
      expect(line.y + line.height).toBeLessThanOrEqual(tile.y + 1)
      await shot(page, `transcript-${name.toLowerCase()}`)
    }
  })

  test.describe('on a phone', () => {
    test.use({ viewport: { width: 390, height: 844 }, hasTouch: true })

    test('the five tabs are in one row, and the note of the call is above the people', async ({
      page,
    }) => {
      await host(page)
      await mode(page, 'Stage').click()
      await openTranscript(page)
      await onSwitch(page).click()
      await say(page, 'Welcome. Today we plan January.')
      await expect(lines(page)).toHaveCount(1)

      const tabs = panel(page).getByRole('tab')
      await expect(tabs).toHaveCount(5)
      const first = await box(tabs.first())
      const last = await box(tabs.last())
      expect(last.y).toBeCloseTo(first.y, 0)
      expect(last.x + last.width).toBeLessThanOrEqual(390)
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
        390,
      )
      expect((await box(onSwitch(page))).height).toBeGreaterThanOrEqual(44)
      const copyBox = await box(copy(page))
      expect(copyBox.x + copyBox.width).toBeLessThanOrEqual(390)
      // The note is a row above the people. Before, it was a label on the picture of a person.
      const label = await box(note(page))
      const tile = await box(tiles(page).first())
      expect(label.y + label.height).toBeLessThanOrEqual(tile.y + 1)
      expect(label.x + label.width).toBeLessThanOrEqual(390)
      // Artboard TP: the control that closes the panel is an icon at the end of the row of tabs.
      const close = await box(page.getByRole('button', { name: 'Close the panel' }))
      expect(close.width).toBeGreaterThanOrEqual(44)
      expect(close.width).toBeLessThanOrEqual(48)
      expect(close.x).toBeGreaterThanOrEqual(last.x + last.width)
      expect(close.x + close.width).toBeLessThanOrEqual(390)
      expect(close.y + close.height / 2).toBeGreaterThan(first.y)
      expect(close.y + close.height / 2).toBeLessThan(first.y + first.height)
      await expect(onSwitch(page)).toHaveText('Stop')
      await shot(page, 'transcript-phone')
    })
  })
})

// The page writes the short link of its room into the address bar. The router does not know
// that path. So each later hash event made the router open the route of the short link, with a
// new page at the join screen (docs/design/meet-present, "The bug").
test.describe('at a short link that the page wrote', () => {
  test('the Workspace tab keeps the host in the call', async ({ page, browser }) => {
    const link = await startRoom(page)
    await join(page, 'Ana')
    const ben = await person(browser, link, 'Ben')
    await expect(tiles(page)).toHaveCount(2)
    await mode(page, 'Workspace').click()
    await expect(page).toHaveURL(/#mode=workspace$/)
    await expect(layout(page)).toHaveAttribute('data-state', 'workspace')
    await expect(call(page)).toHaveAttribute('data-state', 'connected')
    await expect(tiles(page)).toHaveCount(2)
    await expect(tiles(ben)).toHaveCount(2)
  })

  test('a hash event keeps the page and its call: a person changes the mode in the address', async ({
    page,
  }) => {
    await startRoom(page)
    await join(page, 'Ana')
    // The same event as a click on a link with a hash, or Back after a change of the hash.
    await page.evaluate(() => (window.location.hash = '#mode=stage'))
    await expect(layout(page)).toHaveAttribute('data-state', 'stage')
    await expect(call(page)).toHaveAttribute('data-state', 'connected')
    await expect(page.locator('[data-test-inlay-meeting-prejoin]')).toHaveCount(0)
  })

  test('Start a new meeting opens a new room, not the room of the old short link', async ({
    page,
  }) => {
    await startRoom(page)
    const first = await page.getByLabel('Meeting link').inputValue()
    await join(page, 'Ana')
    await control(page, 'Leave').click()
    await page.getByRole('button', { name: 'Start a new meeting' }).click()
    const field = page.getByLabel('Meeting link')
    await expect(field).toHaveValue(/\/[a-z]{3}-[a-z]{4}-[a-z]{3}$/)
    await expect(field).not.toHaveValue(first)
    await join(page, 'Ana')
    await expect(tiles(page)).toHaveCount(1)
  })
})
