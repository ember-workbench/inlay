// The pictures of the build, at the sizes of the design (docs/design/meeting-setup/): the setup
// page 1440 px wide, the setup page by hand, and the room at 1280 by 800 px. Playwright keeps them
// in __screenshots__ and compares each run with them. After a change of the look, take them again:
//
//   pnpm test:e2e screenshots --update-snapshots
import { expect, test as it } from '@playwright/test'
import type { Browser, Page } from '@playwright/test'
import { story } from './setup-page'
import { control, meeting, menuRow, point, present, presenterBar } from './present-page'
import type { Scene } from './present-page'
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

// "Present a document on the stage" (docs/design/meet-present/): the five states of the design,
// at the sizes of its pictures, with Ana Lima (the presenter), Ben Okafor and Chidi Mensah in a
// real call. The id of the room, the clock and a video change from run to run: they are masked.
it.describe('present a document on the stage', () => {
  it.describe.configure({ timeout: 90_000 })

  const shown = '[data-test-meet-stage][data-state="shown"]'

  /** Compares the page of a person with the picture `file`. */
  async function picture(page: Page, file: string): Promise<void> {
    // The header of a document shows each person one time (decision 14), so the picture shows
    // the people of the document. The picture waits until the three people are there.
    const header = page.getByRole('list', { name: 'People in the file' })
    if ((await header.count()) > 0) await expect(header.getByRole('listitem')).toHaveCount(3)
    await page.evaluate(() => document.fonts.ready)
    await expect(page).toHaveScreenshot(file, {
      mask: [page.locator('.meet-room-id'), page.locator('.meet-clock'), page.locator('video')],
    })
  }

  /** The meeting with Ana as the presenter of Slides, and the pointer on the slide. */
  async function presented(browser: Browser, scene: Scene) {
    const people = await meeting(browser, scene)
    await present(people.ana, 'Slides')
    await expect(presenterBar(people.ana)).toBeVisible()
    await expect(people.ben.locator(shown)).toBeVisible()
    await expect(people.chidi.locator(shown)).toBeVisible()
    await point(people.ana)
    await expect(people.ben.locator('[data-test-meet-stage-pointer]')).toBeVisible()
    return people
  }

  it('the picture of the start: the menu "Present to the meeting"', async ({ browser }) => {
    const { ana } = await meeting(browser, { pictured: 'ana' })
    await ana.getByRole('tab', { name: /^Docs/u }).click()
    await control(ana, 'Present').click()
    await expect(menuRow(ana, 'Slides')).toBeVisible()
    await picture(ana, 'present-start.png')
  })

  it('the picture of the presenter: the bar, the LIVE mark and the Presenting mark', async ({
    browser,
  }) => {
    const { ana, ben, chidi } = await meeting(browser, { pictured: 'ana' })
    await ana.getByRole('tab', { name: /^Docs/u }).click()
    await present(ana, 'Slides')
    await expect(presenterBar(ana)).toBeVisible()
    await expect(ben.locator(shown)).toBeVisible()
    await expect(chidi.locator(shown)).toBeVisible()
    await ana.mouse.move(640, 700)
    await picture(ana, 'present-presenter.png')
  })

  it('the picture of the audience: the stage', async ({ browser }) => {
    const { ben } = await presented(browser, { pictured: 'ben', starter: 'chidi' })
    await picture(ben, 'present-audience.png')
  })

  it('the picture of the take-over question', async ({ browser }) => {
    const { ben } = await presented(browser, { pictured: 'ben', starter: 'chidi' })
    await present(ben, 'Board')
    await expect(ben.locator('[data-test-meet-take-over]')).toBeVisible()
    await picture(ben, 'present-take-over.png')
  })

  it('the picture of the stage on a phone', async ({ browser }) => {
    const { ben } = await presented(browser, { pictured: 'ben', phone: true })
    await picture(ben, 'present-phone.png')
  })
})

