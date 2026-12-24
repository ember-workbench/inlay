// Takes the pictures of the built meet page in the five states of the design, to put beside the
// pictures of the design.
//
//   node docs/design/meet-present/compare.mjs [meet page]
//
// `meet page` is the address of the meet page with a relay on this computer in its query. The
// default is the page and the relay of the end-to-end tests (`pnpm site:serve`, and
// `RELAY_PORT=5186 node docs-app/e2e/relay.ts`):
//
//   http://localhost:4173/inlay/guide/meet?relay=ws://localhost:5186
//
// The pictures go next to this script: `start.built.png`, `presenter.built.png`,
// `audience.built.png` and `take-over.built.png` (1280 by 800), and `phone.built.png` (390 by
// 844, at 2x pixels). Each run makes its own rooms. Playwright and Chromium come with the
// machine; this script is not part of the gate.
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

// Playwright is outside the workspace (it is not a dependency), so `require` finds it.
const { chromium } = createRequire(import.meta.url)('playwright')

const here = dirname(fileURLToPath(import.meta.url))
const MEET = process.argv[2] ?? 'http://localhost:4173/inlay/guide/meet?relay=ws://localhost:5186'

const DESKTOP = { width: 1280, height: 800 }
const PHONE = { width: 390, height: 844 }

// A fake camera and microphone for the person of the picture, with no question about them.
const browser = await chromium.launch({
  args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'],
})

/**
 * A person in a browser of their own. `first` is the first character of each random id of the
 * page: the call puts the tiles in the order of the ids, and each other person gets a colour of
 * `AVATAR_COLOURS` in the order of the tiles, so the pictures are the same in each run. A person
 * with `devices` false has no camera and no microphone: the tile shows the initials.
 */
async function person({ first, devices = false, viewport = DESKTOP, scale = 1 }) {
  const context = await browser.newContext({
    viewport,
    deviceScaleFactor: scale,
    colorScheme: 'light',
    permissions: devices ? ['camera', 'microphone'] : [],
    hasTouch: viewport === PHONE,
  })
  await context.addInitScript(
    ([char, hasDevices]) => {
      const real = crypto.randomUUID.bind(crypto)
      crypto.randomUUID = () => char + real().slice(1)
      if (!hasDevices && navigator.mediaDevices)
        navigator.mediaDevices.getUserMedia = () =>
          Promise.reject(new DOMException('No device in this picture.', 'NotAllowedError'))
    },
    [first, devices],
  )
  const page = await context.newPage()
  page.on('pageerror', error => console.error(`page error: ${error.message}`))
  return page
}

/** Joins the call as `name`, with the camera off when the person has one. */
async function joinCall(page, name, devices) {
  await page.getByLabel('Your name').fill(name)
  if (devices) {
    const camera = page.locator(
      '[data-test-inlay-meeting-prejoin] [data-test-inlay-meeting-camera-off]',
    )
    await camera.waitFor()
    await camera.click()
  }
  await page.getByRole('button', { name: 'Join now' }).click()
  await page.locator('[data-test-inlay-meeting-call][data-state="connected"]').waitFor()
}

const control = (page, name) =>
  page
    .getByRole('group', { name: 'Meeting controls' })
    .getByRole('button', { name, exact: true })
    .or(page.locator('[data-jn-shell-toolbar]').getByRole('button', { name, exact: true }))
    .first()

/**
 * A room with Ana Lima, Ben Okafor and Chidi Mensah in the call, and a Slides and a Board
 * document. `pictured` is the person of the picture, who has a camera (off) and a microphone.
 * `order` is the first character of the ids of each person.
 */
