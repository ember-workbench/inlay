// The one bar of the setup page: Back or the brand, the name of the meeting, the status of the
// room, the modes and one main action. From 768 px it is one row. On a phone the modes are a
// second row. The pictures of the bar are in screenshots.spec.ts.
import { expect, test as it } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'
import { SetupPage, story, test } from './setup-page'
import { MEET } from './share-page'

const READY = 'Inlay/Meeting/Setup'

const bar = (page: Page) => page.locator('[data-inlay-setup-bar]')
const modes = (page: Page) => page.getByRole('group', { name: 'How to set up the meeting' })
const main = (page: Page) => test(page, 'inlay-setup-main')

async function open(page: Page, width: number): Promise<SetupPage> {
  await page.setViewportSize({ width, height: 844 })
  await page.goto(story(READY))
  const setup = new SetupPage(page)
  await expect(setup.root).toBeVisible()
  return setup
}

async function box(locator: Locator) {
  const found = await locator.boundingBox()
  expect(found).not.toBeNull()
  return found!
}

const middle = (rect: { y: number; height: number }) => rect.y + rect.height / 2

for (const width of [768, 1280])
  it(`at ${width} px the bar is one row with the modes and the main action`, async ({ page }) => {
    await open(page, width)
    expect((await box(bar(page))).height).toBeLessThanOrEqual(66)
    const switchBox = await box(modes(page))
    const mainBox = await box(main(page))
    expect(Math.abs(middle(switchBox) - middle(mainBox))).toBeLessThan(2)
    expect(switchBox.x + switchBox.width).toBeLessThanOrEqual(mainBox.x)
  })

it('at 390 px the modes are a second row, and the conversation starts near the top', async ({
  page,
}) => {
  const setup = await open(page, 390)
  const top = (await box(setup.root)).y
  const barBox = await box(bar(page))
  const switchBox = await box(modes(page))
  const mainBox = await box(main(page))
  expect(barBox.height).toBeLessThanOrEqual(125)
  expect(switchBox.y).toBeGreaterThanOrEqual(mainBox.y + mainBox.height)
  expect(switchBox.width).toBeGreaterThanOrEqual(barBox.width - 26)
  // Before the one bar, the conversation started 277 px down the page.
  expect((await box(test(page, 'inlay-setup-thread'))).y - top).toBeLessThanOrEqual(170)
})

it('the bar has one main action, and it follows the step and the mode', async ({ page }) => {
  const setup = await open(page, 1280)
  await expect(main(page)).toHaveText('Check the meeting')
  await expect(setup.root.getByRole('button', { name: 'Open the room' })).toHaveCount(0)

  await main(page).click()
  await expect(main(page)).toHaveText('Open the room')
  await expect(setup.root.getByRole('button', { name: 'Check the meeting' })).toHaveCount(0)

  await setup.mode('By hand').click()
  await expect(main(page)).toHaveText('Open the room')
  await expect(main(page)).toHaveCount(1)
})

it('the modes stay in their place when the step and the mode change', async ({ page }) => {
  const setup = await open(page, 1280)
  const before = await box(modes(page))
  await main(page).click()
  await expect(main(page)).toHaveText('Open the room')
  // "Open the room" is shorter than "Check the meeting", so only the right edge is the same.
  const atCheck = await box(modes(page))
  expect(atCheck.y).toBe(before.y)
  await setup.mode('By hand').click()
  await expect(setup.form).toBeVisible()
  const byHand = await box(modes(page))
  expect(byHand.y).toBe(before.y)
  expect(byHand.x).toBe(atCheck.x)
})

it('on the meet page, the setup page has the one bar of the page', async ({ page }) => {
  await page.goto(MEET)
  await expect(page.locator('.meet-header')).toHaveCount(1)
  await page.getByRole('button', { name: 'Plan one' }).click()
  await expect(bar(page)).toBeVisible()
  await expect(page.locator('.meet-header')).toHaveCount(0)
  await expect(page.locator('header')).toHaveCount(1)
  await expect(bar(page)).toContainText('Inlay')
  await expect(bar(page)).toContainText('New meeting')
  await expect(bar(page).getByRole('button', { name: /Use the (light|dark) mode/ })).toBeVisible()

  await bar(page).getByRole('button', { name: 'Back' }).click()
  await expect(page.locator('.meet-header')).toHaveCount(1)
})

it('on the meet page at 390 px, the name of the meeting is not cut', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto(MEET)
  await page.getByRole('button', { name: 'Plan one' }).click()
  const name = test(page, 'inlay-setup-crumb')
  await expect(name).toHaveText('New meeting')
  const cut = await name.evaluate(element => element.scrollWidth > element.clientWidth)
  expect(cut, 'the name has an ellipsis').toBe(false)
})