// The actions of a tile and the menus of the call (canvas "Inlay Meet: tile actions and menus").
// The meet page gives the pictures of the menus, because it sets its own colours. The camera is
// off, so a tile shows the initials.
it.describe('the tile actions and the menus of the call', () => {
  it.describe.configure({ timeout: 90_000 })

  const tile = (page: Page, name: string) =>
    page.locator(`[data-test-inlay-meeting-tile][aria-label="${name}"]`)
  const OWN = 'Ana Lima (you)'

  for (const scheme of ['dark', 'light'] as const)
    it(`the pictures of the menus on the meet page, ${scheme}`, async ({ browser }) => {
      const { ana } = await meeting(browser, { pictured: 'ana', scheme })
      await ana.getByRole('tab', { name: 'Grid', exact: true }).click()
      await ana.evaluate(() => document.fonts.ready)
      const menu = ana.getByRole('menu')
      const picture = async (file: string) => {
        await expect(ana).toHaveScreenshot(`tile-${file}-${scheme}.png`, {
          mask: [ana.locator('.meet-room-id'), ana.locator('.meet-clock')],
        })
        await ana.keyboard.press('Escape')
        await ana.keyboard.press('Escape')
        await expect(menu).toHaveCount(0)
      }
      // The meet page names the own tile "You".
      await tile(ana, 'You').hover()
      await tile(ana, 'You').getByRole('button', { name: 'Options for You' }).click()
      await ana.getByRole('menuitem', { name: 'Hide my picture' }).hover()
      await picture('menu')

      await ana.getByRole('button', { name: 'Microphone and speaker devices' }).click()
      await ana.getByRole('menuitemradio').first().hover()
      await picture('microphone')

      await ana.getByRole('button', { name: 'Camera devices' }).click()
      await ana.getByRole('menuitem', { name: 'Background' }).hover()
      await expect(menu).toHaveCount(2)
      await picture('camera')

      await control(ana, 'More').click()
      await ana.getByRole('menuitemcheckbox', { name: 'Full screen' }).hover()
      await picture('more')

      // Ana is the host: she can ask Ben to mute.
      await tile(ana, 'Ben Okafor').hover()
      await expect(tile(ana, 'Ben Okafor')).toHaveScreenshot(`tile-host-${scheme}.png`)
    })

  /** A story with no picture of the camera: a frame of a video is not the same in each run. */
  async function open(page: Page, name: string): Promise<void> {
    await page.goto(story(name))
    await expect(tile(page, OWN)).toBeVisible()
    await page.addStyleTag({ content: 'video { visibility: hidden }' })
    await page.evaluate(() => document.fonts.ready)
  }

  it('the pictures of the states of the actions', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 })
    await open(page, 'Inlay/Meeting/Call, background blur')
    const own = tile(page, OWN)
    const pin = own.getByRole('button', { name: 'Pin for me' })
    await page.mouse.move(0, 0)
    await expect(own).toHaveScreenshot('tile-state-rest.png')
    await own.hover()
    await expect(own).toHaveScreenshot('tile-state-pointer.png')
    await pin.hover()
    await expect(page.getByRole('tooltip', { name: 'Pin for me' })).toBeVisible()
    await expect(own).toHaveScreenshot('tile-state-tooltip.png')
    await own.getByRole('button', { name: 'Background' }).click()
    await page.getByRole('menuitemradio', { name: 'Light blur' }).hover()
    await expect(page).toHaveScreenshot('tile-state-background.png')
    await page.keyboard.press('Escape')
    await page.mouse.move(0, 0)
    // Escape gives the focus back to the Background button, so Tab goes to the pin.
    await expect(own.getByRole('button', { name: 'Background' })).toBeFocused()
    await page.keyboard.press('Tab')
    await expect(pin).toBeFocused()
    await expect(page.getByRole('tooltip', { name: 'Pin for me' })).toBeVisible()
    await expect(own).toHaveScreenshot('tile-state-focus.png')
  })

  it('the picture of the marks and of the small tiles', async ({ page }) => {
    await page.setViewportSize({ width: 1000, height: 800 })
    await open(page, 'Inlay/Meeting/Call, tile marks')
    await tile(page, 'Dan Ross').hover()
    // The picture of one tile: in a large picture, a button is less than the permitted difference.
    await expect(tile(page, 'Dan Ross')).toHaveScreenshot('tile-marks.png')
    await open(page, 'Inlay/Meeting/Call, narrow column')
    await tile(page, OWN).hover()
    await tile(page, OWN).getByRole('button').click()
    await expect(page.getByRole('menu')).toBeVisible()
    await expect(page).toHaveScreenshot('tile-small.png')
  })

  it('the picture of a touch screen', async ({ browser }) => {
    const context = await browser.newContext({
      viewport: { width: 460, height: 700 },
      hasTouch: true,
    })
    const page = await context.newPage()
    await open(page, 'Inlay/Meeting/Call, narrow column')
    await expect(page.locator('[data-test-inlay-meeting-tiles]')).toHaveScreenshot('tile-touch.png')
    await context.close()
  })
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
