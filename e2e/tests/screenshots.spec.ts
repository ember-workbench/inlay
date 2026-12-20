// The pictures of the build, at the sizes of the design (docs/design/meeting-setup/): the setup
// page 1440 px wide, the setup page by hand, and the room at 1280 by 800 px. Playwright keeps them
// in __screenshots__ and compares each run with them. After a change of the look, take them again:
//
//   pnpm test:e2e screenshots --update-snapshots
import { expect, test as it } from '@playwright/test'
import { story } from './setup-page'
import { openDesignMeeting } from './share-page'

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

// The share link and the invite (canvas "Meet: fixes, share links and invites"): the share sheet
// after Open the room, the join screen with the short link, and the card picture of the link.
it.describe('the share link of a meeting', () => {
  it.use({ viewport: { width: 1280, height: 800 }, colorScheme: 'dark' })

  it('the picture of the share sheet', async ({ page }) => {
    await openDesignMeeting(page)
    await page.evaluate(() => document.fonts.ready)
    await expect(page.locator('[data-test-meet-share-sheet]')).toHaveScreenshot('share-sheet.png')
  })

  it('the picture of the join screen with the short link', async ({ page }) => {
    await openDesignMeeting(page)
    await page.getByRole('button', { name: 'Go to the room' }).click()
    await page.evaluate(() => document.fonts.ready)
    // The camera of the test browser and the id of the new room change from run to run: they
    // are masked.
    await page.setViewportSize({ width: 1280, height: 1100 })
    await expect(page).toHaveScreenshot('share-prejoin.png', {
      mask: [
        page.locator('[data-test-inlay-meeting-prejoin] figure'),
        page.locator('[data-test-inlay-meeting-prejoin] button[aria-describedby]'),
        page.locator('.meet-room-id'),
      ],
    })
  })

  it('the card picture of the link', async ({ page }) => {
    const { codeRequest } = await openDesignMeeting(page)
    const { image } = codeRequest().postDataJSON() as { image: string }
    expect(Buffer.from(image, 'base64')).toMatchSnapshot('share-card.png', {
      maxDiffPixelRatio: 0.01,
    })
  })
})

// "Talk" on the setup page (canvas "Meet setup: talk to the agent, fixed"): the bars of the level
// around the big button, the switch of "Read replies aloud", the voice and the microphone menus.
it('the picture of the bar of "Talk" while it listens', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.goto(story('Inlay/Meeting/Setup, talk to the agent'))
  await page.locator('[data-test-inlay-setup-talk]').click()
  const setup = page.locator('[data-test-inlay-meeting-setup][data-voice="listening"]')
  await expect(setup).toBeVisible()
  await expect(page.locator('[data-test-inlay-setup-voice-microphone]')).toBeVisible()
  await page.evaluate(() => document.fonts.ready)
  await expect(page.locator('[data-test-inlay-setup-voice]')).toHaveScreenshot('talk-listening.png')
})
