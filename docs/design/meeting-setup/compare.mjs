// Takes the pictures of the built stories, to put beside the pictures of the design.
//
//   node docs/design/meeting-setup/compare.mjs [base]
//
// `base` is the address of the stories page, for example http://localhost:4310/jig/ (the
// default) or a file address of `test-app/dist-jig/index.html`. The pictures go next to this
// script: `setup.built.png` (1440 px wide, the full page) and `room.built.png` (1280 by 800).
// Playwright and Chromium come with the machine; this script is not part of the gate.
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

// Playwright is outside the workspace (it is not a dependency), so `require` finds it.
const { chromium } = createRequire(import.meta.url)('playwright')

const here = dirname(fileURLToPath(import.meta.url))
const base = process.argv[2] ?? 'http://localhost:4310/jig/'

const story = name => `${base}?jig-canvas&story=${encodeURIComponent(name)}`

const shots = [
  {
    story: 'Inlay/Meeting/Setup, Acme Legal',
    file: 'setup.built.png',
    viewport: { width: 1440, height: 1900 },
    fullPage: true,
  },
  {
    story: 'Inlay/Meeting/Setup, by hand',
    file: 'setup-by-hand.built.png',
    viewport: { width: 1440, height: 2290 },
    fullPage: true,
  },
  {
    story: 'Inlay/Meeting/Room, Acme Legal',
    file: 'room.built.png',
    viewport: { width: 1280, height: 800 },
    fullPage: false,
  },
]

const browser = await chromium.launch()
try {
  for (const shot of shots) {
    const page = await browser.newPage({ viewport: shot.viewport, deviceScaleFactor: 1 })
    page.on('pageerror', error => console.error(`${shot.story}: ${error.message}`))
    await page.goto(story(shot.story))
    try {
      await page.waitForSelector('[data-test-inlay-meeting-setup], [data-test-inlay-meeting-room]')
      // The canvas of Jig has a margin and a padding; the design has none.
      await page.evaluate(() => {
        document.body.style.margin = '0'
        const root = document.querySelector(
          '[data-test-inlay-meeting-setup], [data-test-inlay-meeting-room]',
        )
        if (root?.parentElement) root.parentElement.style.padding = '0'
      })
      await page.waitForTimeout(500)
      await page.screenshot({ path: join(here, shot.file), fullPage: shot.fullPage })
      console.log(`${shot.file}: ${shot.story}`)
    } catch (error) {
      process.exitCode = 1
      console.error(`${shot.story}: ${error instanceof Error ? error.message : String(error)}`)
    } finally {
      await page.close()
    }
  }
  await drive(browser)
  await driveByHand(browser)
} finally {
  await browser.close()
}

/**
 * Drives the setup page as the design script does, and checks that the preview, the tokens, the
 * contrast pills and the theme file change. Each check prints `ok` or `FAIL`.
 */
