// The whiteboard in a real browser: the tools of the artboard (WB), the live cursors and the live
// moves. The demo page has two panes on one document, so one browser shows two people. The meet
// tests use two browsers and the relay in memory.
import { expect, test } from '@playwright/test'
import type { Browser, Locator, Page } from '@playwright/test'

const RELAY = `ws://localhost:${process.env['MEET_RELAY_PORT'] ?? 5196}`
const TOOLS = [
  'Select',
  'Move the view',
  'Sticky note',
  'Shape',
  'Text',
  'Connector',
  'Section',
  'Pen',
]

const board = (page: Page, name: string) =>
  page.locator(`[data-test-whiteboard="Whiteboard of ${name}"]`)
const tool = (pane: Locator, name: string) =>
  pane.getByRole('toolbar', { name: 'Whiteboard tools' }).getByRole('button', { name, exact: true })
const notes = (pane: Locator) => pane.locator('[data-test-wbd="sticky"]')
const cursor = (pane: Locator) => pane.locator('[data-test-wbd-cursor]')

const box = async (locator: Locator) => {
  const found = await locator.boundingBox()
  if (!found) throw new Error('The element has no box.')
  return found
}

/** The middle of an element, in page pixels. */
const middle = async (locator: Locator) => {
  const { x, y, width, height } = await box(locator)
  return { x: x + width / 2, y: y + height / 2 }
}

/** Saves a picture of the page with the results of the test, to compare with the artboard. */
const shot = (page: Page, name: string) =>
  page.screenshot({ path: test.info().outputPath(`${name}.png`) })

/** Opens the demo page and gives the panes of Ana and Ben. */
async function demo(page: Page): Promise<[Locator, Locator]> {
  await page.goto('/demos/whiteboard')
  const ana = board(page, 'Ana')
  const ben = board(page, 'Ben')
  await expect(notes(ana)).toHaveCount(4, { timeout: 30_000 })
  await expect(notes(ben)).toHaveCount(4)
  await ana.scrollIntoViewIfNeeded()
  return [ana, ben]
}

