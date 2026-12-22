// The pictures of the build, at the sizes of the design (docs/design/meeting-setup/): the setup
// page 1440 px wide, the setup page by hand, and the room at 1280 by 800 px. Playwright keeps them
// in __screenshots__ and compares each run with them. After a change of the look, take them again:
//
//   pnpm test:e2e screenshots --update-snapshots
import { expect, test as it } from '@playwright/test'
import { story } from './setup-page'
import { MEET, openDesignMeeting } from './share-page'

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
    // The browser refuses the camera after a time. Then the button is active.
    await expect(page.getByRole('button', { name: 'Join now' })).toBeEnabled()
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

// The one bar of the setup page (canvas "Meeting setup: one top bar", alternative A): each state
// of the bar at the width of a phone, a tablet and a desktop.
const BAR_STATES = [
  { name: 'interview', story: 'Inlay/Meeting/Setup, talk to the agent', then: 'none' },
  { name: 'ready', story: 'Inlay/Meeting/Setup', then: 'none' },
  { name: 'check', story: 'Inlay/Meeting/Setup', then: 'check' },
  { name: 'by-hand', story: 'Inlay/Meeting/Setup, by hand', then: 'none' },
  {
    name: 'not-open',
    story: 'Inlay/Meeting/Setup, the room opens at the second try',
    then: 'open',
  },
] as const

for (const state of BAR_STATES)
  for (const width of [390, 768, 1280])
    it(`the picture of the bar: ${state.name} at ${width} px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 844 })
      await page.goto(story(state.story))
      const root = page.locator('[data-test-inlay-meeting-setup]')
      await expect(root).toBeVisible()
      const review = root.getByRole('button', { name: 'Check the meeting' })
      if (state.then !== 'none' && (await review.count()) > 0) await review.click()
      if (state.then === 'open') {
        await root.getByRole('button', { name: 'Open the room' }).click()
        await expect(root).toHaveAttribute('data-state', 'failed')
        // The alert row is a part of the top of the page: the picture has it.
        await expect(root.getByRole('alert')).toBeVisible()
      }
      await page.evaluate(() => document.fonts.ready)
      await expect(page.locator('[data-inlay-setup-bar]')).toHaveScreenshot(
        `bar-${state.name}-${width}.png`,
      )
    })

// The setup page in the whole meet page: the bar has the brand and the scheme control of the
// page, and the page has no other bar.
for (const viewport of [
  { width: 390, height: 844 },
  { width: 1280, height: 800 },
])
  it(`the picture of the setup page on the meet page at ${viewport.width} px`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'dark' })
    await page.setViewportSize(viewport)
    await page.goto(MEET)
    await page.getByRole('button', { name: 'Set up a meeting' }).click()
    await expect(page.locator('[data-inlay-setup-bar]')).toBeVisible()
    await page.evaluate(() => document.fonts.ready)
    await expect(page).toHaveScreenshot(`bar-meet-${viewport.width}.png`)
  })

// The chat with links: a link in the accent colour, and the preview card of the first link. The
// picture of the card comes from the test, so the test needs no network.
it('the picture of the chat with a link and its preview card', async ({ page }) => {
  const pixel =
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='
  await page.route('https://ember-workbench.dev/jig/social-card.png', route =>
    route.fulfill({ contentType: 'image/png', body: Buffer.from(pixel, 'base64') }),
  )
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.goto(story('Inlay/Meeting/Panel, chat with links'))
  const panel = page.locator('[data-test-inlay-meeting-panel]')
  const card = panel.locator('[data-test-inlay-meeting-chat-preview]')
  await expect(card).toBeVisible()
  await expect(card.locator('img')).toHaveJSProperty('complete', true)
  await page.evaluate(() => document.fonts.ready)
  await expect(panel).toHaveScreenshot('chat-links.png')
})

// The map (the design board "Map co-edit", version A): the tools, the features card, the chips,
// the pointer of Ben and the frame of follow, in the map of Ana. At 1280 px the map has its wide
// layout, in the light and the dark scheme. At 390 px it has its narrow layout.
const MAPS = [
  { file: 'map-1280.png', width: 1280, scheme: 'light' },
  { file: 'map-dark-1280.png', width: 1280, scheme: 'dark' },
  { file: 'map-390.png', width: 390, scheme: 'light' },
]

for (const shot of MAPS)
  it(`the picture of the map at ${shot.width} px, ${shot.scheme}`, async ({ page }) => {
    const errors: string[] = []
    page.on('pageerror', error => errors.push(error.message))
    await page.setViewportSize({ width: shot.width, height: 1200 })
    await page.goto(story('Inlay/Map/Two maps'))
    // The dark scheme of Joinery is the class `dark` of the root element, as an app sets it.
    await page.evaluate(
      scheme => document.documentElement.classList.toggle('dark', scheme === 'dark'),
      shot.scheme,
    )
    const ana = page.getByRole('region', { name: 'Ana', exact: true })
    const ben = page.getByRole('region', { name: 'Ben', exact: true })
    const edited = ana.locator('[data-test-inlay-map-feature-detail]').first()
    // Ben clicks the venue area at the centre of his map. Draw loads after the map, so the click
    // repeats until Draw selects the feature.
    await expect(async () => {
      await ben.locator('canvas').click()
      await expect(edited).toHaveText('Area · Ben edits it', { timeout: 1000 })
    }).toPass()
    await ana.getByRole('button', { name: 'Follow Ben' }).click()
    await expect(ana.locator('[data-test-inlay-map]')).toHaveAttribute('data-state', 'following')
    // The click on the chip took the pointer from the map of Ben: put it there again.
    await ben.locator('canvas').hover()
    await expect(ana.locator('.inlay-map-pointer')).toHaveText('Ben')
    // The attribution of MapLibre closes by itself after a time in a narrow map, so the picture
    // does not have it.
    await page.addStyleTag({ content: '.maplibregl-ctrl-attrib { visibility: hidden }' })
    await page.evaluate(() => document.fonts.ready)
    await expect(ana).toHaveScreenshot(shot.file)
    expect(errors).toEqual([])
  })
