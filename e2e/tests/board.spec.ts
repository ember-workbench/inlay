// The boards of the design (docs/design/board) in the built site: the font Inter. Each board of
// the site is here: the story "Inlay/Board/Two boards", the live demo of the landing page, the
// Board app window and the board that a person presents in a meeting.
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
/** Opens the board and waits for its first card. The board is in the middle of the window. */
async function ready(page: Page, board: BoardPage): Promise<Locator> {
  const lanes = await board.open(page)
  await expect(cardsOf(lanes).first()).toBeVisible({ timeout: 30_000 })
  await cardsOf(lanes)
    .first()
    .evaluate(card => card.scrollIntoView({ block: 'center' }))
  return lanes
}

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
