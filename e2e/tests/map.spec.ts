// The map story with the real Draw: the features card of each person follows each change.
import { expect, test as it } from '@playwright/test'
import { story, test } from './setup-page'

it('the card shows what the user draws and deletes, to the user and to the other person', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 1200 })
  await page.goto(story('Inlay/Map/Two maps'))
  const ana = page.getByRole('region', { name: 'Ana', exact: true })
  const ben = page.getByRole('region', { name: 'Ben', exact: true })
  const venue = (person: typeof ana) =>
    person.getByRole('listitem').filter({ hasText: 'Venue area' })
  // Draw loads after the map, so the click repeats until Draw selects the venue area.
  await expect(async () => {
    await ben.locator('canvas').click()
    await expect(venue(ben)).toContainText('you edit it', { timeout: 1000 })
  }).toPass()
  // The chip says its state in its name, so it has no pressed state.
  await expect(ana.getByRole('button', { name: 'Follow Ben', exact: true })).not.toHaveAttribute(
    'aria-pressed',
  )
  // A new tool ends the edit, and Select with a click starts it again.
  await ben.getByRole('button', { name: 'Line' }).click()
  await expect(venue(ben)).not.toContainText('edit')
  await expect(venue(ana)).not.toContainText('edit')
  await ben.getByRole('button', { name: 'Select' }).click()
  await ben.locator('canvas').click()
  await expect(venue(ana)).toContainText('Ben edits it')
  // A screen reader reads a change of the status only when the status is in the page before it.
  await expect(ana.getByRole('status').and(test(ana, 'inlay-map-status'))).toHaveCount(1)
  await page.keyboard.press('Delete')
  await expect(venue(ana)).toHaveCount(0)
  await expect(venue(ben)).toHaveCount(0)

  await ben.getByRole('button', { name: 'Point' }).click()
  await ben.locator('canvas').click()
  await expect(test(ana, 'inlay-map-count')).toHaveText('3')
  await expect(test(ben, 'inlay-map-count')).toHaveText('3')
})
