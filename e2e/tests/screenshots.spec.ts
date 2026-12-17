// The pictures of the build, at the sizes of the design (docs/design/meeting-setup/): the setup
// page 1440 px wide, the setup page by hand, and the room at 1280 by 800 px. Playwright keeps them
// in __screenshots__ and compares each run with them. After a change of the look, take them again:
//
//   pnpm test:e2e screenshots --update-snapshots
import { expect, test as it } from '@playwright/test'
import { story } from './setup-page'

const SHOTS = [
  {
    story: 'Inlay/Meeting/Setup, Acme Legal',
    file: 'setup.png',
    viewport: { width: 1440, height: 1900 },
    fullPage: true,
  },
  {
    story: 'Inlay/Meeting/Setup, by hand',
    file: 'setup-by-hand.png',
    viewport: { width: 1440, height: 2290 },
    fullPage: true,
  },
  {
    story: 'Inlay/Meeting/Room, Acme Legal',
    file: 'room.png',
    viewport: { width: 1280, height: 800 },
    fullPage: false,
  },
]

it.use({ deviceScaleFactor: 1 })

for (const shot of SHOTS)
  it(`the picture of "${shot.story}" at ${shot.viewport.width} px`, async ({ page }) => {
    const errors: string[] = []
    page.on('pageerror', error => errors.push(error.message))
    await page.setViewportSize(shot.viewport)
    await page.goto(story(shot.story))
    const root = page.locator('[data-test-inlay-meeting-setup], [data-test-inlay-meeting-room]')
    await expect(root).toBeVisible()
    // The canvas of Jig has a margin and a padding; the design has none.
    await root.evaluate(element => {
      document.body.style.margin = '0'
      if (element.parentElement) element.parentElement.style.padding = '0'
    })
    await page.evaluate(() => document.fonts.ready)
    await expect(page).toHaveScreenshot(shot.file, { fullPage: shot.fullPage })
    expect(errors).toEqual([])
  })
