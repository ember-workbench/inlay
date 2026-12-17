#!/usr/bin/env node
// Captures the pictures of the landing page (docs/site/index.html) from the built guide demos:
//
//   - images/kinds/<kind>-<scheme>.png: the pane of Ana on the demo page of each kind;
//   - images/hero-poster-<scheme>.png: the live demo (guide/#hero), which shows in the frame of
//     the hero until the frame draws;
//   - images/office/<app>-<scheme>.png: the two windows of an app of the office suite (Docs,
//     Sheets, Slides, Board and Whiteboard), in full screen.
//
// It uses the Playwright library that is installed on the machine, not a dependency of the repo.
// Build the site first, then run it:
//
//   pnpm guide:build && pnpm site:build
//   node docs/screenshots/capture.mjs            # each kind
//   node docs/screenshots/capture.mjs board map  # only these kinds
//   node docs/screenshots/capture.mjs office     # only the office suite
import { mkdirSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { serve } from '../../scripts/site-links.mjs'

const require = createRequire(import.meta.url)
const { chromium } = require('playwright')

const ROOT = resolve(fileURLToPath(new URL('../..', import.meta.url)))
const SITE = join(ROOT, 'docs', 'site')
const OUT = join(SITE, 'images')

export const KINDS = [
  'board',
  'outline',
  'code',
  'whiteboard',
  'slides',
  'poll',
  'form',
  'map',
  'sheet',
]
const SCHEMES = ['light', 'dark']

/** The size of a picture of a kind, in CSS pixels: 16 by 10, as the card shows it. */
const SHOT = { width: 560, height: 350 }

/** The CSS that hides the contents of the guide during a capture. */
const WIDE_PANES = `
  .guide-layout { grid-template-columns: minmax(0, 1fr); max-width: 1200px }
  .guide-sidebar { display: none }
  .guide-prose { max-width: none }
  [role='group'][aria-label^='Pane of'] { min-height: 384px }
  .demo-pane-board { height: 330px }
  .cm-editor { min-height: 220px }
  .demo-room-panes:has(.inlay-sheet-pane) { grid-template-columns: repeat(2, minmax(0, 1fr)) }
`

/** The size of the frame of the live demo on a wide screen (site.css). */
const HERO = { width: 736, height: 336 }

/**
 * Ben edits his pane before the capture, so the pane of Ana shows a change that came from Ben.
 * An edit that fails leaves the sample as it is.
 */
const EDITS = {
  async outline(ben) {
    await ben.getByText('Write the PRD').click()
  },
  async code(ben) {
    const line = ben.locator('.cm-line').nth(1)
    await line.click()
    await ben.page().keyboard.press('End')
    const keyboard = ben.page().keyboard
    await keyboard.type(' // Ben types here')
    await typeMore(keyboard)
  },
  async poll(ben, ana) {
    await ben.getByRole('radio', { name: /Thursday/ }).check()
    await ana.getByRole('radio', { name: /Thursday/ }).check()
  },
  async form(ben) {
    await ben.getByRole('textbox', { name: 'Place' }).fill('The noodle bar on Main Street')
  },
  async map(ben) {
    const canvas = ben.locator('.demo-pane-canvas')
    await canvas.scrollIntoViewIfNeeded()
    // The map takes its draw tools after it loads its style.
    await ben.page().waitForTimeout(2000)
    const box = await canvas.boundingBox()
    const at = (x, y) => [box.x + box.width * x, box.y + box.height * y]
    const mouse = ben.page().mouse
    /** Draws a shape: a click at each point. */
    const draw = async (mode, points) => {
      await ben.getByRole('button', { name: mode }).click()
      for (const [x, y] of points) {
        await mouse.click(...at(x, y))
        await ben.page().waitForTimeout(200)
      }
    }
    // The first click on the canvas gives it the focus, and draws nothing.
    await mouse.click(...at(0.95, 0.95))
    // A polygon closes with a click on its first point.
    await draw('polygon', [
      [0.2, 0.12],
      [0.62, 0.08],
      [0.74, 0.42],
      [0.28, 0.48],
      [0.2, 0.12],
    ])
  },
  async slides(ben) {
    await ben.getByRole('button', { name: 'Plan' }).click()
  },
}

/** Ben adds two lines after the function. */
async function typeMore(keyboard) {
  await keyboard.press('ArrowDown')
  await keyboard.press('End')
  await keyboard.press('Enter')
  await keyboard.press('Enter')
  await keyboard.type('const total = add(2, 3)')
  await keyboard.press('Enter')
  await keyboard.type('console.log(total)')
}

/** Gives the page the scheme: the guide reads `.light`, and Joinery reads `.dark`. */
async function setScheme(page, scheme) {
  await page.evaluate(dark => {
    document.documentElement.classList.toggle('dark', dark)
    document.documentElement.classList.toggle('light', !dark)
  }, scheme === 'dark')
}

async function captureKind(browser, base, kind, scheme) {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 1000 },
    deviceScaleFactor: 2,
    colorScheme: scheme,
  })
  const page = await context.newPage()
  // No contents column: the panes get the width of the page, so a picture shows more.
  await page.addInitScript(css => {
    document.addEventListener('DOMContentLoaded', () => {
      const style = document.createElement('style')
      style.textContent = css
      document.head.append(style)
    })
  }, WIDE_PANES)
  await page.goto(`${base}guide/demos/${kind}.md`)
  const pane = page.locator('[role="group"][aria-label="Pane of Ana"]')
  const ben = page.locator('[role="group"][aria-label="Pane of Ben"]')
  await pane.waitFor({ state: 'visible', timeout: 30000 })
  await setScheme(page, scheme)
  await page.waitForTimeout(1000)
  try {
    await EDITS[kind]?.(ben, pane)
  } catch (error) {
    console.warn(`${kind}: the edit of Ben failed: ${error.message.split('\n')[0]}`)
  }
  // The board, the sheet and the map draw after they measure their size.
  await page.waitForTimeout(2500)
  await pane.scrollIntoViewIfNeeded()
  // The picture starts below the name of the pane: the card has its own title.
  const pane_ = await pane.boundingBox()
  const name = await pane.locator('.demo-pane-name').boundingBox()
  const top = name ? name.y + name.height + 4 : pane_.y
  // Inside the padding of the pane, so the picture has no border of its own. The window of an
  // app of the office suite fills its pane, so the picture starts at the edge of the window.
  const inset = (await pane.locator('.demo-window').count()) > 0 ? 0 : 10
  const height = Math.min(pane_.y + pane_.height - top - inset, SHOT.height)
  // 16 by 10: a short pane gives a narrow picture, so each card is full.
  const box = {
    x: pane_.x + inset,
    y: top,
    width: Math.min(pane_.width - 2 * inset, SHOT.width, Math.round(height * 1.6)),
    height,
  }
  const file = join(OUT, 'kinds', `${kind}-${scheme}.png`)
  await page.screenshot({
    path: file,
    clip: box,
  })
  await context.close()
  return file
}

