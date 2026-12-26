// The meeting of the present tests, the tile tests and the pictures: Ana Lima, Ben
// Okafor and Chidi Mensah in one call on the meet page of the built site, with a Slides and a
// Board document, as in the pictures of the design (docs/design/meet-present/). The call and the
// documents use the relay in memory (docs-app/e2e/relay.ts).
import { expect } from '@playwright/test'
import type { Browser, Locator, Page } from '@playwright/test'
import { MEET } from './share-page'
import { test } from './setup-page'

export const DESKTOP = { width: 1280, height: 800 }
export const PHONE = { width: 390, height: 844 }

export type Name = 'ana' | 'ben' | 'chidi'
const NAMES: Record<Name, string> = { ana: 'Ana Lima', ben: 'Ben Okafor', chidi: 'Chidi Mensah' }

/**
 * The first character of each random id of the page of a person. The colour of a person comes
 * from the id, so the pictures are the same in each run: Ana yellow, Ben green, Chidi blue.
 */
const FIRST: Record<Name, string> = { ana: '5', ben: '4', chidi: '3' }

export interface Scene {
  /** The person of the pictures: the only one with a camera (off) and a microphone. */
  pictured?: Name
  /**
   * The person who starts the room and makes the documents. Ben joins last. When the pictures are
   * of Ben, he joins second.
   */
  starter?: 'ana' | 'chidi'
  /** True: the person of the pictures is on a phone. */
  phone?: boolean
  /** The colour scheme of each page. Default `light`. */
  scheme?: 'light' | 'dark'
}

/** A person in a browser of their own. Without devices, the tile shows the initials. */
async function person(browser: Browser, name: Name, scene: Scene): Promise<Page> {
  const devices = scene.pictured === name
  const small = devices && scene.phone === true
  const context = await browser.newContext({
    viewport: small ? PHONE : DESKTOP,
    deviceScaleFactor: small ? 2 : 1,
    hasTouch: small,
    colorScheme: scene.scheme ?? 'light',
  })
  await context.addInitScript(
    ([first, hasDevices]) => {
      const real = crypto.randomUUID.bind(crypto)
      crypto.randomUUID = () =>
        `${String(first)}${real().slice(1)}` as ReturnType<Crypto['randomUUID']>
      // The camera, the microphone and the screen of the tests: a canvas and an audio node. So
      // the tests need no browser option, and a person with no devices has none.
      const picture = () => {
        const canvas = document.createElement('canvas')
        canvas.width = 640
        canvas.height = 360
        canvas.getContext('2d')?.fillRect(0, 0, 640, 360)
        return canvas.captureStream(5)
      }
      const media = navigator.mediaDevices
      media.getDisplayMedia = () => Promise.resolve(picture())
      if (hasDevices !== true) {
        media.getUserMedia = () =>
          Promise.reject(new DOMException('No device in this test.', 'NotAllowedError'))
        return
      }
      media.getUserMedia = constraints => {
        const stream = new MediaStream()
        if (constraints?.video)
          for (const track of picture().getVideoTracks()) stream.addTrack(track)
        if (constraints?.audio) {
          const sound = new AudioContext().createMediaStreamDestination().stream
          for (const track of sound.getAudioTracks()) stream.addTrack(track)
        }
        return Promise.resolve(stream)
      }
      media.enumerateDevices = () =>
        Promise.resolve([
          { deviceId: 'camera', groupId: 'test', kind: 'videoinput', label: 'Test camera' },
          { deviceId: 'microphone', groupId: 'test', kind: 'audioinput', label: 'Test microphone' },
        ] as MediaDeviceInfo[])
    },
    [FIRST[name], devices] as const,
  )
  return context.newPage()
}

/** Joins the call. A person with devices turns the camera off first. */
async function joinCall(page: Page, name: Name, devices: boolean): Promise<void> {
  await page.getByLabel('Your name').fill(NAMES[name])
  if (devices) {
    const camera = test(page, 'inlay-meeting-prejoin').locator(
      '[data-test-inlay-meeting-camera-off]',
    )
    await camera.waitFor()
    await camera.click()
  }
  await page.getByRole('button', { name: /^Join/ }).click()
  await page.locator('[data-test-inlay-meeting-call][data-state="connected"]').waitFor()
}

/** A control of the call: in the rail of a desktop, or in the toolbar of a phone. */
export const control = (page: Page, name: string): Locator =>
  page
    .getByRole('group', { name: 'Meeting controls' })
    .getByRole('button', { name, exact: true })
    .or(page.locator('[data-jn-shell-toolbar]').getByRole('button', { name, exact: true }))
    .first()

export const mode = (page: Page, name: string): Locator =>
  page.getByRole('tab', { name, exact: true })

