// The poll with a real pointer and a real keyboard: the place of a click, the arrow keys and the
// focus are of the browser, so the render tests do not see them.
import { expect, test as it } from '@playwright/test'
import type { Locator } from '@playwright/test'
import { story, test } from './setup-page'

/** Clicks the place of `part` with the mouse. The label of the row covers it and gets the click. */
async function clickPlace(part: Locator): Promise<void> {
  const box = await part.boundingBox()
  if (!box) throw new Error('The part is not on the page.')
  await part.page().mouse.click(box.x + box.width / 2, box.y + box.height / 2)
}

it('a click on each part of a row votes', async ({ page }) => {
  await page.goto(story('Inlay/Poll/In a call'))
  const poll = test(page.locator('body'), 'inlay-poll')
  const row = (name: string) => poll.locator('.inlay-poll-row').filter({ hasText: name })
  const radio = (name: string) => poll.getByRole('radio', { name })
  await expect(radio('Tuesday')).toBeChecked()
  await clickPlace(row('Thursday').locator('.inlay-poll-count'))
  await expect(radio('Thursday')).toBeChecked()
  await clickPlace(row('Tuesday').locator('.inlay-poll-face').first())
  await expect(radio('Tuesday')).toBeChecked()
  await radio('Thursday').click()
  await expect(radio('Thursday')).toBeChecked()
})

it('an arrow key never takes the vote back, and Space does', async ({ page }) => {
  await page.goto(story('Inlay/Poll/Voted'))
  const radio = (name: string) => page.getByRole('radio', { name })
  await radio('Tuesday').focus()
  await page.keyboard.press('End')
  await expect(radio('Friday')).toBeFocused()
  await page.keyboard.press('ArrowDown')
  await expect(radio('Tuesday')).toBeFocused()
  await expect(radio('Tuesday')).toBeChecked()
  await page.keyboard.press('Space')
  await expect(radio('Tuesday')).not.toBeChecked()
})

it('the focus stays in the form when a button of the form goes', async ({ page }) => {
  await page.goto(story('Inlay/Poll/Writing'))
  await page.getByRole('button', { name: 'Remove option 1' }).press('Enter')
  await expect(page.getByLabel('Option 1', { exact: true })).toBeFocused()
  await page.goto(story('Inlay/Poll/Edit with votes'))
  await page.getByRole('button', { name: 'Edit the labels only' }).press('Enter')
  await expect(page.getByLabel('Option 1', { exact: true })).toBeFocused()
})
