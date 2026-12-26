// The Board app in a real browser: the editor beside the card, own tags, delete with undo, and
// the lanes that run to the bottom of the pane. The demo page has two panes on one document, so
// one browser shows two people.
import { expect, test } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'

const pane = (page: Page, name: string) => page.getByRole('group', { name: `Pane of ${name}` })
const board = (page: Page, name: string) => page.getByRole('region', { name: `Lanes of ${name}` })
const card = (lanes: Locator, title: string) =>
  lanes.locator('.lt-list-item').filter({ hasText: title })
const editor = (page: Page, name: string) =>
  page.getByRole('group', { name: `Selected card of ${name}` })
const lane = (lanes: Locator, name: string) =>
  lanes.locator('.lt-board-lane').filter({ has: lanes.page().getByRole('listbox', { name }) })

const box = async (locator: Locator) => {
  const found = await locator.boundingBox()
  if (!found) throw new Error('The element has no box.')
  return found
}

/** Opens the demo page and gives the boards of Ana and Ben. */
async function demo(page: Page): Promise<[Locator, Locator]> {
  await page.goto('/demos/board')
  const ana = board(page, 'Ana')
  const ben = board(page, 'Ben')
  await expect(card(ana, 'Ship the demos')).toBeVisible({ timeout: 30_000 })
  await expect(card(ben, 'Ship the demos')).toBeVisible()
  return [ana, ben]
}

test.describe('the card editor', () => {
  test('opens beside the card, and not at the bottom of the pane', async ({ page }) => {
    const [ana] = await demo(page)
    await page.getByRole('button', { name: 'Full screen' }).click()
    await card(ana, 'Ship the demos').click()
    const [one, two] = [await box(card(ana, 'Ship the demos')), await box(editor(page, 'Ana'))]
    // One of its sides is less than 40px from the card, and the two overlap in height.
    const gap = Math.max(two.x - (one.x + one.width), one.x - (two.x + two.width))
    expect(gap).toBeGreaterThanOrEqual(0)
    expect(gap).toBeLessThan(40)
    expect(Math.abs(two.y - one.y)).toBeLessThan(40)
    expect(two.width).toBeLessThanOrEqual(320)
    // It stays in the window of the app.
    const frame = await box(pane(page, 'Ana'))
    expect(two.x).toBeGreaterThanOrEqual(frame.x)
    expect(two.x + two.width).toBeLessThanOrEqual(frame.x + frame.width)
  })

  test('Escape closes it and gives the focus back to the card', async ({ page }) => {
    const [ana] = await demo(page)
    const one = card(ana, 'Ship the demos')
    await one.click()
    await page.keyboard.press('Enter')
    await expect(editor(page, 'Ana').getByLabel('Card title')).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(editor(page, 'Ana')).toHaveCount(0)
    await expect(one).toBeFocused()
  })

  test('it follows the card to a new lane', async ({ page }) => {
    const [ana] = await demo(page)
    await page.getByRole('button', { name: 'Full screen' }).click()
    await card(ana, 'Ship the demos').click()
    await editor(page, 'Ana').getByLabel('Lane').selectOption('done')
    await expect
      .poll(async () => {
        const [one, two] = [await box(card(ana, 'Ship the demos')), await box(editor(page, 'Ana'))]
        const gap = Math.max(two.x - (one.x + one.width), one.x - (two.x + two.width))
        return gap >= 0 && gap < 40
      })
      .toBe(true)
  })
})

