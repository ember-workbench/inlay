// The Sheets app and the Outline app in a real browser: the sizes of the design, the keys of a
// person, and the width of a phone. A demo page has two panes on one document, so one browser shows
// two people.
import { expect, test } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'

const pane = (page: Page, name: string) => page.getByRole('group', { name: `Pane of ${name}` })
const box = async (locator: Locator) => {
  const found = await locator.boundingBox()
  if (!found) throw new Error('The element has no box.')
  return found
}
const pageWidth = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth)

test.describe('the sheet', () => {
  async function sheet(page: Page) {
    await page.goto('/demos/sheet')
    const [ana, ben] = [pane(page, 'Ana'), pane(page, 'Ben')]
    for (const one of [ana, ben])
      await expect(one.getByRole('gridcell', { name: 'Laptops' })).toBeVisible({ timeout: 60_000 })
    return [ana, ben] as const
  }

  test('the columns fill the pane, and the formula bar starts 16px from its edge', async ({
    page,
  }) => {
    const [ana] = await sheet(page)
    await page.getByRole('button', { name: 'Full screen' }).click()
    const app = await box(ana.locator('.sheet-app'))
    const headers = ana.locator('.lt-header-cell')
    await expect
      .poll(async () => {
        const last = await box(headers.last())
        return last.x + last.width
      })
      .toBeGreaterThanOrEqual(app.x + app.width - 1)
    const address = await box(ana.locator('.lt-sheet-address'))
    const inset = await ana
      .locator('.lt-sheet-bar')
      .evaluate(bar => getComputedStyle(bar).paddingInlineStart)
    expect(inset).toBe('16px')
    expect(address.x - app.x).toBeGreaterThanOrEqual(15)
  })

  test('the initials of Ana are beside the number of her cell, and not on it', async ({ page }) => {
    const [ana, ben] = await sheet(page)
    await ana.getByRole('gridcell', { name: '$1,450.00' }).first().click()
    const cell = ben.locator('.lt-sheet-cell[data-peer-cursor]')
    await expect(cell).toHaveCount(1)
    const label = cell.locator('.lt-sheet-peer-label')
    const [one, two] = [await box(cell), await box(label)]
    expect(two.x - one.x).toBeLessThanOrEqual(10)
    expect(two.width).toBeLessThanOrEqual(20)
    // The number is at the right of the initials: the text of the cell does not touch them.
    const start = await cell.evaluate(element => {
      const text = [...element.childNodes].find(node => node.textContent?.includes('$1,450.00'))
      const range = document.createRange()
      if (text) range.selectNodeContents(text)
      return range.getBoundingClientRect().x
    })
    expect(start).toBeGreaterThanOrEqual(two.x + two.width)
  })

  test('Ana builds a formula with the mouse, and Ben gets its result', async ({ page }) => {
    const [ana, ben] = await sheet(page)
    const at = (row: string) => ana.locator(`[data-row-id="${row}"] [data-column-id="c3"]`)
    await at('r7').click()
    await ana.getByRole('button', { name: 'Insert a function' }).click()
    await ana.getByRole('menuitem', { name: 'SUM' }).first().click()
    await at('r2').hover()
    await page.mouse.down()
    await at('r3').hover()
    await at('r4').hover()
    await page.mouse.up()
    await expect(ana.getByRole('combobox', { name: 'Formula' })).toHaveValue('=SUM(C2:C4')
    await page.keyboard.press('Enter')
    // 4 laptops, 6 monitors and 4 desks.
    await expect(ben.locator('[data-row-id="r7"] [data-column-id="c3"]')).toHaveText('14')
  })

  test('the cell of the cursor has a ring of 2px, and a tool changes it for the two people', async ({
    page,
  }) => {
    const [ana, ben] = await sheet(page)
    const cell = (one: Locator) => one.getByRole('gridcell', { name: 'Laptops' })
    await cell(ana).click()
    await ana.getByRole('button', { name: 'Bold' }).click()
    await expect(cell(ana)).toHaveCSS('outline-width', '2px')
    await expect(cell(ana)).toHaveCSS('outline-style', 'solid')
    const weight = (one: Locator) =>
      cell(one).evaluate(element =>
        Math.max(
          ...[element, ...element.querySelectorAll('*')].map(part =>
            Number(getComputedStyle(part).fontWeight),
          ),
        ),
      )
    for (const one of [ana, ben]) await expect.poll(() => weight(one)).toBeGreaterThanOrEqual(600)
  })

  test.describe('at the width of a phone', () => {
    test.use({ viewport: { width: 390, height: 844 } })
    test('the page is not wider than the phone, and each tool is 44px', async ({ page }) => {
      const [ana] = await sheet(page)
      expect(await pageWidth(page)).toBeLessThanOrEqual(390)
      for (const tool of await ana.locator('.doc-tools button').all()) {
        const found = await box(tool)
        expect(found.height).toBeGreaterThanOrEqual(44)
        expect(found.width).toBeGreaterThanOrEqual(44)
      }
    })
  })
})

test.describe('the outline', () => {
  async function outline(page: Page) {
    await page.goto('/demos/outline')
    const [ana, ben] = [pane(page, 'Ana'), pane(page, 'Ben')]
    for (const one of [ana, ben])
      await expect(one.getByRole('treeitem').first()).toBeVisible({ timeout: 30_000 })
    return [ana, ben] as const
  }
  const item = (one: Locator, title: string) => one.getByRole('treeitem').filter({ hasText: title })

  test('Enter adds an item, Tab moves it in, Escape ends the edit, and Delete deletes it', async ({
    page,
  }) => {
    const [ana, ben] = await outline(page)
    const count = await ana.getByRole('treeitem').count()
    await ana.getByRole('treeitem').last().locator('[data-test-inlay-outline-title]').click()
    await page.keyboard.press('End')
    await page.keyboard.press('Enter')
    await page.keyboard.type('A new step')
    await expect(item(ben, 'A new step')).toHaveCount(1)
    const level = Number(await item(ben, 'A new step').getAttribute('aria-level'))
    await page.keyboard.press('Tab')
    await expect(item(ben, 'A new step')).toHaveAttribute('aria-level', String(level + 1))
    await page.keyboard.press('Escape')
    await expect(ana.locator('[data-test-inlay-outline-field]')).toHaveCount(0)
    await page.keyboard.press('Delete')
    await expect(ben.getByRole('treeitem')).toHaveCount(count)
    await page.keyboard.press('Control+z')
    await expect(item(ben, 'A new step')).toHaveCount(1)
  })

  test('the ring of the own item is 2px and follows the row', async ({ page }) => {
    const [ana] = await outline(page)
    const first = ana.getByRole('treeitem').first()
    await first.focus()
    const ring = await first.evaluate(element => {
      const rows = [element, ...element.querySelectorAll('*')]
      return rows
        .map(row => getComputedStyle(row))
        .filter(style => /\b2px\b/.test(style.boxShadow) || style.outlineWidth === '2px')
        .map(style => ({ outline: style.outlineStyle, shadow: style.boxShadow }))
        .filter(style => style.outline === 'solid' || style.shadow !== 'none').length
    })
    expect(ring).toBe(1)
  })

  test.describe('at the width of a phone', () => {
    test.use({ viewport: { width: 390, height: 844 } })
    test('the page is not wider than the phone, and each control is 44px high', async ({
      page,
    }) => {
      const [ana] = await outline(page)
      expect(await pageWidth(page)).toBeLessThanOrEqual(390)
      for (const tool of await ana.locator('.doc-tools button').all())
        expect((await box(tool)).height).toBeGreaterThanOrEqual(44)
    })
  })
})
