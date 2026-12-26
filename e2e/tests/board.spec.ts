// The boards of the design (docs/design/board) in the built site: the font Inter, the angle of a
// lifted card, and the shadow of a lifted card. Each board of the site is here: the story
// "Inlay/Board/Two boards", the live demo of the landing page, the Board app window and the board
// that a person presents in a meeting.
import { expect, test as it } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'
import { story } from './setup-page'

/** Opens a board of the site and gives the board (the element with the lanes). */
interface BoardPage {
  name: string
  open(page: Page): Promise<Locator>
}

const lanesOf = (page: Page, name: string) => page.getByRole('region', { name })

const BOARDS: BoardPage[] = [
  {
    name: 'the story of the board',
    async open(page) {
      await page.goto(story('Inlay/Board/Two boards'))
      return page.locator('.inlay-board').first()
    },
  },
  {
    name: 'the live demo of the landing page',
    async open(page) {
      await page.goto('guide/#hero')
      return lanesOf(page, 'Board of Ana')
    },
  },
  {
    name: 'the Board app window',
    async open(page) {
      await page.goto('guide/demos/board')
      return lanesOf(page, 'Lanes of Ana')
    },
  },
  {
    name: 'the board of a meeting',
    async open(page) {
      await page.goto('guide/demos/meeting')
      const ben = page.getByRole('group', { name: 'Pane of Ben' })
      await ben.getByRole('tab', { name: 'Documents' }).click()
      await ben.getByRole('button', { name: 'Present The plan' }).click()
      return lanesOf(page, 'The plan of Ana')
    },
  },
]

const cardsOf = (board: Locator) => board.locator('.lt-list-item .lt-board-card')
const preview = (board: Locator) => board.locator('.lt-board-drag-preview')

const box = async (locator: Locator) => {
  const found = await locator.boundingBox()
  if (!found) throw new Error('The element has no box.')
  return found
}

/** Opens the board and waits for its first card. The board is in the middle of the window. */
async function ready(page: Page, board: BoardPage): Promise<Locator> {
  const lanes = await board.open(page)
  await expect(cardsOf(lanes).first()).toBeVisible({ timeout: 30_000 })
  await cardsOf(lanes)
    .first()
    .evaluate(card => card.scrollIntoView({ block: 'center' }))
  return lanes
}

/** Presses the pointer on the first card and moves it straight down: the drag starts. */
async function liftStraight(page: Page, lanes: Locator, down: number) {
  const from = await box(cardsOf(lanes).first())
  const x = from.x + from.width / 2
  const y = from.y + from.height / 2
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x, y + down, { steps: 12 })
  await expect(preview(lanes)).toHaveAttribute('data-lifted', '')
  return { x, y: y + down }
}

/** The angle (deg) of the transform of an element, to one decimal. */
const angle = (locator: Locator) =>
  locator.evaluate(element => {
    const [a, b] = getComputedStyle(element)
      .transform.match(/-?[\d.e]+/g)
      ?.map(Number) ?? [1, 0]
    return Math.round(Math.atan2(b ?? 0, a ?? 1) * (180 / Math.PI) * 10) / 10
  })

/** The mean brightness (0 to 255) of a part of the page, from a picture of the page. */
async function brightness(
  page: Page,
  clip: { x: number; y: number; width: number; height: number },
) {
  const picture = (await page.screenshot({ clip })).toString('base64')
  return page.evaluate(async data => {
    const image = new Image()
    image.src = `data:image/png;base64,${data}`
    await image.decode()
    const canvas = document.createElement('canvas')
    canvas.width = image.width
    canvas.height = image.height
    const context = canvas.getContext('2d')
    if (!context) throw new Error('The page has no canvas.')
    context.drawImage(image, 0, 0)
    const pixels = context.getImageData(0, 0, image.width, image.height).data
    let sum = 0
    for (let at = 0; at < pixels.length; at += 4)
      sum += ((pixels[at] ?? 0) + (pixels[at + 1] ?? 0) + (pixels[at + 2] ?? 0)) / 3
    return sum / (pixels.length / 4)
  }, picture)
}

/** The bottom edge (px) of the nearest element around `element` that clips what it contains. */
const clipBottom = (element: Locator) =>
  element.evaluate(start => {
    let bottom = Infinity
    for (let el = start.parentElement; el; el = el.parentElement) {
      const style = getComputedStyle(el)
      if (style.overflowX !== 'visible' || style.overflowY !== 'visible')
        bottom = Math.min(bottom, el.getBoundingClientRect().bottom)
    }
    return Math.min(bottom, window.innerHeight)
  })

