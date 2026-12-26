// The Form app in a real browser: the column of the questions, the colour and the name of a person
// in a box, a question that a person writes, and the width of a phone. The demo page has two panes
// on one document, so one browser shows two people.
import { expect, test } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'

const app = (page: Page, name: string) => page.getByRole('group', { name: `Form app of ${name}` })
const box = async (locator: Locator) => {
  const found = await locator.boundingBox()
  if (!found) throw new Error('The element has no box.')
  return found
}

async function demo(page: Page) {
  await page.goto('/demos/form')
  const [ana, ben] = [app(page, 'Ana'), app(page, 'Ben')]
  for (const one of [ana, ben])
    await expect(one.getByLabel('Where do we eat?')).toBeVisible({ timeout: 30_000 })
  return [ana, ben] as const
}

test('the questions are in one column of 620px, with 28px between them', async ({ page }) => {
  const [ana] = await demo(page)
  await page.getByRole('button', { name: 'Full screen' }).click()
  // The column has 16px of space at each side for a narrow window: measure a field.
  const column = await box(ana.getByLabel('Where do we eat?'))
  expect(Math.round(column.width)).toBe(620)
  const pane = await box(ana)
  const middle = (one: { x: number; width: number }) => one.x + one.width / 2
  expect(Math.abs(middle(column) - middle(pane))).toBeLessThanOrEqual(8)
  const questions = await ana.locator('[data-test-form-answer]').all()
  expect(questions.length).toBeGreaterThanOrEqual(4)
  const boxes = await Promise.all(questions.map(box))
  for (const [index, one] of boxes.entries()) {
    const next = boxes[index + 1]
    if (next) expect(Math.round(next.y - (one.y + one.height))).toBe(28)
  }
  await expect(ana.getByLabel('Where do we eat?')).toHaveCSS('height', '44px')
})

test('the box that Ana types in has her colour and her name for Ben', async ({ page }) => {
  const [ana, ben] = await demo(page)
  await ana.getByLabel('Where do we eat?').click()
  const question = ben.locator('[data-test-form-answer]').first()
  const name = question.locator('[data-test-form-person]')
  await expect(name).toHaveText('Ana')
  const colour = await name.evaluate(element => getComputedStyle(element).backgroundColor)
  await expect(question.getByRole('textbox')).toHaveCSS('border-top-color', colour)
  // The name is in the box, at its end.
  const [one, two] = [await box(question.getByRole('textbox')), await box(name)]
  expect(two.x + two.width).toBeLessThanOrEqual(one.x + one.width)
  expect(two.y).toBeGreaterThanOrEqual(one.y)
  await page.keyboard.type('!')
  await expect(ben.getByLabel('Where do we eat?')).toHaveValue(/!$/)
})

test('Ana writes a question of her own, and Ben answers it', async ({ page }) => {
  const [ana, ben] = await demo(page)
  await expect(ben.locator('[data-test-form-status]')).toContainText(/\d of 4 answered/)
  await ana.getByRole('button', { name: 'Edit questions' }).click()
  await ana.getByRole('button', { name: 'Add a question' }).click()
  await page.keyboard.type('Who pays?')
  await expect(ben.getByLabel('Who pays?')).toBeVisible()
  await expect(ben.locator('[data-test-form-status]')).toContainText('of 5 answered')
  await ben.getByLabel('Who pays?').fill('The team')
  await ana.getByRole('button', { name: 'Fill in' }).click()
  await expect(ana.getByLabel('Who pays?')).toHaveValue('The team')
})

test.describe('at the width of a phone', () => {
  test.use({ viewport: { width: 390, height: 844 } })
  test('the page is not wider than the phone, and each control is 44px high', async ({ page }) => {
    const [ana] = await demo(page)
    const width = () => page.evaluate(() => document.documentElement.scrollWidth)
    expect(await width()).toBeLessThanOrEqual(390)
    for (const one of await ana
      .locator('.doc-tools button, .form-app-box input, label:has(input)')
      .all())
      expect((await box(one)).height).toBeGreaterThanOrEqual(44)
    await ana.getByRole('button', { name: 'Edit questions' }).click()
    expect(await width()).toBeLessThanOrEqual(390)
    for (const one of await ana.locator('button, select').all())
      expect((await box(one)).height).toBeGreaterThanOrEqual(44)
  })
})