async function drive(browser) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 1900 } })
  await page.goto(story('Inlay/Meeting/Setup, Acme Legal'))
  await page.waitForSelector('[data-test-inlay-meeting-setup]')
  const texts = selector => page.locator(selector).allInnerTexts()
  const text = selector => page.locator(selector).first().innerText()
  const check = async (name, read, expected) => {
    const value = await read()
    const pass = JSON.stringify(value).includes(expected)
    if (!pass) process.exitCode = 1
    console.log(`${pass ? 'ok  ' : 'FAIL'} ${name}: ${JSON.stringify(value)}`)
  }
  const tokens = () => texts('[data-test-inlay-setup-token-value]')
  const pills = () => texts('[data-test-inlay-setup-check]')
  const file = () => texts('[data-test-inlay-setup-theme-line]')
  const accent = () =>
    page
      .locator('[data-test-inlay-setup-room]')
      .evaluate(element => element.style.getPropertyValue('--inlay-meeting-accent').trim())

  await page.click('[data-test-inlay-setup-sample="tidewater"]')
  await check('Tidewater tokens', tokens, '#0e7490')
  await check('Tidewater pills', pills, 'Text on accent 5.4:1 passes')
  await check('Tidewater theme file', file, 'tenant tidewater-clinic')
  await check('Tidewater preview accent', accent, '#0e7490')
  await page.click('[data-test-inlay-setup-sample="default"]')
  await check('Default tokens', tokens, '#047857')
  await check('Default note', () => texts('[data-test-inlay-setup-agent]'), 'No colours, so')
  await page.click('[data-test-inlay-setup-sample="acme"]')
  await check('Acme pills', pills, 'Text on accent 11.5:1 passes')
  await check('Acme theme file', file, '--inlay-meeting-font: Georgia, serif;')

  await page.fill('[data-test-inlay-setup-item-input]', 'Questions')
  await page.click('[data-test-inlay-setup-item-add]')
  await check('Agenda after add', () => text('[data-test-inlay-setup-total]'), '50 of 45 min')
  await check('Fit after add', () => text('[data-test-inlay-setup-fit]'), 'Over by 5 min')
  await check('Preview after add', () => text('[data-test-inlay-setup-room-agenda]'), '5 items')
  await page.click('[data-test-inlay-setup-item-remove][aria-label="Remove Questions"]')
  await check('Fit after remove', () => text('[data-test-inlay-setup-fit]'), 'Fits')
  await page.selectOption('[data-test-inlay-setup-length]', '60')
  await check('Fit after length', () => text('[data-test-inlay-setup-fit]'), '15 min free')
  await check('Time after length', () => text('[data-test-inlay-setup-when]'), 'to 11:00 AM')

  await page.fill('[data-test-inlay-setup-document-input]', 'Where to meet')
  await page.selectOption('[data-test-inlay-setup-document-kind-input]', 'poll')
  await page.click('[data-test-inlay-setup-document-add]')
  await check(
    'Preview documents',
    () => texts('[data-test-inlay-setup-room-document]'),
    'Where to meet',
  )
  await page.click('[data-test-inlay-setup-document-remove][aria-label="Remove Where to meet"]')
  await check(
    'Documents after remove',
    () => texts('[data-test-inlay-setup-document-title]'),
    'Denver office options',
  )
  await page.close()
}

/** Drives the page with no agent: the livery card by hand, as `setL`, `usePaste` and `resetLivery`. */
async function driveByHand(browser) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 2290 } })
  await page.goto(story('Inlay/Meeting/Setup, by hand'))
  await page.waitForSelector('[data-test-inlay-meeting-setup]')
  const texts = selector => page.locator(selector).allInnerTexts()
  const check = async (name, read, expected) => {
    const value = await read()
    const pass = JSON.stringify(value).includes(expected)
    if (!pass) process.exitCode = 1
    console.log(`${pass ? 'ok  ' : 'FAIL'} ${name}: ${JSON.stringify(value)}`)
  }
  const tokens = () => texts('[data-test-inlay-setup-token-value]')
  const pills = () => texts('[data-test-inlay-setup-check]')
  const file = () => texts('[data-test-inlay-setup-theme-line]')
  const count = selector => () => page.locator(selector).count()

  await check('By hand: no interview', count('[data-test-inlay-setup-interview]'), '0')
  await check(
    'By hand: no mode switch',
    count('[role="group"][aria-label="How to set up the meeting"]'),
    '0',
  )
  await page.fill('[data-test-inlay-setup-brand-input]', 'Harbour Dental')
  await check('Brand in the file', file, 'tenant harbour-dental')
  await check('Brand in the tab', () => texts('[data-test-inlay-setup-tab]'), 'Harbour Dental')
  await page.fill('[data-test-inlay-setup-paste]', '#0e7490, #0b1720')
  await page.click('[data-test-inlay-setup-paste-use]')
  await check('Paste: tokens', tokens, '#0b1720')
  await check('Paste: roles', () => texts('[data-test-inlay-setup-drop]'), 'Background')
  await page.locator('[data-test-inlay-setup-colour="accent"]').fill('#b7791f')
  await check('Colour: pill fails', pills, 'Text on accent 3.6:1 fails')
  await page.selectOption('[data-test-inlay-setup-corners]', '0px')
  await page.selectOption('[data-test-inlay-setup-font]', 'serif')
  await check('Corners in the file', file, '--inlay-meeting-radius: 0px;')
  await check('Font in the file', file, '--inlay-meeting-font: Georgia, serif;')
  await page.click('[data-test-inlay-setup-reset]')
  await check('Reset: tokens', tokens, '#047857')
  await check('Reset: file', file, 'tenant meetings')
  await page.close()
}
