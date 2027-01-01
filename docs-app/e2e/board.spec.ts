// The board demo in a real browser: the look and the motion of the design (docs/design/board).
// A real pointer drag opens a gap at the drop place, the card moves to the gap and lands, and
// the other pane sees the move. The demo page has two panes on one document, so one browser
// shows two people.
import { expect, test } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'

const EASE = 'cubic-bezier(0.2, 0.8, 0.2, 1)'

const board = (page: Page, name: string) => page.getByRole('region', { name: `Lanes of ${name}` })
const lane = (pane: Locator, name: string) =>
  pane.locator('.lt-board-lane').filter({ has: pane.page().getByRole('listbox', { name }) })
const card = (pane: Locator, title: string) =>
  pane.locator('.lt-list-item').filter({ hasText: title })
const titles = (pane: Locator, name: string) =>
  lane(pane, name).locator('[data-test-inlay-board-card-title]')
const preview = (pane: Locator) => pane.locator('.lt-board-drag-preview')

const box = async (locator: Locator) => {
  const found = await locator.boundingBox()
  if (!found) throw new Error('The element has no box.')
  return found
}

/** Saves a picture of the page with the results of the test, to compare with the design. */
const shot = (page: Page, name: string) =>
  page.screenshot({ path: test.info().outputPath(`${name}.png`) })

/** The style of an element, as the browser computes it. */
const style = (locator: Locator, property: string) =>
  locator.evaluate((element, name) => getComputedStyle(element).getPropertyValue(name), property)

/**
 * A colour of an element as red, green, blue and alpha (0 to 255). The browser gives a colour
 * of a token as `oklch(...)` or `color(srgb ...)`, so a canvas makes the numbers.
 */
const colour = (locator: Locator, property: string) =>
  locator.evaluate((element, name) => {
    const context = document.createElement('canvas').getContext('2d')
    if (!context) throw new Error('The page has no canvas.')
    context.fillStyle = getComputedStyle(element).getPropertyValue(name)
    context.fillRect(0, 0, 1, 1)
    return [...context.getImageData(0, 0, 1, 1).data]
  }, property)

/**
 * True when each channel of two colours is not more than 3 apart. Use it only for an opaque
 * colour: a canvas keeps a colour with a low alpha with less precision, so a test reads such a
 * colour from the computed style (`toHaveCSS`).
 */
const near = (one: number[], two: number[]) =>
  one.every((channel, index) => Math.abs(channel - (two[index] ?? -999)) <= 3)

/** The difference of light between two opaque colours, as WCAG 2 counts it: 1 to 21. */
const contrast = (one: number[], two: number[]) => {
  const light = (colour: number[]) => {
    const [r = 0, g = 0, b = 0] = colour
      .slice(0, 3)
      .map(channel => channel / 255)
      .map(channel => (channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4))
    return 0.2126 * r + 0.7152 * g + 0.0722 * b
  }
  const [low = 0, high = 0] = [light(one), light(two)].sort((a, b) => a - b)
  return (high + 0.05) / (low + 0.05)
}

/** The value of a token of Joinery on the board, as red, green, blue and alpha. */
const token = (locator: Locator, name: string) =>
  locator.evaluate((element, name) => {
    const probe = element.appendChild(document.createElement('i'))
    probe.style.color = `var(${name})`
    const context = document.createElement('canvas').getContext('2d')
    if (!context) throw new Error('The page has no canvas.')
    context.fillStyle = getComputedStyle(probe).color
    context.fillRect(0, 0, 1, 1)
    probe.remove()
    return [...context.getImageData(0, 0, 1, 1).data]
  }, name)

/** Opens the demo page and gives the boards of Ana and Ben. */
async function demo(page: Page): Promise<[Locator, Locator]> {
  await page.goto('/demos/board')
  const ana = board(page, 'Ana')
  const ben = board(page, 'Ben')
  await expect(titles(ana, 'To do')).toHaveCount(3, { timeout: 30_000 })
  await expect(titles(ben, 'To do')).toHaveCount(3)
  // Full screen gives the lanes of one window the width of the page.
  await ana.scrollIntoViewIfNeeded()
  return [ana, ben]
}