test.describe('delete a card', () => {
  test('Delete card removes it for the two people, and Undo gives it back', async ({ page }) => {
    const [ana, ben] = await demo(page)
    await card(ana, 'Ship the demos').click()
    await editor(page, 'Ana').getByRole('button', { name: 'Delete card' }).click()
    await expect(card(ana, 'Ship the demos')).toHaveCount(0)
    await expect(card(ben, 'Ship the demos')).toHaveCount(0)
    await expect(editor(page, 'Ana')).toHaveCount(0)
    const message = pane(page, 'Ana').getByRole('status').filter({ hasText: 'is deleted' })
    await expect(message).toHaveText('“Ship the demos” is deleted')
    await pane(page, 'Ana').getByRole('button', { name: 'Undo' }).click()
    await expect(card(ana, 'Ship the demos')).toBeVisible()
    await expect(card(ben, 'Ship the demos')).toBeVisible()
    await expect(message).toHaveCount(0)
    // The card is in its old place, with its fields.
    await expect(
      lane(ben, 'To do').locator('[data-test-inlay-board-card-title]').first(),
    ).toHaveText('Ship the demos')
    await expect(
      card(ben, 'Ship the demos').locator('[data-test-inlay-board-card-tag]'),
    ).toHaveText(['Site', 'Q/A'])
  })

  test('the Delete key and Control+Z do the same, and the change of Ben stays', async ({
    page,
  }) => {
    const [ana, ben] = await demo(page)
    await card(ana, 'Build the relay').click()
    await page.keyboard.press('Delete')
    await expect(card(ben, 'Build the relay')).toHaveCount(0)
    // Ben deletes a different card. The undo of Ana does not bring that one back.
    await card(ben, 'Choose the engines').click()
    await page.keyboard.press('Delete')
    await expect(card(ana, 'Choose the engines')).toHaveCount(0)
    await card(ana, 'Ship the demos').focus()
    await page.keyboard.press('Control+z')
    await expect(card(ben, 'Build the relay')).toBeVisible()
    await expect(card(ana, 'Choose the engines')).toHaveCount(0)
    await page.keyboard.press('Control+Shift+z')
    await expect(card(ben, 'Build the relay')).toHaveCount(0)
  })
})

test('a new card takes the focus one time: the title keeps its text, and the next field too', async ({
  page,
}) => {
  const [, ben] = await demo(page)
  await pane(page, 'Ana').getByRole('button', { name: 'New card' }).first().click()
  await page.keyboard.type('Pause the jobs')
  await expect(editor(page, 'Ana').getByLabel('Card title')).toHaveValue('Pause the jobs')
  await expect(card(ben, 'Pause the jobs')).toBeVisible()
  await editor(page, 'Ana').getByLabel('Add a tag').click()
  await page.keyboard.type('Night')
  await expect(editor(page, 'Ana').getByLabel('Add a tag')).toHaveValue('Night')
  await expect(editor(page, 'Ana').getByLabel('Card title')).toHaveValue('Pause the jobs')
})

test('a person adds a tag of their own, and takes it away', async ({ page }) => {
  const [ana, ben] = await demo(page)
  const tags = card(ben, 'Record the demo video').locator('[data-test-inlay-board-card-tag]')
  await card(ana, 'Record the demo video').click()
  await editor(page, 'Ana').getByLabel('Add a tag').fill('Studio')
  await page.keyboard.press('Enter')
  await expect(tags).toHaveText(['Site', 'Studio'])
  await expect(editor(page, 'Ana').getByLabel('Add a tag')).toHaveValue('')
  await editor(page, 'Ana').getByRole('button', { name: 'Remove the tag Site' }).click()
  await expect(tags).toHaveText(['Studio'])
})

test('the lanes run to the bottom of the pane, with a hairline between them', async ({ page }) => {
  const [ana] = await demo(page)
  const [todo, doing, done] = [lane(ana, 'To do'), lane(ana, 'Doing'), lane(ana, 'Done')]
  const status = await box(pane(page, 'Ana').locator('[data-test-demo-app-status]'))
  for (const one of [todo, doing, done]) {
    const found = await box(one)
    expect(Math.abs(found.y + found.height - status.y)).toBeLessThanOrEqual(2)
  }
  const [first, second] = [await box(todo), await box(doing)]
  expect(Math.abs(second.x - (first.x + first.width))).toBeLessThanOrEqual(1)
  await expect(todo).toHaveCSS('border-inline-end-width', '1px')
  await expect(done).toHaveCSS('border-inline-end-width', '0px')
})

test.describe('at the width of a phone', () => {
  test.use({ viewport: { width: 390, height: 844 } })

  test('the editor is in the window, and each of its controls is 44px high or more', async ({
    page,
  }) => {
    const [ana] = await demo(page)
    await card(ana, 'Ship the demos').click()
    const found = await box(editor(page, 'Ana'))
    expect(found.x).toBeGreaterThanOrEqual(0)
    expect(found.x + found.width).toBeLessThanOrEqual(390)
    for (const control of await editor(page, 'Ana').locator('input, select, button').all())
      expect((await box(control)).height).toBeGreaterThanOrEqual(44)
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
  })
})