async function room({ pictured, order, starter = 'ana', phone = false }) {
  const NAMES = { ana: 'Ana Lima', ben: 'Ben Okafor', chidi: 'Chidi Mensah' }
  const make = name =>
    person({
      first: order[name],
      devices: pictured === name,
      ...(phone && pictured === name ? { viewport: PHONE, scale: 2 } : {}),
    })
  // A page has the tiles in the order of the joins, so the order of the joins is the order of
  // the tiles in the design. Ben, the person of three pictures, joins last.
  const [first, second] = starter === 'ana' ? ['ana', 'chidi'] : ['chidi', 'ana']
  const pages = { [first]: await make(first) }
  const start = pages[first]
  await start.goto(MEET)
  await start.getByRole('button', { name: 'Start a room' }).click()
  await start.getByLabel('Meeting link').waitFor()
  // The page writes the room, and then its short link, into the address.
  await start.waitForFunction(() =>
    /room=|^\/[a-z]{3}-[a-z]{4}-[a-z]{3}$/.test(location.hash + location.pathname),
  )
  await start.waitForTimeout(1500)
  const link = start.url()
  await joinCall(start, NAMES[first], pictured === first)
  await start.getByRole('tab', { name: 'Workspace', exact: true }).click()
  await start.getByRole('button', { name: 'New slides', exact: true }).click()
  await start.getByRole('tab', { name: 'Slides' }).waitFor()
  await start.getByRole('button', { name: 'New document' }).click()
  await start.getByRole('button', { name: 'New board', exact: true }).click()
  await start.getByRole('tab', { name: 'Board' }).waitFor()
  await start.getByRole('tab', { name: 'Slides' }).click()
  await start.locator('[data-test-meet-document][data-kind="slides"]').waitFor()
  for (const name of [second, 'ben']) {
    pages[name] = await make(name)
    await pages[name].goto(link)
    await joinCall(pages[name], NAMES[name], pictured === name)
  }
  const { ana, ben, chidi } = pages
  for (const page of [ana, ben, chidi])
    await page.locator('[data-test-inlay-meeting-tile]').nth(2).waitFor()
  // Ana has the Slides tab open: the workspace of a person who joins shows no document.
  if (starter !== 'ana') {
    await ana.getByRole('tab', { name: 'Workspace', exact: true }).click()
    await ana.getByRole('tab', { name: 'Slides' }).click()
    await ana.locator('[data-test-meet-document][data-kind="slides"]').waitFor()
  }
  return { ana, ben, chidi }
}

/** Ana presents Slides, with the pointer on the slide as in the design. */
async function present(ana) {
  await control(ana, 'Present').click()
  await ana.locator('[data-test-meet-present-row]').filter({ hasText: 'Slides' }).click()
  await ana.locator('[data-test-meet-presenter-bar]').waitFor()
}

async function point(ana) {
  const box = await ana.locator('.demo-slide').boundingBox()
  await ana.mouse.move(box.x + box.width * 0.56, box.y + box.height * 0.52)
}

async function shoot(page, file) {
  await page.evaluate(() => document.fonts.ready)
  await page.waitForTimeout(700)
  await page.screenshot({ path: join(here, file) })
  console.log(file)
}

async function close(...pages) {
  for (const page of pages) await page.context().close()
}

// The order of the tiles in the design: Ana, Chidi, Ben on the page of Ana; Ben, Chidi, Ana on
// the page of Ben; and Ben, Ana, Chidi on the phone. The colours follow the order of the tiles.
const DESK_ORDER = { chidi: '3', ben: '4', ana: '5' }
const PHONE_ORDER = { ana: '1', chidi: '3', ben: '4' }

try {
  {
    // B1 and B2: the page of Ana.
    const { ana, ben, chidi } = await room({ pictured: 'ana', order: DESK_ORDER })
    await ana.getByRole('tab', { name: /^Docs/ }).click()
    await control(ana, 'Present').click()
    await ana.locator('[data-test-meet-present-menu]').waitFor()
    await shoot(ana, 'start.built.png')
    await ana.locator('[data-test-meet-present-row]').filter({ hasText: 'Slides' }).click()
    await ana.locator('[data-test-meet-presenter-bar]').waitFor()
    await ben.locator('[data-test-meet-stage][data-state="shown"]').waitFor()
    await chidi.locator('[data-test-meet-stage][data-state="shown"]').waitFor()
    await ana.mouse.move(640, 700)
    await shoot(ana, 'presenter.built.png')
    await close(ana, ben, chidi)
  }
  {
    // B3 and B4: the page of Ben.
    const { ana, ben, chidi } = await room({
      pictured: 'ben',
      order: DESK_ORDER,
      starter: 'chidi',
    })
    await present(ana)
    await ben.locator('[data-test-meet-stage][data-state="shown"]').waitFor()
    await point(ana)
    await ben.locator('[data-test-meet-stage-pointer]').waitFor()
    await shoot(ben, 'audience.built.png')
    await control(ben, 'Present').click()
    await ben.locator('[data-test-meet-present-row]').filter({ hasText: 'Board' }).click()
    await ben.locator('[data-test-meet-take-over]').waitFor()
    await shoot(ben, 'take-over.built.png')
    await close(ana, ben, chidi)
  }
  {
    // B5: the page of Ben on a phone.
    const { ana, ben, chidi } = await room({ pictured: 'ben', order: PHONE_ORDER, phone: true })
    await present(ana)
    await ben.locator('[data-test-meet-stage][data-state="shown"]').waitFor()
    await point(ana)
    await ben.locator('[data-test-meet-stage-pointer]').waitFor()
    await shoot(ben, 'phone.built.png')
    await close(ana, ben, chidi)
  }
} catch (error) {
  process.exitCode = 1
  console.error(error instanceof Error ? error.message : String(error))
} finally {
  await browser.close()
}