/** Presses the pointer on a card and moves it a small distance: the drag starts. */
async function pickUp(page: Page, pane: Locator, title: string) {
  const from = await box(card(pane, title).locator('.lt-board-card'))
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2)
  await page.mouse.down()
  await page.mouse.move(from.x + from.width / 2 + 3, from.y + from.height / 2 + 6, { steps: 3 })
  return from
}

/**
 * Moves the dragged card fast to the right, and waits for a tilt in that direction. Lattice sets the
 * tilt to 0 at 90 ms after the last move, so the page records it: a read from here can be too late.
 */
async function moveFastAndTilt(page: Page, pane: Locator) {
  const at = await box(preview(pane))
  await preview(pane).evaluate(element => {
    new MutationObserver(() => {
      if (Number(element.style.getPropertyValue('--lt-board-drag-tilt')) > 0)
        element.dataset['testTilted'] = 'right'
    }).observe(element, { attributes: true, attributeFilter: ['style'] })
  })
  await page.mouse.move(at.x + 260, at.y + 40, { steps: 2 })
  await expect(preview(pane)).toHaveAttribute('data-test-tilted', 'right')
}

/**
 * Records the title of the card that lands. Lattice removes `data-landed` a short time after the
 * drop, so the page records it: a read from here can be too late.
 */
async function recordLanding(pane: Locator) {
  await pane.evaluate(element => {
    new MutationObserver(() => {
      const landed = element.querySelector('.lt-board-card[data-landed]')
      if (landed) element.dataset['testLanded'] = landed.textContent
    }).observe(element, { subtree: true, childList: true, attributeFilter: ['data-landed'] })
  })
}

/** Moves the dragged card so its center is above the middle of the card `title`. */
async function moveBefore(page: Page, pane: Locator, title: string) {
  const to = await box(card(pane, title))
  await page.mouse.move(to.x + to.width / 2, to.y + 6, { steps: 10 })
}

