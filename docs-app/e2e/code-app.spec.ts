// The Code app in a real browser: the tabs of the files, the line numbers, the four colours with
// their contrast, and the name at the caret of a person. The demo page has two panes on one
// document, so one browser shows two people.
import { expect, test } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'

const pane = (page: Page, name: string) => page.getByRole('group', { name: `Pane of ${name}` })
const box = async (locator: Locator) => {
  const found = await locator.boundingBox()
  if (!found) throw new Error('The element has no box.')
  return found
}

async function demo(page: Page) {
  await page.goto('/demos/code')
  const [ana, ben] = [pane(page, 'Ana'), pane(page, 'Ben')]
  for (const one of [ana, ben])
    await expect(one.locator('.cm-line').first()).toBeVisible({ timeout: 30_000 })
  return [ana, ben] as const
}

/** The contrast (WCAG 2) of each colour of the text with the background of the editor. */
const contrasts = (one: Locator) =>
  one.locator('.cm-editor').evaluate(editor => {
    const context = document.createElement('canvas').getContext('2d', { willReadFrequently: true })
    if (!context) throw new Error('The page has no canvas.')
    const light = (colour: string) => {
      context.clearRect(0, 0, 1, 1)
      context.fillStyle = colour
      context.fillRect(0, 0, 1, 1)
      const [r = 0, g = 0, b = 0] = [...context.getImageData(0, 0, 1, 1).data]
        .map(channel => channel / 255)
        .map(channel => (channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4))
      return 0.2126 * r + 0.7152 * g + 0.0722 * b
    }
    let under: Element | null = editor
    while (under && getComputedStyle(under).backgroundColor === 'rgba(0, 0, 0, 0)')
      under = under.parentElement
    const paper = light(under ? getComputedStyle(under).backgroundColor : '#fff')
    const colours = new Set(
      [...editor.querySelectorAll('.cm-line, .cm-line span, .cm-lineNumbers .cm-gutterElement')]
        .filter(element => element.textContent?.trim())
        .map(element => getComputedStyle(element).color),
    )
    return [...colours].map(colour => {
      const [low = 0, high = 0] = [light(colour), paper].sort((a, b) => a - b)
      return { colour, contrast: (high + 0.05) / (low + 0.05) }
    })
  })

for (const colorScheme of ['light', 'dark'] as const)
  test.describe(`in the ${colorScheme} scheme`, () => {
    test.use({ colorScheme })
    test('the keywords, the strings and the text have different colours, each above 4.5:1', async ({
      page,
    }) => {
      const [ana] = await demo(page)
      const found = await contrasts(ana)
      expect(found.length).toBeGreaterThanOrEqual(3)
      for (const { colour, contrast } of found)
        expect(contrast, `the contrast of ${colour}`).toBeGreaterThanOrEqual(4.5)
    })
  })

test('each line has its number in a gutter of 52px, and the line of the caret shows', async ({
  page,
}) => {
  const [ana] = await demo(page)
  const lines = await ana.locator('.cm-line').count()
  const numbers = ana.locator('.cm-lineNumbers .cm-gutterElement:visible')
  await expect(numbers.last()).toHaveText(String(lines))
  const gutter = await box(ana.locator('.cm-gutters'))
  expect(Math.abs(gutter.width - 52)).toBeLessThanOrEqual(1)
  await ana.locator('.cm-line').nth(2).click()
  await expect(ana.locator('.cm-activeLineGutter')).toHaveText('3')
})

test('the import of the sample is a tab that opens, and the tab shows who is in it', async ({
  page,
}) => {
  const [ana, ben] = await demo(page)
  const tab = (one: Locator, name: string) => one.getByRole('tab', { name })
  await tab(ana, 'math.js').click()
  await expect(tab(ana, 'math.js')).toHaveAttribute('aria-selected', 'true')
  await expect(ana.locator('.cm-content')).toContainText('export function')
  await expect(tab(ben, 'math.js').locator('[data-test-code-file-person]')).toHaveText('A')
})

test('the name of Ana shows at her caret while she types, then it goes', async ({ page }) => {
  const [ana, ben] = await demo(page)
  await ana.locator('.cm-line').first().click()
  await page.keyboard.type('// hello ')
  const name = ben.locator('.cm-ySelectionInfo')
  await expect(name).toHaveText('Ana')
  await expect(name).toHaveCSS('opacity', '1')
  await expect(name).toHaveCSS('opacity', '0', { timeout: 6_000 })
  await expect(ben.locator('.cm-ySelectionCaret')).toHaveCount(1)
})

test.describe('at the width of a phone', () => {
  test.use({ viewport: { width: 390, height: 844 } })
  test('the page is not wider than the phone, and each tab is 44px high', async ({ page }) => {
    const [ana] = await demo(page)
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
    for (const tab of await ana.locator('.doc-tools button').all())
      expect((await box(tab)).height).toBeGreaterThanOrEqual(44)
  })
})
