// The call of the meet page with three people, each in a browser of their own, on the relay in
// memory. The camera and the microphone are the fake devices of Chrome. The tests check the name
// label of the tiles, the layout of the call in the workspace and the choice to hide the own tile.
import { expect, test as it } from '@playwright/test'
import type { Browser, Page } from '@playwright/test'
import { MEET } from './share-page'

const chrome = process.env['CHROME_BIN']
it.use({
  viewport: { width: 1440, height: 900 },
  permissions: ['camera', 'microphone'],
  launchOptions: {
    ...(chrome ? { executablePath: chrome } : {}),
    args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'],
  },
})

const call = (page: Page) => page.locator('[data-test-inlay-meeting-call]')
const tiles = (page: Page) => page.locator('[data-test-inlay-meeting-tile]')

/** Checks the camera and joins the call as `name`. */
async function join(page: Page, name: string): Promise<void> {
  await expect(page.locator('[data-test-inlay-meeting-preview]')).toBeVisible()
  await page.getByLabel('Your name').fill(name)
  await page.getByRole('button', { name: /^Join/ }).click()
  await expect(call(page)).toHaveAttribute('data-state', 'connected')
}

/** A second person in a browser of their own. */
async function person(browser: Browser, link: string, name: string): Promise<Page> {
  const context = await browser.newContext()
  const page = await context.newPage()
  await page.goto(link)
  await join(page, name)
  return page
}

