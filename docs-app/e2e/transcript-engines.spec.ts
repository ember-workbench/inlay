// The Playwright tests of the transcript engines of the meet page. The microphone of the browser
// is a file with one spoken sentence, so each test proves that speech becomes a line.
//
// The `remote` test uses the transcript server of `transcribe/`, with `ffmpeg` and a Whisper
// model. The `whisper` test runs the model in the page. The two of them get the model from the
// network on the first run.
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { join } from 'node:path'

const RELAY = `ws://localhost:${process.env['MEET_RELAY_PORT'] ?? 5196}`
/** "Welcome. Today we plan January.", then silence. The browser plays it again and again. */
const SPEECH = join(__dirname, 'speech.wav')

test.use({
  launchOptions: {
    args: [
      '--use-fake-device-for-media-stream',
      '--use-fake-ui-for-media-stream',
      `--use-file-for-fake-audio-capture=${SPEECH}`,
    ],
  },
})

const lines = (page: Page) => page.locator('[data-test-inlay-meeting-transcript-line]')
const note = (page: Page) => page.locator('[data-test-inlay-meeting-transcribing]')
const problem = (page: Page) => page.locator('[data-test-inlay-meeting-transcript-problem]')

/** Starts a room with the engines of `query`, joins the call, and starts the record. */
async function record(page: Page, query: string): Promise<void> {
  await page.goto(`/meet?relay=${RELAY}${query}`)
  await page.getByRole('button', { name: 'Start now' }).click()
  await expect(page.locator('[data-test-inlay-meeting-preview]')).toBeVisible()
  await page.getByLabel('Your name').fill('Ada')
  await page.getByRole('button', { name: /^Join/ }).click()
  await expect(page.locator('[data-test-inlay-meeting-call]')).toHaveAttribute(
    'data-state',
    'connected',
  )
  await page
    .getByRole('group', { name: 'Meeting controls' })
    .getByRole('button', { name: 'Panel', exact: true })
    .click()
  await page.getByRole('tab', { name: 'Transcript' }).click()
  await page.getByRole('button', { name: 'Record' }).click()
  await expect(page.getByRole('button', { name: 'Stop', exact: true })).toBeVisible()
}

test('the server engine: speech becomes a line, and the audio stays with the host', async ({
  page,
}) => {
  test.slow()
  await record(page, '&transcriber=remote')
  await expect(note(page)).toContainText('The audio goes to the server of the meeting.')
  await expect(lines(page).first()).toContainText(/January/i, { timeout: 120_000 })
  await expect(problem(page)).toHaveCount(0)
})

test('the Whisper engine: speech becomes a line, and the audio stays on the device', async ({
  page,
}) => {
  test.slow()
  await record(page, '&transcriber=whisper')
  await expect(note(page)).toContainText('The audio stays on this device.')
  await expect(lines(page).first()).toContainText(/January/i, { timeout: 150_000 })
  await expect(problem(page)).toHaveCount(0)
})

test('a browser with no speech service: the page goes on to the next engine', async ({ page }) => {
  test.slow()
  // This Chromium has the interface of the speech recognition and no service, so the browser
  // engine gives no sign in 5 seconds.
  await record(page, '&transcriber=browser,remote')
  await expect(lines(page).first()).toContainText(/January/i, { timeout: 120_000 })
})

test('no engine starts: the tab says that the words of the person are not in the transcript', async ({
  page,
}) => {
  await record(page, '&transcriber=browser')
  await expect(problem(page)).toHaveText('The transcript of your words did not start.', {
    timeout: 15_000,
  })
})