test.describe('the board demo', () => {
  test('a drag opens a gap at the drop place, and the lane of the gap is the target', async ({
    page,
  }) => {
    const [ana] = await demo(page)
    await expect(ana).toHaveAttribute('data-drop-place', 'gap')
    const from = await pickUp(page, ana, 'Ship the demos')

    // Pickup: the card lifts from its place. The source card is out of its lane.
    await expect(ana).toHaveAttribute('data-drag-phase', 'dragging')
    await expect(preview(ana)).toHaveAttribute('data-lifted', '')
    await expect(preview(ana)).toContainText('Ship the demos')
    await expect(card(ana, 'Ship the demos').locator('.lt-board-card').first()).toHaveCSS(
      'visibility',
      'hidden',
    )
    const slot = ana.locator('.lt-board-drop-slot')
    await expect(slot).toHaveCount(1)
    await expect(lane(ana, 'To do')).toHaveAttribute('data-drop-target', '')
    const first = await box(slot)
    expect(Math.abs(first.y - from.y)).toBeLessThanOrEqual(1)
    expect(Math.abs(first.height - from.height)).toBeLessThanOrEqual(1)
    await expect(ana.locator('.lt-board-drop-line')).toHaveCount(0)

    // Move: the cards of the target lane slide down to open a gap of the height of the card.
    const relay = card(ana, 'Build the relay')
    const before = await box(relay.locator('.lt-board-card'))
    await moveBefore(page, ana, 'Build the relay')
    await expect(lane(ana, 'Doing')).toHaveAttribute('data-drop-target', '')
    await expect(lane(ana, 'To do')).not.toHaveAttribute('data-drop-target')
    await expect(lane(ana, 'Doing').locator('.lt-board-drop-slot')).toHaveCount(1)
    await expect
      .poll(async () => (await box(relay.locator('.lt-board-card'))).y - before.y)
      .toBeGreaterThan(from.height)
    const gap = await box(ana.locator('.lt-board-drop-slot'))
    expect(Math.abs(gap.y - before.y)).toBeLessThanOrEqual(1)
    expect(Math.abs(gap.height - from.height)).toBeLessThanOrEqual(1)
    await shot(page, 'board-gap')
    await page.mouse.up()
  })

  test('the motion has the values of the design', async ({ page }) => {
    const [ana] = await demo(page)
    await pickUp(page, ana, 'Ship the demos')
    const lifted = preview(ana).locator('.inlay-board-card')

    // The pickup: a scale of 1.04, an accent border, and 0.2s with a small overshoot.
    await expect(lifted).toHaveCSS('animation-duration', '0.2s')
    await expect(lifted).toHaveCSS('animation-timing-function', 'cubic-bezier(0.2, 0.9, 0.3, 1.1)')
    await expect(lifted).toHaveCSS('border-top-color', 'rgba(52, 211, 153, 0.45)')
    // The pointer is still after a small move to the right: the card has the rest angle of 1.8deg
    // in the direction of that move, and the scale of 1.04.
    await expect
      .poll(async () => {
        const [a, b] = (await style(lifted, 'transform')).match(/-?[\d.]+/g)?.map(Number) ?? []
        return [
          Math.round(Math.hypot(a ?? 0, b ?? 0) * 100) / 100,
          Math.round(Math.atan2(b ?? 0, a ?? 1) * (180 / Math.PI) * 10) / 10,
        ]
      })
      .toEqual([1.04, 1.8])

    // The other cards slide in 240ms.
    const other = card(ana, 'Build the relay').locator('.lt-board-card')
    await expect(other).toHaveCSS('transition-property', 'transform')
    await expect(other).toHaveCSS('transition-duration', '0.24s')
    await expect(other).toHaveCSS('transition-timing-function', EASE)
    // The slot fades in, and the lane changes its tint in 0.18s.
    await expect(ana.locator('.lt-board-drop-slot')).toHaveCSS('animation-duration', '0.16s')
    await expect(lane(ana, 'Doing')).toHaveCSS('transition-duration', '0.18s')

    // A fast move to the right: the card tilts in the direction of the move.
    await moveFastAndTilt(page, ana)

    // The put-down: the preview moves to the slot in 230ms, with no overshoot.
    await moveBefore(page, ana, 'Build the relay')
    await page.mouse.up()
    await expect(preview(ana)).toHaveAttribute('data-dropping', '')
    await expect(preview(ana)).toHaveCSS('transition-duration', '0.23s')
    await expect(preview(ana)).toHaveCSS('transition-timing-function', EASE)
    await expect(preview(ana)).toHaveCount(0)

    // Landed: the card presses down and an accent ring fades out in 550ms.
    const landed = ana.locator('.lt-board-card[data-landed] > .inlay-board-card')
    await expect(landed).toContainText('Ship the demos')
    await expect(landed).toHaveCSS('animation-duration', '0.55s')
    await expect(landed).toHaveCSS('animation-timing-function', EASE)
    await expect(ana.locator('[data-landed]')).toHaveCount(0, { timeout: 3000 })
  })

  test('the card lands in the gap, and the other pane sees the move', async ({ page }) => {
    const [ana, ben] = await demo(page)
    await pickUp(page, ana, 'Ship the demos')
    await moveBefore(page, ana, 'Build the relay')
    await page.mouse.up()
    await expect(preview(ana)).toHaveCount(0)
    await expect(ana).not.toHaveAttribute('data-drag-phase')
    await expect(ana.locator('.lt-board-drop-slot')).toHaveCount(0)
    await expect(titles(ana, 'Doing')).toHaveText(['Ship the demos', 'Build the relay'])
    await expect(titles(ben, 'Doing')).toHaveText(['Ship the demos', 'Build the relay'])
    await expect(titles(ben, 'To do')).toHaveText([
      'Record the demo video',
      'Write the release notes',
    ])
    // The card keeps its fields on the board of Ben.
    const moved = card(ben, 'Ship the demos')
    await expect(moved.locator('[data-test-inlay-board-card-tag]')).toHaveText(['Site', 'Q/A'])
    await expect(moved.locator('[data-test-inlay-board-card-assignee]')).toHaveText('AO')
    await expect(moved.locator('[data-test-inlay-board-card-due]')).toHaveText('Jan 8')
    await shot(page, 'board-landed')
  })

  test('Escape cancels a drag: the card goes back, and the other pane sees no move', async ({
    page,
  }) => {
    const [ana, ben] = await demo(page)
    await pickUp(page, ana, 'Ship the demos')
    await moveBefore(page, ana, 'Build the relay')
    await page.keyboard.press('Escape')
    await page.mouse.up()
    await expect(preview(ana)).toHaveCount(0)
    await expect(titles(ana, 'Doing')).toHaveText(['Build the relay'])
    await expect(titles(ben, 'Doing')).toHaveText(['Build the relay'])
  })

  test('the keyboard moves a card, and the card lands', async ({ page }) => {
    const [ana, ben] = await demo(page)
    await recordLanding(ana)
    await card(ana, 'Ship the demos').focus()
    await page.keyboard.press('Space')
    await page.keyboard.press('ArrowRight')
    await page.keyboard.press('Space')
    await expect(titles(ben, 'Doing')).toHaveText(['Ship the demos', 'Build the relay'])
    await expect(ana).toHaveAttribute('data-test-landed', /Ship the demos/)
  })

  test('a card that Ana selects has her ring and her name tag on the board of Ben', async ({
    page,
  }) => {
    const [ana, ben] = await demo(page)
    await card(ana, 'Build the relay').click()
    const selected = card(ben, 'Build the relay').locator('[data-test-inlay-board-card]')
    await expect(selected).toHaveAttribute('data-state', 'selected')
    await expect(selected.locator('[data-test-inlay-board-card-ring]')).toHaveText('Ana')
    // The ring is 2px at the edge of the card, as on the artboard, in the colour of Ana.
    const ring = await selected.getAttribute('data-ring')
    const [r, g, b] = [1, 3, 5].map(at => parseInt((ring ?? '').slice(at, at + 2), 16))
    await expect(selected).toHaveCSS('box-shadow', `rgb(${r}, ${g}, ${b}) 0px 0px 0px 2px`)
  })

  test('a typed due date goes to the other pane only when it is complete', async ({ page }) => {
    const [ana, ben] = await demo(page)
    await card(ana, 'Record the demo video').click()
    const field = page.getByRole('group', { name: 'Selected card of Ana' }).getByLabel('Due')
    const due = (pane: Locator) =>
      card(pane, 'Record the demo video').locator('[data-test-inlay-board-card-due]')
    await field.focus()
    // Chrome sends `input` and `change` at each key of the year: 0002, 0020, 0202, then 2027.
    await page.keyboard.type('02032027')
    await expect(field).toHaveValue('2027-02-03')
    await expect(due(ben)).toHaveCount(0)
    await expect(due(ana)).toHaveCount(0)
    // The person leaves the field: the date is complete. (Tab goes to the calendar button first.)
    await field.blur()
    await expect(due(ben)).toHaveText('Feb 3')
    await expect(due(ana)).toHaveText('Feb 3')

    // Enter also completes a typed date.
    await field.focus()
    await page.keyboard.type('04052027')
    await expect(due(ben)).toHaveText('Feb 3')
    await page.keyboard.press('Enter')
    await expect(due(ben)).toHaveText('Apr 5')

    // A date from the calendar of the browser has no keys, so it goes at once.
    await field.fill('2027-06-07')
    await expect(due(ben)).toHaveText('Jun 7')
  })

  test('the lanes and the cards have the sizes of the design', async ({ page }) => {
    const [ana] = await demo(page)
    const todo = lane(ana, 'To do')
    await expect(todo).toHaveCSS('border-radius', '0px')
    await expect(todo).toHaveCSS('padding', '14px')
    await expect(todo).toHaveCSS('border-top-width', '0px')
    const item = card(ana, 'Ship the demos').locator('[data-test-inlay-board-card]')
    await expect(item).toHaveCSS('border-radius', '8px')
    await expect(item).toHaveCSS('padding', '12px')
    await expect(item).toHaveCSS('border-top-width', '1px')
    await expect(item.locator('[data-test-inlay-board-card-title]')).toHaveCSS('font-size', '14px')
    await expect(item.locator('[data-test-inlay-board-card-assignee]')).toHaveCSS('width', '22px')
    // The cards of a lane are 10px apart.
    const one = await box(card(ana, 'Ship the demos').locator('.lt-board-card'))
    const two = await box(card(ana, 'Record the demo video').locator('.lt-board-card'))
    expect(Math.round(two.y - (one.y + one.height))).toBe(10)
  })
})