it('the call of three people has a clear name on each tile, and a person hides the own tile', async ({
  page,
  browser,
}) => {
  // Three pages, and the 14 MB engine of the blur on the CPU of CI.
  it.slow()
  await page.goto(MEET)
  await page.getByRole('button', { name: 'Start now' }).click()
  // The join screen of the new room: the link of the page is the link of the room.
  await expect(page.getByLabel('Meeting link', { exact: true })).toHaveValue(/\S/)
  const link = page.url()
  // The join screen has the background choice, as the call has.
  await page.getByRole('button', { name: 'Background off' }).click()
  await expect(page.locator('[data-test-inlay-meeting-prejoin-choice]')).toHaveText([
    'Off',
    'Light',
    'Strong',
  ])
  await page.keyboard.press('Escape')
  await join(page, 'Ada')
  const ben = await person(browser, link, 'Ben')
  const cy = await person(browser, link, 'Cy')
  await expect(tiles(page)).toHaveCount(3)
  await expect(tiles(page).first()).toHaveAttribute('aria-label', 'You')

  // The name is white text on a dark pill. The page does not change these colours.
  const names = async () => {
    for (const caption of await tiles(page).locator('figcaption').all()) {
      await expect(caption).toHaveCSS('color', 'rgb(255, 255, 255)')
      await expect(caption).toHaveCSS('background-color', 'rgba(17, 22, 28, 0.8)')
    }
  }
  await names()
  await page.screenshot({ path: it.info().outputPath('call-grid.png') })

  // A pin in the grid mode: the large tile and the strip of the other tiles do not overlap.
  const tileOf = (name: string) =>
    page.locator(`[data-test-inlay-meeting-tile][aria-label="${name}"]`)
  await tileOf('Ben').hover()
  await tileOf('Ben').getByRole('button', { name: 'Pin for me' }).click()
  const large = page.locator('[data-test-inlay-meeting-speaker]')
  await expect(large).toHaveAttribute('aria-label', 'Ben')
  await expect
    .poll(async () => {
      const big = await large.boundingBox()
      const strip = await page.locator('[data-test-inlay-meeting-tiles]').boundingBox()
      if (!big || !strip) return false
      // The strip is below the large tile, or at its side.
      return (
        strip.y + strip.height <= big.y + 1 ||
        big.y + big.height <= strip.y + 1 ||
        big.x + big.width <= strip.x + 1
      )
    })
    .toBe(true)
  await page.screenshot({ path: it.info().outputPath('call-pinned.png') })
  await tileOf('Ben').hover()
  await tileOf('Ben').getByRole('button', { name: 'Unpin' }).click()
  await expect(large).toHaveCount(0)

  // In the workspace the call is a narrow column: one large tile and a strip of small tiles.
  await page.getByRole('tab', { name: 'Workspace', exact: true }).click()
  await expect(page.locator('[data-test-meet-layout]')).toHaveAttribute('data-state', 'workspace')
  await expect(call(page)).toHaveAttribute('data-layout', 'speaker')
  await expect(page.locator('[data-test-inlay-meeting-speaker]')).toHaveCount(1)
  await names()
  await page.screenshot({ path: it.info().outputPath('call-workspace.png') })

  // The person hides the own tile. The other people continue to see the person.
  await page.locator('[data-test-inlay-meeting-more]').click()
  await page.getByRole('menuitemcheckbox', { name: 'Hide my picture' }).click()
  await expect(tiles(page)).toHaveCount(2)
  await expect(tiles(ben)).toHaveCount(3)
  await page.screenshot({ path: it.info().outputPath('call-self-hidden.png') })
  await page.getByRole('button', { name: 'Show', exact: true }).click()
  await expect(tiles(page)).toHaveCount(3)

  // The person changes the microphone in the call. The fake devices of Chrome have many.
  await page.getByRole('button', { name: 'Microphone and speaker devices' }).click()
  const microphones = page.getByRole('menuitemradio')
  await expect(microphones.first()).toBeVisible()
  await page.screenshot({ path: it.info().outputPath('call-devices.png') })
  const other = microphones.and(page.locator('[aria-checked="false"]')).first()
  const name = await other.innerText()
  await other.click()
  await expect(page.locator('[data-test-inlay-meeting-message]')).toHaveCount(0)
  await page.getByRole('button', { name: 'Microphone and speaker devices' }).click()
  await expect(page.getByRole('menuitemradio', { name, exact: true }).first()).toHaveAttribute(
    'aria-checked',
    'true',
  )
  await page.keyboard.press('Escape')
  // The other people continue to hear and see the person.
  await expect(tiles(ben)).toHaveCount(3)

  // The blur: MediaPipe loads from this site, and the call gets the blurred picture.
  const ownVideo = page.locator('[data-test-inlay-meeting-tile][aria-label="You"] video')
  const cameraLabel = () =>
    ownVideo.evaluate(video =>
      (video as HTMLVideoElement).srcObject instanceof MediaStream
        ? (((video as HTMLVideoElement).srcObject as MediaStream).getVideoTracks()[0]?.label ?? '')
        : '',
    )
  await expect.poll(cameraLabel).not.toBe('')
  const camera = await cameraLabel()
  const openBackground = async () => {
    await page.locator('[data-test-inlay-meeting-more]').click()
    await page.getByRole('menuitem', { name: 'Background' }).click()
  }
  await openBackground()
  await page.getByRole('menuitemradio', { name: 'Light blur' }).click()
  await expect(page.locator('[data-test-inlay-meeting-message]')).toHaveCount(0)
  // The track of the canvas has an other label: the call no longer sends the plain camera.
  await expect.poll(cameraLabel, { timeout: 20_000 }).not.toBe(camera)
  await expect(page.locator('[data-test-inlay-meeting-message]')).toHaveCount(0)
  const adaOfBen = ben.locator('[data-test-inlay-meeting-tile][aria-label="Ada"] video')
  await expect
    .poll(() => adaOfBen.evaluate(video => (video as HTMLVideoElement).videoWidth))
    .toBeGreaterThan(0)
  await page.screenshot({ path: it.info().outputPath('call-blur.png') })
  await ben.screenshot({ path: it.info().outputPath('call-blur-ben.png') })
  await openBackground()
  await expect(page.getByRole('menuitemradio', { name: 'Light blur' })).toHaveAttribute(
    'aria-checked',
    'true',
  )
  await page.getByRole('menuitemradio', { name: 'Off' }).click()
  await expect.poll(cameraLabel).toBe(camera)

  // Full screen: the call fills the screen, and its menus continue to work there.
  const more = page.getByRole('button', { name: 'More' })
  const item = (name: string) => page.getByRole('menuitemcheckbox', { name })
  const callRoot = page.locator('[data-test-inlay-meeting-call]')
  await more.click()
  await expect(item('Captions')).toHaveAttribute('aria-disabled', 'true')
  // The name of an item is on one line, at the side of its icon.
  expect((await item('Full screen').boundingBox())?.width).toBeGreaterThan(200)
  expect((await page.getByRole('menu').boundingBox())?.width).toBeGreaterThan(240)
  await page.screenshot({ path: it.info().outputPath('call-more.png') })
  await item('Full screen').click()
  await expect(callRoot).toHaveAttribute('data-stage', 'full')
  await expect
    .poll(() => callRoot.evaluate(element => document.fullscreenElement === element))
    .toBe(true)
  await page.screenshot({ path: it.info().outputPath('call-full.png') })
  await more.click()
  await expect(item('Full screen')).toHaveAttribute('aria-checked', 'true')
  await page.screenshot({ path: it.info().outputPath('call-full-more.png') })
  await item('Full screen').click()
  await expect(callRoot).toHaveAttribute('data-stage', 'window')

  await ben.context().close()
  await cy.context().close()
})
