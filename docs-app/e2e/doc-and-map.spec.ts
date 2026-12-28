// The Docs app, the Map app and the Poll in a real browser: a comment on a text that moves with the
// edits of the other person, the list at the side of the map, and the colours of the poll. A demo
// page has two panes on one document, so one browser shows two people.
import { expect, test } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'
import { CREDIT, answerForMapService } from './map-service'

let styles: string[] = []
test.beforeEach(async ({ context }) => {
  styles = await answerForMapService(context)
})

const pane = (page: Page, name: string) => page.getByRole('group', { name: `Pane of ${name}` })
const box = async (locator: Locator) => {
  const found = await locator.boundingBox()
  if (!found) throw new Error('The element has no box.')
  return found
}
const pageWidth = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth)

async function open(page: Page, kind: string, ready: (one: Locator) => Locator) {
  await page.goto(`/demos/${kind}`)
  const [ana, ben] = [pane(page, 'Ana'), pane(page, 'Ben')]
  for (const one of [ana, ben]) await expect(ready(one)).toBeVisible({ timeout: 30_000 })
  return [ana, ben] as const
}

test.describe('the doc', () => {
  const doc = (page: Page) =>
    open(page, 'docs', one => one.getByRole('textbox', { name: /^Document of/ }))
  const button = (one: Locator, name: string | RegExp) =>
    one.getByRole('button', { name, exact: true })
  /** Selects the word `Measure` of the sample. */
  const selectWord = async (one: Locator) => {
    const word = await one.getByText('Measure the latency').evaluate(element => {
      const text = document.createTreeWalker(element, NodeFilter.SHOW_TEXT).nextNode()
      const range = document.createRange()
      if (text) range.setStart(text, 0)
      if (text) range.setEnd(text, 7)
      const { x, y, width, height } = range.getBoundingClientRect()
      return { x: x + width / 2, y: y + height / 2 }
    })
    await one.page().mouse.dblclick(word.x, word.y)
  }

  test('with no comment, the text has the full width of the window', async ({ page }) => {
    const [ana] = await doc(page)
    const [app, text] = [
      await box(ana.locator('.doc-app')),
      await box(ana.locator('.doc-app-page')),
    ]
    expect(Math.abs(app.width - text.width)).toBeLessThanOrEqual(1)
    await button(ana, 'Comment').click()
    await expect(ana.getByRole('complementary', { name: 'Comments of Ana' })).toBeVisible()
  })

  test('the text is quiet when two people have a caret and nobody types', async ({ page }) => {
    const [ana, ben] = await doc(page)
    await selectWord(ana)
    await button(ana, 'Comment').click()
    await page.keyboard.type('With which tool?')
    await page.keyboard.press('Enter')
    await ben.getByText('Write the guide pages').click()
    // An editor that draws its marks again and again takes the click from the mark.
    const drawn = () =>
      page.evaluate(async () => {
        let count = 0
        const seen = new MutationObserver(changes => (count += changes.length))
        for (const editor of document.querySelectorAll('.demo-rich-text-editor'))
          seen.observe(editor, { childList: true, characterData: true, subtree: true })
        await new Promise(done => setTimeout(done, 500))
        seen.disconnect()
        return count
      })
    await expect.poll(drawn).toBe(0)
  })

  test('the mark of a comment has the colour of its person, and it moves with the text', async ({
    page,
  }) => {
    const [ana, ben] = await doc(page)
    await ana.getByText('Measure the latency').scrollIntoViewIfNeeded()
    await selectWord(ana)
    await button(ana, 'Comment').click()
    await page.keyboard.type('With which tool?')
    await page.keyboard.press('Enter')
    const mark = ben.locator('[data-test-doc-mark]')
    await expect(mark).toHaveText('Measure')
    const shadow = await mark.evaluate(element => ({
      line: getComputedStyle(element).boxShadow,
      person: element.style.getPropertyValue('--doc-mark'),
    }))
    const [r, g, b] = [1, 3, 5].map(at => parseInt(shadow.person.slice(at, at + 2), 16))
    expect(shadow.line).toContain(`rgb(${r}, ${g}, ${b})`)
    // Ben writes before the word: the mark stays on the word for the two people.
    await ben.getByText('Measure the latency').click()
    await page.keyboard.press('Home')
    await page.keyboard.type('First: ')
    // The caret of Ben is in the line, so his name is a part of its text.
    await expect(ana.getByRole('listitem').filter({ hasText: 'latency' })).toContainText('First: ')
    await expect(ana.locator('[data-test-doc-mark]')).toHaveText('Measure')
    await expect(mark).toHaveText('Measure')
    // A click on the mark opens the comment.
    await mark.click()
    await expect(ben.getByRole('complementary')).toContainText('With which tool?')
    await expect(button(ben, '1 comment')).toBeVisible()
  })
})

