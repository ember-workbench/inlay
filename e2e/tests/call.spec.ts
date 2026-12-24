// The call controls (WI-B5), on the stories with a fake call: the screen share. The statechart of
// the controls is `CallMachine`.
import { expect, test as it } from '@playwright/test'
import { story, test } from './setup-page'

it('the user shares the screen and stops the share', async ({ page }) => {
  await page.goto(story('Inlay/Meeting/Call, grid'))
  const share = test(page, 'inlay-meeting-share')
  await expect(share).toHaveAttribute('aria-pressed', 'false')
  await share.click()
  await expect(share).toHaveAttribute('aria-pressed', 'true')
  await share.click()
  await expect(share).toHaveAttribute('aria-pressed', 'false')
  await expect(test(page, 'inlay-meeting-message')).toHaveCount(0)
})

it('the call says so when the share did not start, and the user tries again', async ({ page }) => {
  await page.goto(story('Inlay/Meeting/Call, the share is refused'))
  const share = test(page, 'inlay-meeting-share')
  await share.click()
  await expect(test(page, 'inlay-meeting-message')).toHaveText('The screen share did not start.')
  await expect(share).toHaveAttribute('aria-pressed', 'false')
  await share.click()
  await expect(test(page, 'inlay-meeting-message')).toHaveText('The screen share did not start.')
})