/** The apps of the office suite, each with the demo page that shows it. */
export const OFFICE = {
  docs: 'docs',
  sheets: 'sheet',
  slides: 'slides',
  board: 'board',
  whiteboard: 'whiteboard',
}

/** The size of the page for a picture of the office suite, in CSS pixels. */
const OFFICE_VIEW = { width: 1280, height: 680 }

/**
 * The whiteboard is taller than its window on a page of 680 pixels, so its tool bar is below the
 * window. A taller page shows the tool bar.
 */
const OFFICE_VIEWS = { whiteboard: { width: 1280, height: 760 } }

/**
 * Before the capture, Ben edits the document and then Ana starts to edit it. The window of Ana
 * shows the change of Ben, and the window of Ben shows Ana at work. An edit that fails leaves the
 * sample as it is.
 */
const OFFICE_EDITS = {
  async docs(page) {
    const keyboard = page.keyboard
    await page.getByRole('textbox', { name: 'Document of Ben' }).getByText('Measure').click()
    await keyboard.press('End')
    await keyboard.type(' of each update')
    await page.getByRole('textbox', { name: 'Document of Ana' }).getByText('Notes').click()
    await keyboard.press('End')
    await keyboard.press('Enter')
    await keyboard.type('Ana and Ben review the plan on Friday')
  },
  async sheets(page) {
    // Ben selects a cell: the sheet of Ana shows it, with his name.
    const ben = page.getByRole('group', { name: 'Pane of Ben' })
    const name = await ben.getByText('Laptops', { exact: true }).boundingBox()
    // The count of the laptops: two columns to the right of the name (a column is 100px wide).
    await page.mouse.click(name.x + 230, name.y + name.height / 2)
  },
  async slides(page) {
    const keyboard = page.keyboard
    await page.getByRole('textbox', { name: 'Slide of Ana' }).getByText('Two people').click()
    await keyboard.press('End')
    await keyboard.type(' Ana types here.')
  },
  async board(page) {
    await page.getByRole('option', { name: 'Build the relay' }).first().click()
  },
  async whiteboard(page) {
    // Ana moves her pointer on her whiteboard: the window of Ben shows the cursor of Ana.
    // The pointer goes into the whiteboard first, then moves on it.
    const board = page.getByRole('group', { name: 'Pane of Ana' }).locator('.wbd')
    const box = await board.first().boundingBox()
    await page.mouse.move(box.x + 60, box.y + 60)
    await page.mouse.move(box.x + box.width * 0.55, box.y + box.height * 0.45, { steps: 8 })
    await page.waitForTimeout(800)
  },
}