test.describe('the whiteboard demo', () => {
  test('the board is white paper with dark ink in the dark scheme', async ({ page }) => {
    const [ana] = await demo(page)
    await expect(page.locator('html')).toHaveClass(/dark/)
    await expect(ana.locator('.spline').first()).toHaveCSS('background-color', 'rgb(255, 255, 255)')
    await expect(ana.locator('.spline-edge-path').first()).toHaveCSS('stroke', 'rgb(11, 18, 21)')
    await expect(ana.locator('.wbd-label').first()).toHaveCSS('color', 'rgb(11, 18, 21)')
  })

  test('the pane has the tools and the sample of the artboard', async ({ page }) => {
    const [ana] = await demo(page)
    for (const name of TOOLS) await expect(tool(ana, name)).toBeVisible()
    await expect(tool(ana, 'Select')).toHaveAttribute('aria-pressed', 'true')
    await expect(ana.locator('[data-test-wbd="shape"]')).toHaveCount(3)
    await expect(ana.locator('[data-test-wbd="stroke"]')).toHaveCount(1)
    await expect(ana.locator('.spline-edge')).toHaveCount(3)
    await expect(ana.getByText('Who owns each step?')).toBeVisible()
    await expect(ana.getByRole('group', { name: 'Zoom' })).toContainText('%')
    await shot(page, 'demo')
  })

  test('a new sticky note shows for the other person, and its text shows live', async ({
    page,
  }) => {
    const [ana, ben] = await demo(page)
    await tool(ana, 'Sticky note').click()
    const at = await box(ana)
    await page.mouse.click(at.x + 70, at.y + 60)
    await expect(notes(ben)).toHaveCount(5)
    // The tool goes back to Select, and the new note has the focus for its text.
    await expect(tool(ana, 'Select')).toHaveAttribute('aria-pressed', 'true')
    await page.keyboard.type('Ship it')
    // The other person reads the text before the edit ends.
    await expect(notes(ben).filter({ hasText: 'Ship it' })).toHaveCount(1)
    await expect(ana.getByRole('textbox', { name: 'Text of the note' })).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(notes(ana).filter({ hasText: 'Ship it' })).toHaveCount(1)
  })

  test('the keyboard adds a note in the middle of the view', async ({ page }) => {
    const [ana, ben] = await demo(page)
    await tool(ana, 'Sticky note').focus()
    await page.keyboard.press('Enter')
    await expect(notes(ben)).toHaveCount(5)
  })

  test('a shape, a text and a section show for the other person', async ({ page }) => {
    const [ana, ben] = await demo(page)
    const at = await box(ana)
    for (const name of ['Shape', 'Text', 'Section']) {
      await tool(ana, name).click()
      await page.mouse.click(at.x + 70, at.y + 60)
      await page.keyboard.press('Escape')
    }
    await expect(ben.locator('[data-test-wbd="shape"]')).toHaveCount(4)
    await expect(ben.locator('[data-test-wbd="text"]')).toHaveCount(2)
    await expect(ben.locator('.spline-node-group')).toHaveCount(2)
  })

  test('the color row changes the color of the selected note for each person', async ({ page }) => {
    const [ana, ben] = await demo(page)
    const note = notes(ana).filter({ hasText: 'Read the bank feed' })
    await note.click()
    await ana.getByRole('button', { name: 'Pink', exact: true }).click()
    await expect(notes(ben).filter({ hasText: 'Read the bank feed' })).toHaveAttribute(
      'data-color',
      '#fecdd3',
    )
    // Delete removes the note for each person.
    await ana.getByRole('button', { name: 'Delete', exact: true }).click()
    await expect(notes(ben)).toHaveCount(3)
  })

  test('the bar of a selected note is one frame of 44px with square colours', async ({ page }) => {
    const [ana] = await demo(page)
    await notes(ana).filter({ hasText: 'Read the bank feed' }).click()
    const bar = ana.getByRole('toolbar', { name: 'Selected item' })
    await expect(bar).toHaveCount(1)
    // A phone has buttons of 44px in the same frame, so the frame adds its two lines.
    const height = (await box(bar)).height
    expect(height).toBeGreaterThanOrEqual(43.5)
    expect(height).toBeLessThan(47)
    const look = await bar.evaluate(element => {
      const style = getComputedStyle(element)
      const inner = [...element.querySelectorAll('*')].filter(
        child => child.tagName !== 'SPAN' && getComputedStyle(child).borderTopWidth !== '0px',
      )
      const swatch = element.querySelector('.wbd-swatch span')
      return {
        frame: style.borderTopWidth,
        inner: inner.length,
        swatch: swatch ? getComputedStyle(swatch).borderTopLeftRadius : '',
      }
    })
    expect(look).toEqual({ frame: '1px', inner: 0, swatch: '0px' })
  })

  test('the bar is above a note near the bottom, and it does not touch the tools', async ({
    page,
  }) => {
    const [ana] = await demo(page)
    const pane = await box(ana)
    const tools = await box(ana.getByRole('toolbar', { name: 'Whiteboard tools' }))
    await tool(ana, 'Sticky note').click()
    await page.mouse.click(pane.x + pane.width / 2, tools.y - 70)
    await page.keyboard.type('Low')
    await page.keyboard.press('Escape')
    const note = notes(ana).filter({ hasText: 'Low' })
    await note.click()
    const bar = ana.getByRole('toolbar', { name: 'Selected item' })
    await expect
      .poll(async () => (await box(bar)).y + (await box(bar)).height)
      .toBeLessThanOrEqual((await box(note)).y)
    const at = await box(bar)
    expect(at.x).toBeGreaterThanOrEqual(pane.x)
    expect(at.x + at.width).toBeLessThanOrEqual(pane.x + pane.width)
  })

  test('the pen draws a stroke that the other person sees', async ({ page }) => {
    const [ana, ben] = await demo(page)
    await tool(ana, 'Pen').click()
    const at = await box(ana)
    const [x, y] = [at.x + 40, at.y + 40]
    await page.mouse.move(x, y)
    await page.mouse.down()
    await page.mouse.move(x + 40, y + 30, { steps: 4 })
    await page.mouse.move(x + 80, y, { steps: 4 })
    await page.mouse.up()
    await expect(ben.locator('[data-test-wbd="stroke"]')).toHaveCount(2)
    // The pen stays the tool, for the next stroke.
    await expect(tool(ana, 'Pen')).toHaveAttribute('aria-pressed', 'true')
  })

  test('a slow pen stroke keeps few points', async ({ page }) => {
    const [ana, ben] = await demo(page)
    await tool(ana, 'Pen').click()
    const at = await box(ana)
    await page.mouse.move(at.x + 40, at.y + 40)
    await page.mouse.down()
    // 200 moves on a line of 60 px: most of them are less than 3 px from the point before.
    await page.mouse.move(at.x + 100, at.y + 40, { steps: 200 })
    await page.mouse.up()
    const path = ben.locator('[data-test-wbd="stroke"] path').last()
    await expect(ben.locator('[data-test-wbd="stroke"]')).toHaveCount(2)
    const points = ((await path.getAttribute('d')) ?? '').split('L').length
    expect(points).toBeGreaterThan(2)
    expect(points).toBeLessThan(40)
  })

  test('a connector joins two nodes for each person', async ({ page }) => {
    const [ana, ben] = await demo(page)
    await tool(ana, 'Connector').click()
    const from = notes(ana).filter({ hasText: 'Read the bank feed' })
    const to = notes(ana).filter({ hasText: 'Route the invoices' })
    const start = await middle(from.locator('.spline-handle.source').first())
    const end = await middle(to.locator('.spline-handle.target').first())
    await page.mouse.move(start.x, start.y)
    await page.mouse.down()
    await page.mouse.move(end.x, end.y, { steps: 8 })
    await page.mouse.up()
    await expect(ben.locator('.spline-edge')).toHaveCount(4)
  })

  test('the other person sees the cursor, and a note that moves before the drop', async ({
    page,
  }) => {
    const [ana, ben] = await demo(page)
    const note = notes(ana).filter({ hasText: 'Read the bank feed' })
    // The pointer is on the note, below its middle. The demo fits the view, so the note is small.
    const { height } = await box(note)
    const from = await middle(note)
    await page.mouse.move(from.x, from.y + height / 4)
    await expect(cursor(ben)).toHaveText('Ana')

    const far = notes(ben).filter({ hasText: 'Read the bank feed' })
    const before = await box(far)
    await page.mouse.down()
    await page.mouse.move(from.x + 30, from.y + 90, { steps: 6 })
    // The mouse button is down: the document has the old position, and Ben sees the new one.
    await expect(cursor(ben)).toHaveText('Ana moves a note')
    await expect.poll(async () => (await box(far)).y - before.y).toBeGreaterThan(30)
    await page.mouse.up()
    await expect(cursor(ben)).toHaveText('Ana')
    await expect.poll(async () => (await box(far)).y - before.y).toBeGreaterThan(30)

    // The cursor goes when the pointer leaves the whiteboard.
    await page.mouse.move(5, 5)
    await expect(cursor(ben)).toHaveCount(0)
  })
})