it.describe('the font of the board', () => {
  it.use({ colorScheme: 'light', viewport: { width: 1280, height: 900 } })

  for (const board of BOARDS) {
    it(`${board.name}: a card title is in Inter, and the font is loaded`, async ({ page }) => {
      const lanes = await ready(page, board)
      const title = lanes.locator('[data-test-inlay-board-card-title]').first()
      // The board loads Inter from its own files, as the face "Inter Variable".
      await expect(title).toHaveCSS('font-family', /^"Inter Variable"/)
      await expect
        .poll(() =>
          page.evaluate(async () => {
            await document.fonts.ready
            const faces = [...document.fonts].filter(face => face.family === 'Inter Variable')
            return [
              faces.some(face => face.status === 'loaded'),
              document.fonts.check('400 14px "Inter Variable"'),
              document.fonts.check('600 13px "Inter Variable"'),
            ]
          }),
        )
        .toEqual([true, true, true])
    })
  }

  it('the text of the guide around the board does not get the font of the board', async ({
    page,
  }) => {
    await ready(page, BOARDS[2]!)
    await expect(page.locator('main h1').first()).not.toHaveCSS('font-family', /Inter Variable/)
  })
})

it.describe('the lifted card', () => {
  it.use({ colorScheme: 'light', viewport: { width: 1280, height: 900 } })

  for (const board of BOARDS) {
    it(`${board.name}: a straight vertical drag does not tilt the card`, async ({ page }) => {
      const lanes = await ready(page, board)
      await liftStraight(page, lanes, 30)
      const lifted = preview(lanes).locator('.inlay-board-card')
      // The pickup animation is 0.2s, and Lattice sets the tilt to 0 after 90ms with no move.
      await page.waitForTimeout(400)
      expect(await angle(lifted)).toBe(0)
      await page.mouse.up()
    })

    it(`${board.name}: the rest angle is in the direction of the last horizontal move`, async ({
      page,
    }) => {
      const lanes = await ready(page, board)
      const at = await liftStraight(page, lanes, 20)
      const lifted = preview(lanes).locator('.inlay-board-card')
      await page.mouse.move(at.x - 12, at.y, { steps: 2 })
      await expect.poll(() => angle(lifted)).toBe(-1.8)
      await page.mouse.move(at.x, at.y, { steps: 2 })
      await expect.poll(() => angle(lifted)).toBe(1.8)
      await page.mouse.move(at.x, at.y + 30, { steps: 6 })
      await page.waitForTimeout(300)
      expect(await angle(lifted)).toBe(1.8)
      await page.mouse.up()
    })

    it(`${board.name}: a vertical drag with 1px of horizontal jitter does not tilt the card`, async ({
      page,
    }) => {
      const lanes = await ready(page, board)
      const at = await liftStraight(page, lanes, 12)
      const lifted = preview(lanes).locator('.inlay-board-card')
      // A real mouse or finger moves 1px to the left or to the right on some steps.
      for (let step = 1; step <= 16; step++) {
        await page.mouse.move(at.x + (step % 2 === 0 ? 1 : -1), at.y + step * 3)
      }
      await page.mouse.move(at.x, at.y + 50)
      await page.waitForTimeout(400)
      expect(await angle(lifted)).toBe(0)
      await page.mouse.up()
    })

    it(`${board.name}: after a clear horizontal move, the card rests at the angle of that direction`, async ({
      page,
    }) => {
      const lanes = await ready(page, board)
      const at = await liftStraight(page, lanes, 12)
      const lifted = preview(lanes).locator('.inlay-board-card')
      await page.mouse.move(at.x + 20, at.y + 6, { steps: 4 })
      // Then jitter of 1px in the other direction: the rest angle stays.
      await page.mouse.move(at.x + 19, at.y + 12)
      await page.mouse.move(at.x + 20, at.y + 18)
      await page.mouse.move(at.x + 19, at.y + 24)
      await page.waitForTimeout(400)
      expect(await angle(lifted)).toBe(1.8)
      await page.mouse.up()
    })

    it(`${board.name}: the shadow of the lifted card is not cut`, async ({ page }) => {
      const lanes = await ready(page, board)
      const card = cardsOf(lanes).first()
      const from = await box(card)
      const edge = await clipBottom(card)
      // The card goes down until its bottom edge is 8px above the clip edge. The pointer stays
      // more than 32px from the edge, so the board does not scroll.
      await liftStraight(page, lanes, edge - 8 - (from.y + from.height))
      await page.waitForTimeout(400)
      const lifted = preview(lanes).locator('.inlay-board-card')
      const at = await box(lifted)
      // Below the clip edge: the page, or the part of the window under the board.
      const strip = { x: at.x + at.width / 4, y: edge + 4, width: at.width / 2, height: 12 }
      const shaded = await brightness(page, strip)
      await page.screenshot({ path: it.info().outputPath('lifted.png') })
      // The shadow of the design is 0 22px 44px -10px: it makes the strip below the edge darker.
      // The same strip with no shadow is the reference, because the lift can open the form of the
      // card there. A cut shadow gives the same strip. Some pages are dark, so the test compares
      // shares.
      // It is a rule of the page, because the meeting renders the lifted card again.
      await page.addStyleTag({
        content:
          '.lt-board-drag-preview .inlay-board-card { transition: none !important; box-shadow: none !important }',
      })
      const plain = await brightness(page, strip)
      expect(shaded).toBeLessThan(plain * 0.9)
      await page.mouse.up()
    })
  }
})
