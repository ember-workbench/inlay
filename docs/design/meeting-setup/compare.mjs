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
} finally {
  await browser.close()
}
