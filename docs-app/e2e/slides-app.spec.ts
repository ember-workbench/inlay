// The Slides app in a real browser: a new slide, the menu of a slide, the small pictures, the slide in
// the middle, a drag, and the width of a phone. The demo page has two panes on one document, so one
// browser shows two people.
import { expect, test } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'

const pane = (page: Page, name: string) => page.getByRole('group', { name: `Pane of ${name}` })
const slides = (one: Locator) => one.locator('[data-test-inlay-slides-slide]')
const names = (one: Locator) =>
  slides(one).evaluateAll(all => all.map(slide => slide.getAttribute('aria-label')))
const box = async (locator: Locator) => {
  const found = await locator.boundingBox()
  if (!found) throw new Error('The element has no box.')
  return found
}

async function demo(page: Page) {
  await page.goto('/demos/slides')
  const [ana, ben] = [pane(page, 'Ana'), pane(page, 'Ben')]
  for (const one of [ana, ben]) await expect(slides(one)).toHaveCount(3, { timeout: 30_000 })
  return [ana, ben] as const
}

test('New slide opens the new slide, and a person types its title and then its text', async ({
  page,
}) => {
  const [ana, ben] = await demo(page)
  await ana.getByRole('button', { name: 'New slide' }).click()
  await page.keyboard.type('41 minutes')
  await expect(ana.getByLabel('Slide title')).toHaveValue('41 minutes')
  await ana.locator('[data-test-demo-rich-text] [role="textbox"]').click()
  await page.keyboard.type('from the page to a copy.')
  await expect(ana.getByLabel('Slide title')).toHaveValue('41 minutes')
  await slides(ben).nth(3).click()
  await expect(ben.getByLabel('Slide title')).toHaveValue('41 minutes')
  await expect(ben.locator('[data-test-demo-rich-text]')).toContainText('from the page to a copy.')
  // The small slide is a picture of the real one.
  await expect(ana.locator('.inlay-slides-picture').nth(3)).toContainText(
    'from the page to a copy.',
  )
})

test('the menu of a slide duplicates, moves and deletes it, with an undo', async ({ page }) => {
  const [ana, ben] = await demo(page)
  // The narrow window of the page has one menu, below the slide. Full screen has one on each slide.
  await page.getByRole('button', { name: 'Full screen' }).click()
  const act = async (number: number, action: string) => {
    await slides(ana)
      .nth(number - 1)
      .hover()
    await ana
      .getByRole('button', { name: `Actions of slide ${number}` })
      .first()
      .click()
    await page.getByRole('menuitem', { name: action }).click()
  }
  await act(1, 'Duplicate')
  await expect.poll(() => names(ben)).toEqual(['Intro', 'Intro', 'Plan', 'Ship'])
  await act(4, 'Move up')
  await expect.poll(() => names(ben)).toEqual(['Intro', 'Intro', 'Ship', 'Plan'])
  await act(3, 'Delete')
  await expect.poll(() => names(ben)).toEqual(['Intro', 'Intro', 'Plan'])
  await ana.getByRole('group', { name: 'Deleted' }).getByRole('button', { name: 'Undo' }).click()
  await expect.poll(() => names(ben)).toEqual(['Intro', 'Intro', 'Ship', 'Plan'])
})

test('a drag of a small slide moves it for the two people', async ({ page }) => {
  const [ana, ben] = await demo(page)
  await slides(ana)
    .nth(2)
    .dragTo(slides(ana).nth(0), { targetPosition: { x: 40, y: 8 } })
  await expect.poll(() => names(ben)).toEqual(['Ship', 'Intro', 'Plan'])
})

test('the slide is in the middle of the free space, in the shape 16 to 9', async ({ page }) => {
  const [ana] = await demo(page)
  await page.getByRole('button', { name: 'Full screen' }).click()
  const space = await box(ana.locator('.inlay-slides-body'))
  const slide = await box(ana.locator('.deck-slide'))
  const above = slide.y - space.y
  const below = space.y + space.height - (slide.y + slide.height)
  expect(Math.abs(above - below)).toBeLessThanOrEqual(2)
  expect(slide.width / slide.height).toBeCloseTo(16 / 9, 1)
})

test.describe('at the width of a phone', () => {
  test.use({ viewport: { width: 390, height: 844 } })
  test('the page is not wider than the phone, and the menu is 44px', async ({ page }) => {
    const [ana] = await demo(page)
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
    const menu = await box(ana.locator('.inlay-slides-foot .inlay-slides-more'))
    expect(menu.height).toBeGreaterThanOrEqual(44)
    expect(menu.width).toBeGreaterThanOrEqual(44)
  })
})