test.describe('the board demo in the dark scheme', () => {
  test('the lanes, the cards and the accent have the dark colours', async ({ page }) => {
    const [ana] = await demo(page)
    await expect(page.locator('html')).toHaveClass(/dark/)
    const item = card(ana, 'Ship the demos').locator('[data-test-inlay-board-card]')
    // The design: the lane and the text have the tokens of Joinery, as the page around them. A
    // card is lighter than its lane.
    const under = await colour(lane(ana, 'To do'), 'background-color')
    const paper = await colour(item, 'background-color')
    expect(near(under, await token(ana, '--card'))).toBe(true)
    expect(near(await colour(item, 'color'), await token(ana, '--foreground'))).toBe(true)
    expect(paper[0]).toBeGreaterThan(under[0] ?? 255)
    expect(contrast(await colour(item, 'color'), paper)).toBeGreaterThanOrEqual(4.5)
    await pickUp(page, ana, 'Ship the demos')
    await moveBefore(page, ana, 'Build the relay')
    // The accent of Inlay in the dark scheme is #34d399.
    await expect
      .poll(async () =>
        near(await colour(lane(ana, 'Doing'), 'background-color'), [19, 37, 30, 255]),
      )
      .toBe(true)
    const slot = ana.locator('.lt-board-drop-slot')
    // The slot is the accent with an alpha of 0.12, and its line has an alpha of 0.45.
    await expect(slot).toHaveCSS('background-color', 'rgba(52, 211, 153, 0.12)')
    await expect(slot).toHaveCSS('box-shadow', /^rgba\(52, 211, 153, 0\.45\) /)
    await shot(page, 'board-dark-drag')
    await page.mouse.up()
  })
})

