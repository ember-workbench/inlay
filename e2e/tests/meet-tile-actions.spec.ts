// The actions on a tile and the menus of the call (canvas "Inlay Meet: tile actions and menus").
// The colours and the rows of the menus are checked on the meet page, because the page sets its own
// colours. The keyboard, the small tiles and touch are checked on the stories with fake media.
import { expect, test as it } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'
import { control, meeting } from './present-page'
import { expectLines, story, test } from './setup-page'

const tile = (page: Page, name: string): Locator =>
  page.locator(`[data-test-inlay-meeting-tile][aria-label="${name}"]`)
/** The actions of a tile that a person can see and press. */
const actions = (page: Page, name: string): Locator =>
  test(tile(page, name), 'inlay-meeting-tile-action').filter({ visible: true })
const namesOf = (page: Page, name: string) =>
  actions(page, name).evaluateAll(all => all.map(one => one.getAttribute('aria-label')))
const pill = (page: Page, name: string): Locator =>
  tile(page, name).locator('[data-inlay-meeting-tile-actions]')

/** Each row of the open menu shows the pointer, has all its text, and is 44 px high. */
async function checkRows(menu: Locator): Promise<void> {
  await expect(menu).toBeVisible()
  const colour = (element: Locator) =>
    element.evaluate(one => getComputedStyle(one).backgroundColor)
  const surface = await colour(menu)
  const rows = menu.locator('[role^="menuitem"]:not([aria-disabled="true"])')
  expect(await rows.count()).toBeGreaterThan(0)
  for (const row of await rows.all()) {
    await row.hover()
    await expect.poll(() => colour(row)).not.toBe('rgba(0, 0, 0, 0)')
    expect(await colour(row)).not.toBe(surface)
    expect((await row.boundingBox())?.height).toBeGreaterThanOrEqual(44)
    expect(await row.evaluate(one => one.scrollWidth <= one.clientWidth)).toBe(true)
  }
  expect(await menu.evaluate(one => one.scrollWidth <= one.clientWidth)).toBe(true)
}

for (const scheme of ['dark', 'light'] as const)
  it(`each menu of the call shows the row under the pointer and all its text, ${scheme}`, async ({
    browser,
  }) => {
    it.slow()
    const { ana } = await meeting(browser, { pictured: 'ana', scheme })
    await ana.getByRole('tab', { name: 'Grid', exact: true }).click()
    const menu = ana.getByRole('menu').first()

    await tile(ana, 'Ana Lima (you)').hover()
    await actions(ana, 'Ana Lima (you)').last().click()
    await checkRows(menu)
    await ana.getByRole('menuitem', { name: 'Background' }).hover()
    await checkRows(ana.getByRole('menu').nth(1))
    await ana.keyboard.press('Escape')
    await ana.keyboard.press('Escape')
    await expect(menu).toHaveCount(0)

    for (const name of ['Microphone and speaker devices', 'Camera devices', 'More']) {
      await ana.getByRole('button', { name, exact: true }).click()
      await checkRows(menu)
      await ana.keyboard.press('Escape')
      await ana.keyboard.press('Escape')
      await expect(menu).toHaveCount(0)
    }
  })

it('a host asks a person to mute from the tile, and a person who is not a host can only pin', async ({
  browser,
}) => {
  it.slow()
  const { ana, ben, chidi } = await meeting(browser, { pictured: 'ben' })
  for (const page of [ana, ben]) await page.getByRole('tab', { name: 'Grid', exact: true }).click()
  await expect.poll(() => namesOf(ana, 'Ben Okafor')).toEqual(['Ask to mute', 'Pin for me'])
  await expect.poll(() => namesOf(ben, 'Ana Lima')).toEqual(['Pin for me'])

  await tile(ana, 'Ben Okafor').hover()
  // Two clicks are one request for the person.
  await actions(ana, 'Ben Okafor').first().click()
  await actions(ana, 'Ben Okafor').first().click()
  await expect(ben.getByText(/A host asks you to mute/u)).toBeVisible()
  await ben.getByRole('button', { name: 'Mute now' }).click()
  await expect(ben.getByText(/A host asks you to mute/u)).toHaveCount(0)
  await expect(control(ben, 'Mute microphone')).toHaveAttribute('aria-pressed', 'true')
  // The next change of the meeting does not bring the request back.
  await tile(ana, 'Chidi Mensah').hover()
  await actions(ana, 'Chidi Mensah').first().click()
  await expect(chidi.getByText(/A host asks you to mute/u)).toBeVisible()
  await expect(ben.getByText(/A host asks you to mute/u)).toHaveCount(0)

  await tile(ben, 'Ana Lima').hover()
  await actions(ben, 'Ana Lima').click()
  await expect(test(ben, 'inlay-meeting-speaker')).toHaveAttribute('aria-label', 'Ana Lima')
  // The pin is only for the person who set it.
  await expect(test(ana, 'inlay-meeting-speaker')).toHaveCount(0)
  await expect(control(ana, 'More')).toBeVisible()
})