async function captureOffice(browser, base, app, scheme) {
  const context = await browser.newContext({
    viewport: OFFICE_VIEWS[app] ?? OFFICE_VIEW,
    deviceScaleFactor: 2,
    colorScheme: scheme,
  })
  const page = await context.newPage()
  await page.goto(`${base}guide/demos/${OFFICE[app]}.md`)
  const panes = page.locator('[data-test-demo-panes]')
  await panes.waitFor({ state: 'visible', timeout: 30000 })
  await setScheme(page, scheme)
  await page.getByRole('button', { name: 'Full screen' }).click()
  // The sheet starts IronCalc in a worker, and the editors start after a microtask.
  await page.waitForTimeout(3000)
  try {
    await OFFICE_EDITS[app]?.(page)
  } catch (error) {
    console.warn(`${app}: the edit failed: ${error.message.split('\n')[0]}`)
  }
  // The pointer leaves the windows, except on the whiteboard: there it shows the cursor of Ana.
  if (app !== 'whiteboard') await page.mouse.move(0, 0)
  await page.waitForTimeout(1500)
  const file = join(OUT, 'office', `${app}-${scheme}.png`)
  // A margin round the panes, so the clip does not cut the first letter of the name of a pane.
  const box = await panes.boundingBox()
  const margin = 8
  await page.screenshot({
    path: file,
    clip: {
      x: Math.max(0, box.x - margin),
      y: Math.max(0, box.y - margin),
      width: box.width + 2 * margin,
      height: box.height + 2 * margin,
    },
  })
  await context.close()
  return file
}

async function captureHero(browser, base, scheme) {
  const context = await browser.newContext({
    viewport: HERO,
    deviceScaleFactor: 2,
    colorScheme: scheme,
  })
  const page = await context.newPage()
  await page.goto(`${base}guide/#hero`)
  await page.locator('[data-test-demo-panes]').waitFor({ state: 'visible', timeout: 30000 })
  await setScheme(page, scheme)
  await page.waitForTimeout(2000)
  const file = join(OUT, `hero-poster-${scheme}.png`)
  await page.screenshot({ path: file })
  await context.close()
  return file
}

async function main() {
  const only = process.argv.slice(2)
  const kinds = only.length > 0 ? KINDS.filter(kind => only.includes(kind)) : KINDS
  const office = only.length === 0 || only.includes('office') ? Object.keys(OFFICE) : []
  mkdirSync(join(OUT, 'kinds'), { recursive: true })
  mkdirSync(join(OUT, 'office'), { recursive: true })
  const { server, url } = await serve(SITE)
  const base = `${url}inlay/`
  const browser = await chromium.launch()
  try {
    for (const scheme of SCHEMES) {
      if (only.length === 0) console.log(await captureHero(browser, base, scheme))
      for (const kind of kinds) console.log(await captureKind(browser, base, kind, scheme))
      for (const app of office) console.log(await captureOffice(browser, base, app, scheme))
    }
  } finally {
    await browser.close()
    server.close()
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main()