export const tiles = (page: Page): Locator => test(page, 'inlay-meeting-tile')
export const stage = (page: Page): Locator => test(page, 'meet-stage')
export const presenterBar = (page: Page): Locator => test(page, 'meet-presenter-bar')
export const menuRow = (page: Page, title: string): Locator =>
  test(page, 'meet-present-row').filter({ hasText: title })

/** The slides of the deck. A new deck has no slide, so the person who starts it writes them. */
const DECK = [
  ['Intro', 'Two people edit this deck at the same time.'],
  ['Plan', 'The initials on a small slide are the people who look at it.'],
  ['Ship', 'Click New slide to add a slide at the end of the deck.'],
] as const

/** Writes the three slides in the open deck, and goes back to the first one. */
async function writeDeck(page: Page): Promise<void> {
  const slides = page.locator('[data-test-meet-document][data-kind="slides"]')
  const title = slides.getByRole('textbox', { name: 'Slide title' })
  const thumb = (name: string) => slides.getByRole('button', { name, exact: true })
  for (const [index, [name, text]] of DECK.entries()) {
    await slides.getByRole('button', { name: 'New slide' }).first().click()
    // A deck can open the new slide itself. Else a click in the list opens it.
    const made = thumb(`Slide ${index + 1}`)
    if (await made.isVisible()) await made.click()
    await title.fill(name)
    await slides.getByRole('textbox', { name: /^Slide of/u }).click()
    await page.keyboard.type(text)
    await expect(thumb(name)).toBeVisible()
  }
  await thumb('Intro').click()
  await expect(title).toHaveValue('Intro')
}

/**
 * Opens a room with the three people in the call, and a Slides and a Board document. Ana has the
 * Slides tab open. A page has the tiles in the order of the joins, so the starter and the order
 * of the joins give the order of the tiles of the design.
 */
export async function meeting(
  browser: Browser,
  scene: Scene = {},
): Promise<Record<Name, Page> & { link: string }> {
  const [first, second]: Name[] = scene.starter === 'chidi' ? ['chidi', 'ana'] : ['ana', 'chidi']
  const start = await person(browser, first!, scene)
  await start.goto(MEET)
  await start.getByRole('button', { name: 'Start now' }).click()
  await start.getByLabel('Meeting link').waitFor()
  await start.waitForURL(/#room=/u)
  const link = start.url()
  await joinCall(start, first!, scene.pictured === first)
  await mode(start, 'Workspace').click()
  await start.getByRole('button', { name: 'New slides', exact: true }).click()
  await start.getByRole('tab', { name: 'Slides' }).waitFor()
  await writeDeck(start)
  await start.getByRole('button', { name: 'New document' }).click()
  await start.getByRole('button', { name: 'New board', exact: true }).click()
  await start.getByRole('tab', { name: 'Board' }).waitFor()
  await start.getByRole('tab', { name: 'Slides' }).click()
  await start.locator('[data-test-meet-document][data-kind="slides"]').waitFor()
  const pages: Partial<Record<Name, Page>> = { [first!]: start }
  // A person who joins last gets the signals of the two others at the same time, and the first
  // signal gives the first tile. So Ben joins before the last person when the pictures are of him.
  const joins: Name[] = scene.pictured === 'ben' ? ['ben', second!] : [second!, 'ben']
  for (const name of joins) {
    const page = await person(browser, name, scene)
    await page.goto(link.replace(/&mode=\w+/u, ''))
    await joinCall(page, name, scene.pictured === name)
    pages[name] = page
    // The next person joins when this person has a tile for each person in the call.
    await tiles(page)
      .nth(Object.keys(pages).length - 1)
      .waitFor()
  }
  const { ana, ben, chidi } = pages
  if (!ana || !ben || !chidi) throw new Error('A person did not join.')
  for (const page of [ana, ben, chidi]) await tiles(page).nth(2).waitFor()
  if (first !== 'ana') {
    await mode(ana, 'Workspace').click()
    await ana.getByRole('tab', { name: 'Slides' }).click()
    await ana.locator('[data-test-meet-document][data-kind="slides"]').waitFor()
  }
  return { ana, ben, chidi, link }
}

/** A person chooses the document `title` in the Present menu. */
export async function present(page: Page, title: string): Promise<void> {
  await control(page, 'Present').click()
  await menuRow(page, title).click()
}

/** The presenter puts the pointer on the slide, at the place of the design. */
export async function point(page: Page): Promise<void> {
  const box = await page.locator('.demo-slide').boundingBox()
  if (!box) throw new Error('The page shows no slide.')
  await page.mouse.move(box.x + box.width * 0.56, box.y + box.height * 0.52)
}