test.describe('the board demo in the light scheme', () => {
  test('the lanes, the cards and the accent have the light colours', async ({ page }) => {
    const [ana] = await demo(page)
    // The guide is dark for each reader. The board has its light colours in a light page.
    // A lane goes to its new colour in a transition, so the test waits for the end of it.
    await page.locator('html').evaluate(async root => {
      root.setAttribute('data-scheme', 'light')
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
      const ends = document
        .getAnimations()
        .filter(one => Number.isFinite(one.effect?.getComputedTiming().endTime))
      await Promise.allSettled(ends.map(one => one.finished))
    })
    await expect(page.locator('html')).not.toHaveClass(/dark/)
    const item = card(ana, 'Ship the demos').locator('[data-test-inlay-board-card]')
    // The design: each colour is a token of Joinery, as the page around the board.
    const under = await colour(lane(ana, 'To do'), 'background-color')
    const paper = await colour(item, 'background-color')
    expect(near(under, await token(ana, '--muted'))).toBe(true)
    expect(near(paper, await token(ana, '--background'))).toBe(true)
    expect(near(await colour(item, 'border-top-color'), await token(ana, '--border'))).toBe(true)
    expect(near(await colour(item, 'color'), await token(ana, '--foreground'))).toBe(true)
    expect(contrast(await colour(item, 'color'), paper)).toBeGreaterThanOrEqual(4.5)
    await pickUp(page, ana, 'Ship the demos')
    await moveBefore(page, ana, 'Build the relay')
    // The accent of Inlay in the light scheme is #047857.
    await expect
      .poll(async () =>
        near(await colour(lane(ana, 'Doing'), 'background-color'), [230, 244, 238, 255]),
      )
      .toBe(true)
    const slot = ana.locator('.lt-board-drop-slot')
    // The slot is the accent with an alpha of 0.1, and its line has an alpha of 0.4.
    await expect(slot).toHaveCSS('background-color', 'rgba(4, 120, 87, 0.1)')
    await expect(slot).toHaveCSS('box-shadow', /^rgba\(4, 120, 87, 0\.4\) /)
    await shot(page, 'board-light-drag')
    await page.mouse.up()
  })
})

