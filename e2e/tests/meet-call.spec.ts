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
  await page.getByRole('button', { name: 'Join now' }).click()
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
  await page.goto(MEET)
  await page.getByRole('button', { name: 'Start a room' }).click()
  // The join screen of the new room: the link of the page is the link of the room.
  await expect(page.getByLabel('Meeting link', { exact: true })).toHaveValue(/\S/)
  const link = page.url()
  await join(page, 'Ada')
  const ben = await person(browser, link, 'Ben')
  const cy = await person(browser, link, 'Cy')
  await expect(tiles(page)).toHaveCount(3)
  await expect(tiles(page).first()).toHaveAttribute('aria-label', 'Ada (you)')

  // The name is white text on a dark pill. The page does not change these colours.
  const names = async () => {
    for (const caption of await tiles(page).locator('figcaption').all()) {
      await expect(caption).toHaveCSS('color', 'rgb(255, 255, 255)')
      await expect(caption).toHaveCSS('background-color', 'rgba(17, 22, 28, 0.8)')
    }
  }
  await names()
  await page.screenshot({ path: it.info().outputPath('call-grid.png') })

  // In the workspace the call is a narrow column: one large tile and a strip of small tiles.
  await page.getByRole('tab', { name: 'Workspace', exact: true }).click()
  await expect(page.locator('[data-test-meet-layout]')).toHaveAttribute('data-state', 'workspace')
  await expect(call(page)).toHaveAttribute('data-layout', 'speaker')
  await expect(page.locator('[data-test-inlay-meeting-speaker]')).toHaveCount(1)
  await names()
  await page.screenshot({ path: it.info().outputPath('call-workspace.png') })

  // The person hides the own tile. The other people continue to see the person.
  await page.locator('[data-test-inlay-meeting-more]').click()
  await page.getByRole('menuitemcheckbox', { name: 'Hide self view' }).click()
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

  await ben.context().close()
  await cy.context().close()
})
