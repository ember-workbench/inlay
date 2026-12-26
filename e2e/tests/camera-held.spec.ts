// The note of the join screen while a different tab holds the camera, with the fake camera of
// Chrome: two tabs of one browser share it, as two tabs share a real one.
import { expect, test as it } from '@playwright/test'
import { MEET } from './share-page'

const chrome = process.env['CHROME_BIN']
it.use({
  permissions: ['camera', 'microphone'],
  launchOptions: {
    ...(chrome ? { executablePath: chrome } : {}),
    args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'],
  },
})

it('the join screen says when a different tab holds the camera, and asks again after it', async ({
  page,
  context,
}) => {
  // A tab of the same browser has the camera with a small picture.
  const other = await context.newPage()
  await other.goto(MEET)
  await other.evaluate(async () => {
    await navigator.mediaDevices.getUserMedia({
      video: { width: { ideal: 640 }, height: { ideal: 360 } },
    })
  })

  await page.goto(MEET)
  await page.getByRole('button', { name: 'Start a room' }).click()
  const video = page.locator('[data-test-inlay-meeting-preview]')
  const note = page.locator('[data-test-inlay-meeting-camera-held]')
  await expect(video).toBeVisible()
  await expect(note).toHaveText(/A different tab or app uses the camera/)
  await page.getByLabel('Picture quality').selectOption('1080')
  await expect(note).toBeVisible()

  await other.close()
  await page.evaluate(() => window.dispatchEvent(new Event('focus')))
  // Chrome frees the camera some time after the tab closes, and the page asks for five seconds.
  await expect(note).toHaveCount(0, { timeout: 10_000 })
  await expect
    .poll(() => video.evaluate(element => (element as HTMLVideoElement).videoHeight))
    .toBe(1080)
})