test.describe('the board demo with reduced motion', () => {
  test.use({ reducedMotion: 'reduce' })

  test('there is no animation and no wait: the drop moves the card at once', async ({ page }) => {
    const [ana, ben] = await demo(page)
    await pickUp(page, ana, 'Ship the demos')
    const lifted = preview(ana).locator('.inlay-board-card')
    await expect(lifted).toHaveCSS('animation-name', 'none')
    await expect(lifted).toHaveCSS('transition-duration', '0s')
    await moveBefore(page, ana, 'Build the relay')
    const other = card(ana, 'Build the relay').locator('.lt-board-card')
    await expect(other).toHaveCSS('transition-duration', '0s')
    await expect(ana.locator('.lt-board-drop-slot')).toHaveCSS('animation-name', 'none')
    // The gap is open with no slide.
    const gap = await box(ana.locator('.lt-board-drop-slot'))
    expect((await box(other)).y).toBeGreaterThan(gap.y + gap.height - 1)

    // No put-down: the board has no dropping phase, and the card is in its lane at once.
    await ana.evaluate(element => {
      new MutationObserver(() => {
        const phase = element.getAttribute('data-drag-phase') ?? 'idle'
        element.dataset['testPhases'] = `${element.dataset['testPhases'] ?? ''} ${phase}`
      }).observe(element, { attributes: true, attributeFilter: ['data-drag-phase'] })
    })
    await page.mouse.up()
    await expect(titles(ana, 'Doing')).toHaveText(['Ship the demos', 'Build the relay'])
    await expect(titles(ben, 'Doing')).toHaveText(['Ship the demos', 'Build the relay'])
    expect(await ana.getAttribute('data-test-phases')).not.toContain('dropping')
    const landed = ana.locator('.lt-board-card[data-landed] > .inlay-board-card')
    await expect(landed).toHaveCSS('animation-name', 'none')
  })

  test('the lifted card does not tilt and does not grow', async ({ page }) => {
    const [ana] = await demo(page)
    await pickUp(page, ana, 'Ship the demos')
    const lifted = preview(ana).locator('.inlay-board-card')
    /** The scale and the angle (deg) of the transform of the lifted card. */
    const pose = async () => {
      const transform = await style(lifted, 'transform')
      const [a, b] = transform.match(/-?[\d.]+/g)?.map(Number) ?? [1, 0]
      return [Math.hypot(a ?? 1, b ?? 0), Math.atan2(b ?? 0, a ?? 1) * (180 / Math.PI)]
    }
    // The pointer is still: no rest angle and no larger scale.
    await expect(preview(ana)).toHaveAttribute('data-lifted', '')
    expect(await pose()).toEqual([1, 0])
    // A fast move to the right: Lattice gives a tilt, and the card stays level.
    await moveFastAndTilt(page, ana)
    expect(await pose()).toEqual([1, 0])
    // The card still shows that it is lifted: the accent border and the deep shadow.
    await expect(lifted).toHaveCSS('border-top-color', 'rgba(52, 211, 153, 0.45)')
    expect(await style(lifted, 'box-shadow')).toContain('0px 24px 48px -10px')
    await page.mouse.up()
  })
})

test.describe('the board demo at the width of a phone', () => {
  test.use({ viewport: { width: 390, height: 844 } })

  test('each lane keeps its width, and the board scrolls to the side', async ({ page }) => {
    const [ana] = await demo(page)
    const todo = await box(lane(ana, 'To do'))
    expect(todo.width).toBeGreaterThanOrEqual(250)
    const scroller = ana.locator('xpath=ancestor::*[contains(@class, "inlay-board")][1]')
    const [scroll, client] = await scroller.evaluate(el => [el.scrollWidth, el.clientWidth])
    expect(scroll).toBeGreaterThan(client ?? 0)
    await shot(page, 'board-phone')
  })
})