test.describe('the map', () => {
  const map = (page: Page) => open(page, 'map', one => one.locator('canvas'))
  const row = (one: Locator, name: string) => one.getByRole('button', { name }).first()

  test('the tools and the list do not cover the map', async ({ page }) => {
    const [ana] = await map(page)
    await page.getByRole('button', { name: 'Full screen' }).click()
    const canvas = await box(ana.locator('.maplibregl-map'))
    const tools = await box(ana.getByRole('toolbar', { name: 'Draw mode' }))
    const list = await box(ana.locator('.inlay-map-card'))
    expect(tools.y + tools.height).toBeLessThanOrEqual(canvas.y + 1)
    expect(list.x).toBeGreaterThanOrEqual(canvas.x + canvas.width - 1)
    expect(Math.round(list.width)).toBe(280)
    // The headings of the guide do not change the heading of the list.
    const head = ana.locator('.inlay-map-card-head')
    await expect(head).toHaveCSS('font-size', '14px')
    await expect(head).toHaveCSS('margin', '0px')
    await expect(head).toHaveCSS('padding', '14px 16px')
  })

  test('the streets have the dark style, and the credit of the data shows', async ({ page }) => {
    const [ana] = await map(page)
    await expect.poll(() => [...new Set(styles)]).toEqual(['/styles/dark'])
    const credit = ana.locator('.maplibregl-ctrl-attrib')
    await expect(credit).toContainText(CREDIT)
    // Nothing covers it, also not the zoom.
    await credit.getByText(CREDIT).click({ trial: true })
    await page.screenshot({ path: test.info().outputPath('map.png') })
  })

  test('a new scheme of the page changes the streets, and keeps the camera and the features', async ({
    page,
  }) => {
    const [ana] = await map(page)
    const camera = () => ana.locator('[data-test-inlay-map]').getAttribute('data-camera')
    await page.getByRole('button', { name: 'Full screen' }).click()
    await row(ana, 'Lunch').click()
    await expect.poll(async () => (await camera()) ?? '').toContain('-123.12')
    const before = await camera()
    await expect.poll(() => [...new Set(styles)]).toEqual(['/styles/dark'])
    await page.evaluate(() => (document.documentElement.dataset['scheme'] = 'light'))
    await expect.poll(() => [...new Set(styles)]).toEqual(['/styles/dark', '/styles/positron'])
    await expect(ana.locator('.maplibregl-ctrl-attrib')).toContainText(CREDIT)
    expect(await camera()).toBe(before)
    await expect(ana.locator('[data-test-inlay-map-feature]')).toHaveCount(3)
    await expect(ana.getByText('The map did not load')).toHaveCount(0)
  })

  test('with no answer of the service, the map says so and the features stay', async ({
    page,
    context,
  }) => {
    await context.unrouteAll()
    const [ana] = await map(page)
    await expect(ana.getByText('The map did not load')).toBeVisible()
    await expect(ana.getByRole('button', { name: 'Try again' })).toBeVisible()
    await expect(ana.locator('[data-test-inlay-map-feature]')).toHaveCount(3)
  })

  test('a row selects its feature and moves the map to it, and Delete has an undo', async ({
    page,
  }) => {
    const [ana, ben] = await map(page)
    const camera = () => ana.locator('[data-test-inlay-map]').getAttribute('data-camera')
    await page.getByRole('button', { name: 'Full screen' }).click()
    await row(ana, 'Lunch').click()
    await expect(row(ana, 'Lunch')).toHaveAttribute('aria-pressed', 'true')
    const { lng, lat } = JSON.parse((await camera()) ?? '{}') as { lng: number; lat: number }
    expect(lng).toBeCloseTo(-123.12, 3)
    expect(lat).toBeCloseTo(49.29, 3)
    await ana.getByRole('button', { name: 'Delete Lunch' }).click()
    await expect(row(ana, 'Lunch')).toHaveCount(0)
    await expect(ben.locator('[data-test-inlay-map-feature]')).toHaveCount(2)
    await ana.getByRole('button', { name: 'Undo' }).click()
    await expect(ben.locator('[data-test-inlay-map-feature]')).toHaveCount(3)
  })
})