it.describe('the tile of the user', () => {
  const OWN = 'Ana Lima (you)'
  it.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 })
    await page.goto(story('Inlay/Meeting/Call, background blur'))
    await expect(tile(page, OWN)).toBeVisible()
  })

  it('the pointer shows the actions, and each action shows its name', async ({ page }) => {
    await page.mouse.move(0, 0)
    await expect(pill(page, OWN)).toHaveCSS('opacity', '0')
    await tile(page, OWN).hover()
    await expect(pill(page, OWN)).toHaveCSS('opacity', '1')
    expect(await namesOf(page, OWN)).toEqual(['Background', 'Pin for me', `Options for ${OWN}`])
    for (const [index, name] of ['Background', 'Pin for me', 'More options'].entries()) {
      const action = actions(page, OWN).nth(index)
      // A hand makes many small moves; one jump looks like a move to the open tooltip.
      const box = await action.boundingBox()
      if (!box) throw new Error(`The action ${name} does not show.`)
      const [x, y] = [box.x + box.width / 2, box.y + box.height / 2]
      await page.mouse.move(x, y, { steps: 5 })
      await page.mouse.move(x + 2, y + 2, { steps: 5 })
      await expect(page.getByRole('tooltip', { name })).toBeVisible()
    }
  })

  it('the person changes the blur, pins the tile, and hides it', async ({ page }) => {
    const background = tile(page, OWN).getByRole('button', { name: 'Background' })
    await tile(page, OWN).hover()
    await expect(background).toHaveAttribute('data-on', 'true')
    await background.click()
    await expectLines(page.getByRole('menuitemradio'), ['Off', 'Light blur', 'Strong blur'])
    await page.getByRole('menuitemradio', { name: 'Off' }).click()
    await expect(background).not.toHaveAttribute('data-on', 'true')

    await tile(page, OWN).getByRole('button', { name: 'Pin for me' }).click()
    await expect(test(page, 'inlay-meeting-speaker')).toHaveAttribute('aria-label', OWN)
    await tile(page, OWN).hover()
    await tile(page, OWN).getByRole('button', { name: 'Unpin' }).click()
    await expect(test(page, 'inlay-meeting-speaker')).toHaveCount(0)

    await tile(page, OWN).hover()
    await actions(page, OWN).last().click()
    await page.getByRole('menuitem', { name: 'Hide self view' }).click()
    await expect(tile(page, OWN)).toHaveCount(0)
    await page.getByRole('button', { name: 'Show', exact: true }).click()
    await expect(tile(page, OWN)).toBeVisible()
  })

  it('the keyboard opens the menu and the submenu, and Escape goes back', async ({ page }) => {
    const more = actions(page, OWN).last()
    await page.mouse.move(0, 0)
    for (let presses = 0; presses < 20; presses++) {
      await page.keyboard.press('Tab')
      if (await more.evaluate(one => one === document.activeElement)) break
    }
    await expect(more).toBeFocused()
    await expect(pill(page, OWN)).toHaveCSS('opacity', '1')
    await page.keyboard.press('Enter')
    await expect(page.getByRole('menuitem', { name: 'Pin for me' })).toBeFocused()
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('ArrowDown')
    await expect(page.getByRole('menuitem', { name: 'Background' })).toBeFocused()
    await expect(test(page, 'inlay-meeting-background-now')).toHaveText('Strong blur')
    await page.keyboard.press('ArrowRight')
    await expect(page.getByRole('menuitemradio', { name: 'Off' })).toBeFocused()
    await page.keyboard.press('ArrowLeft')
    await expect(page.getByRole('menu')).toHaveCount(1)
    await expect(page.getByRole('menuitem', { name: 'Background' })).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(page.getByRole('menu')).toHaveCount(0)
    await expect(more).toBeFocused()
  })

  it('no tooltip stays after a choice with the mouse', async ({ page }) => {
    await tile(page, OWN).hover()
    await actions(page, OWN).first().click()
    await page.getByRole('menuitemradio', { name: 'Off' }).click()
    await expect(page.getByRole('menu')).toHaveCount(0)
    // The menu gives the focus back to its button.
    await expect(actions(page, OWN).first()).toBeFocused()
    await page.waitForTimeout(300)
    await expect(page.getByRole('tooltip')).toHaveCount(0)
    await actions(page, OWN).last().click()
    await page.getByRole('menuitem', { name: 'Pin for me' }).click()
    await expect(tile(page, OWN).getByRole('button', { name: 'Unpin' })).toBeFocused()
    await page.waitForTimeout(300)
    await expect(page.getByRole('tooltip')).toHaveCount(0)
  })

  it('the keyboard focus stays on the pin when the tile moves', async ({ page }) => {
    await actions(page, OWN).nth(1).focus()
    await page.keyboard.press('Enter')
    await expect(test(page, 'inlay-meeting-speaker')).toHaveAttribute('aria-label', OWN)
    await expect(tile(page, OWN).getByRole('button', { name: 'Unpin' })).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(test(page, 'inlay-meeting-speaker')).toHaveCount(0)
    await expect(tile(page, OWN).getByRole('button', { name: 'Pin for me' })).toBeFocused()
    // The pin of the menu, too.
    await actions(page, OWN).last().focus()
    await page.keyboard.press('Enter')
    await page.keyboard.press('Enter')
    await expect(tile(page, OWN).getByRole('button', { name: 'Unpin' })).toBeFocused()
  })

  it('all the background choices are on the screen of a phone', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    for (const button of [actions(page, OWN).last(), test(page, 'inlay-meeting-more')]) {
      await tile(page, OWN).hover()
      await button.click()
      const row = page.getByRole('menuitem', { name: 'Background' })
      if ((await row.count()) > 0) await row.click()
      const choices = page.getByRole('menuitemradio')
      await expect(choices).toHaveCount(3)
      for (const choice of await choices.all()) await expect(choice).toBeInViewport({ ratio: 1 })
      await choices.first().click()
      await expect(page.getByRole('menu')).toHaveCount(0)
    }
  })

  it('a tile that is narrower than 360 px has one button', async ({ page }) => {
    const width = (pixels: number) =>
      tile(page, OWN).evaluate((one, value) => {
        // The border of the tile is not a part of the width that the rule reads.
        const box = one as HTMLElement
        const border = box.offsetWidth - box.clientWidth
        box.style.width = `${value + border}px`
      }, pixels)
    await width(360)
    await expect.poll(() => namesOf(page, OWN)).toHaveLength(3)
    await width(359)
    await expect.poll(() => namesOf(page, OWN)).toEqual([`Options for ${OWN}`])
    // A person with one action has no menu: the pin stays.
    await tile(page, OWN).hover()
    await actions(page, OWN).click()
    await checkRows(page.getByRole('menu'))
  })
})

it('a touch screen shows one button on each tile, with a touch area of 44 px', async ({
  browser,
}) => {
  const context = await browser.newContext({
    viewport: { width: 460, height: 844 },
    hasTouch: true,
  })
  const page = await context.newPage()
  await page.goto(story('Inlay/Meeting/Call, narrow column'))
  await expect(tile(page, 'Ana Lima (you)')).toBeVisible()
  const all = test(page, 'inlay-meeting-tile-action').filter({ visible: true })
  await expect(all).toHaveCount(4)
  for (const button of await all.all()) {
    await button.scrollIntoViewIfNeeded()
    await expect(button.locator('xpath=..')).toHaveCSS('opacity', '1')
    const area = await button.evaluate(one => {
      const style = getComputedStyle(one, '::after')
      return [parseFloat(style.width), parseFloat(style.height)]
    })
    expect(Math.min(...area)).toBeGreaterThanOrEqual(44)
  }
  await all.first().tap()
  await expect(page.getByRole('menu')).toBeVisible()
  await context.close()
})