test.describe('the whiteboard in a meeting', () => {
  /** Joins the call of `page` as `name`. */
  async function join(page: Page, name: string): Promise<void> {
    await expect(page.locator('[data-test-inlay-meeting-preview]')).toBeVisible()
    await page.getByLabel('Your name').fill(name)
    await page.getByRole('button', { name: 'Join' }).click()
    await expect(page.locator('[data-test-inlay-meeting-call]')).toHaveAttribute(
      'data-state',
      'connected',
    )
  }

  /** The notes of the host. A new whiteboard has nothing on it. */
  const NOTES = [
    'Read the bank feed each morning',
    'Match it to the open invoices',
    'Who owns each step?',
    'Ask the client',
  ]

  /** Writes the notes on the new board, in two rows. */
  async function writeNotes(page: Page, pane: Locator): Promise<void> {
    const { x, y } = await box(pane)
    for (const [index, note] of NOTES.entries()) {
      await tool(pane, 'Sticky note').click()
      await page.mouse.click(x + 200 + (index % 2) * 320, y + 200 + Math.floor(index / 2) * 260)
      await page.keyboard.type(note)
      await page.keyboard.press('Escape')
      await expect(notes(pane)).toHaveCount(index + 1)
    }
  }

  /** A host with four notes on a whiteboard in the workspace, and a guest who has it open. */
  async function meeting(page: Page, browser: Browser): Promise<[Locator, Locator, Page]> {
    await page.goto(`/meet?relay=${RELAY}`)
    await page.getByRole('button', { name: 'Start now' }).click()
    await expect(page.getByRole('button', { name: 'Copy link' })).toBeVisible()
    await join(page, 'Ada')
    await page.getByRole('tab', { name: 'Workspace', exact: true }).click()
    await page.getByRole('button', { name: 'New whiteboard', exact: true }).click()
    const ada = board(page, 'Ada')
    await expect(notes(ada)).toHaveCount(0)
    await writeNotes(page, ada)

    const guest = await (await browser.newContext()).newPage()
    await guest.goto(page.url())
    await join(guest, 'Ben')
    await guest.getByRole('tab', { name: 'Workspace', exact: true }).click()
    await guest
      .getByRole('tablist', { name: 'Documents of the meeting' })
      .getByRole('tab', { name: 'Whiteboard', exact: true })
      .click()
    const ben = board(guest, 'Ben')
    await expect(notes(ben)).toHaveCount(4)
    return [ada, ben, guest]
  }

  test('the whiteboard follows the artboard: the tools are at the end, in the middle', async ({
    page,
    browser,
  }) => {
    const [ada] = await meeting(page, browser)
    const pane = await box(ada)
    const tools = await box(ada.getByRole('toolbar', { name: 'Whiteboard tools' }))
    const zoom = await box(ada.getByRole('group', { name: 'Zoom' }))
    const select = await box(tool(ada, 'Select'))
    // The tool bar is in the middle of the board, 16 px from its end. A tool is 48 px.
    expect(tools.x + tools.width / 2).toBeCloseTo(pane.x + pane.width / 2, -1)
    expect(pane.y + pane.height - (tools.y + tools.height)).toBeCloseTo(16, -1)
    expect(select.width).toBeCloseTo(48, 0)
    expect(select.height).toBeCloseTo(48, 0)
    // Fit and the zoom are at the start of the row of 48 px, where each document has its tools.
    const row = await box(page.locator('[data-test-meet-doc-row]'))
    expect(zoom.x).toBeGreaterThanOrEqual(pane.x)
    expect(zoom.x + zoom.width).toBeLessThan(row.x)
    expect(zoom.y).toBeGreaterThanOrEqual(pane.y)
    expect(zoom.y + zoom.height).toBeLessThanOrEqual(pane.y + 48)
    // Fit shows each note, also after a person zoomed in.
    const group = ada.getByRole('group', { name: 'Zoom' })
    for (let press = 0; press < 4; press++)
      await group.getByRole('button', { name: 'Zoom in' }).click()
    await expect(group).not.toContainText('100%')
    await group.getByRole('button', { name: 'Fit the whiteboard' }).click()
    await expect
      .poll(async () => {
        const places = await Promise.all((await notes(ada).all()).map(box))
        return places.every(
          note =>
            note.x >= pane.x && note.x + note.width <= pane.x + pane.width && note.y >= pane.y,
        )
      })
      .toBe(true)
    // The board fills the workspace.
    expect(pane.height).toBeGreaterThan(500)
    await shot(page, 'meet-whiteboard')
  })

  test('each person sees the cursor and the live move of the other person', async ({
    page,
    browser,
  }) => {
    const [ada, ben, guest] = await meeting(page, browser)
    const note = notes(ada).filter({ hasText: 'Read the bank feed' })
    const from = await middle(note)
    await page.mouse.move(from.x, from.y + 50)
    await expect(cursor(ben)).toHaveText('Ada')

    const far = notes(ben).filter({ hasText: 'Read the bank feed' })
    const before = await box(far)
    await page.mouse.down()
    await page.mouse.move(from.x + 40, from.y + 110, { steps: 6 })
    await expect(cursor(ben)).toHaveText('Ada moves a note')
    await expect.poll(async () => (await box(far)).y - before.y).toBeGreaterThan(40)
    await shot(guest, 'meet-live-move')
    await page.mouse.up()
    await expect(cursor(ben)).toHaveText('Ada')
    // The drop writes the place to the document: the note stays there.
    await expect.poll(async () => (await box(far)).y - before.y).toBeGreaterThan(40)

    // A note that Ben adds shows for Ada.
    await tool(ben, 'Sticky note').click()
    const at = await box(ben)
    await guest.mouse.click(at.x + at.width - 100, at.y + 80)
    await guest.keyboard.type('From Ben')
    await expect(notes(ada).filter({ hasText: 'From Ben' })).toHaveCount(1)
  })

  test('a change of the other person does not end the edit of a note', async ({
    page,
    browser,
  }) => {
    const [ada, ben, guest] = await meeting(page, browser)
    await notes(ada).filter({ hasText: 'Read the bank feed' }).dblclick()
    const field = ada.getByRole('textbox')
    await expect(field).toBeFocused()
    // Ben changes the color of the note that Ada edits.
    await notes(ben).filter({ hasText: 'Read the bank feed' }).click()
    await guest.getByRole('button', { name: 'Pink', exact: true }).click()
    await expect(notes(ada).filter({ has: page.getByRole('textbox') })).toHaveAttribute(
      'data-color',
      '#fecdd3',
    )
    await expect(field).toBeFocused()
    // Ada is in the field, and her text goes to Ben.
    await field.pressSequentially(' today')
    await expect(notes(ben).filter({ hasText: 'today' })).toHaveCount(1)
  })
})