test('the bar of your own vote is neutral, with a dark ring and the count', async ({ page }) => {
  const [ana] = await open(page, 'poll', one => one.locator('[data-test-inlay-poll]'))
  await ana.getByRole('radio').first().click()
  const mine = ana.locator('.inlay-poll-row[data-mine]')
  await expect(mine).toHaveCount(1)
  // Red, green and blue of a neutral colour are near each other. A green bar reads as "correct".
  const spread = await mine.locator('.inlay-poll-bar').evaluate(element => {
    const context = document.createElement('canvas').getContext('2d')
    if (!context) throw new Error('The page has no canvas.')
    context.fillStyle = getComputedStyle(element).backgroundColor
    context.fillRect(0, 0, 1, 1)
    const [r = 0, g = 0, b = 0] = [...context.getImageData(0, 0, 1, 1).data]
    return Math.max(r, g, b) - Math.min(r, g, b)
  })
  expect(spread).toBeLessThanOrEqual(24)
  await expect(mine).toHaveCSS('box-shadow', /inset/)
  await expect(mine.locator('.inlay-poll-count')).toHaveText(/^\d+$/)
})

test.describe('at the width of a phone', () => {
  test.use({ viewport: { width: 390, height: 844 } })

  test('the map keeps its tools at 44px, and the list is below it', async ({ page }) => {
    const [ana] = await open(page, 'map', one => one.locator('canvas'))
    expect(await pageWidth(page)).toBeLessThanOrEqual(390)
    for (const tool of await ana
      .getByRole('toolbar', { name: 'Draw mode' })
      .getByRole('button')
      .all())
      expect((await box(tool)).height).toBeGreaterThanOrEqual(44)
    const toggle = ana.getByRole('button', { name: /^On the map/ })
    const canvas = await box(ana.locator('.maplibregl-map'))
    expect((await box(toggle)).y).toBeGreaterThanOrEqual(canvas.y + canvas.height - 1)
    await toggle.click()
    await expect(ana.getByRole('button', { name: 'Lunch' })).toBeVisible()
  })

  test('the comments of a doc are a sheet in the window', async ({ page }) => {
    const [ana] = await open(page, 'docs', one =>
      one.getByRole('textbox', { name: /^Document of/ }),
    )
    await ana.getByRole('button', { name: 'Comment', exact: true }).click()
    const sheet = await box(ana.getByRole('complementary'))
    expect(sheet.x).toBeGreaterThanOrEqual(0)
    expect(sheet.x + sheet.width).toBeLessThanOrEqual(390)
    expect(await pageWidth(page)).toBeLessThanOrEqual(390)
    const close = ana.getByRole('button', { name: 'Close the comments' })
    expect((await box(close)).height).toBeGreaterThanOrEqual(44)
    await close.click()
    await expect(ana.getByRole('complementary')).toHaveCount(0)
  })
})
