// Takes the pictures of the design of the board and of the built boards, and compares them.
//
//   node docs/design/board/compare.mjs [stories] [guide]
//
// `stories` is the address of the stories page, for example http://localhost:4310/jig/ (the
// default) or a file address of `test-app/dist-jig/index.html`. `guide` is the address of the
// guide, for example http://localhost:5199 (the default). With `-` in place of an address, the
// script does not take the pictures of that site.
//
// The design file (`Main.dc.html`) is from a design canvas, and it does not run in this repo. The
// script reads its style sheet, its markup and its script, and writes the markup with the sample
// of the script as plain HTML. So the picture of the design is from the design file itself.
//
// The pictures go next to this script. `*.design.png` is the design, `*.built.png` is the build
// and `*.diff.png` shows the pixels that are different. The script prints the count of different
// pixels for each pair. Playwright and Chromium come with the machine; this script is not part
// of the gate.
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

// Playwright is outside the workspace (it is not a dependency), so `require` finds it.
const { chromium } = createRequire(import.meta.url)('playwright')

const here = dirname(fileURLToPath(import.meta.url))
const stories = process.argv[2] ?? 'http://localhost:4310/jig/'
const guide = process.argv[3] ?? 'http://localhost:5199'

const STORY = 'Inlay/Board/Two boards'
const story = `${stories}?jig-canvas&story=${encodeURIComponent(STORY)}`

/** The sizes of the pictures: the artboard of the design, and a phone. */
const SIZES = {
  desktop: { width: 1280, height: 800 },
  phone: { width: 390, height: 800 },
}
/** The space around the lanes in the design: the padding of the artboard. */
const PAGE_PADDING = 32

// The design file ---------------------------------------------------------------------------

const source = readFileSync(join(here, 'Main.dc.html'), 'utf8')
const between = (text, start, end) => {
  const from = text.indexOf(start) + start.length
  return text.slice(from, text.indexOf(end, from))
}
const designStyle = between(source, '<style>', '</style>')
const designMarkup = between(source, '</helmet>', '</x-dc>')
const designScript = between(source, 'data-dc-script', '</script>').replace(/^[^>]*>/u, '')

/**
 * The font of the design page: the files of `@fontsource-variable/inter`, the files that the
 * board loads, with the family name `Inter` of the design. The design loads Inter from a font
 * service, and the picture does not use the network. So the two sides show the same font, also
 * on a machine with a different Inter or with no Inter.
 */
const fontCss = createRequire(join(here, '../../../packages/ember/package.json')).resolve(
  '@fontsource-variable/inter/wght.css',
)
const designFont = readFileSync(fontCss, 'utf8')
  .replaceAll("font-family: 'Inter Variable'", "font-family: 'Inter'")
  .replace(/url\(\.\/files\/([^)]+)\)/gu, (_, file) => {
    const data = readFileSync(join(dirname(fontCss), 'files', file)).toString('base64')
    return `url(data:font/woff2;base64,${data})`
  })

/** The values that the script of the design gives to its markup, for a state. */
function designValues({ dark, drag }) {
  class DCLogic {
    constructor(props) {
      this.props = props
    }
    setState(state) {
      Object.assign(this.state, state)
    }
  }
  const Component = new Function('DCLogic', `${designScript}; return Component`)(DCLogic)
  const logic = new Component({ dark, tilt: 6 })
  if (drag) logic.state.drag = drag
  // The values have functions (the event handlers). JSON drops them.
  return JSON.parse(JSON.stringify(logic.renderVals()))
}

/** Runs in the page: writes the markup of the design with its values, as plain HTML. */
function expandDesign({ markup, values }) {
  const read = (path, scope) =>
    path
      .trim()
      .split('.')
      .reduce(
        (value, key) => (value === undefined || value === null ? undefined : value[key]),
        scope,
      )
  const fill = (text, scope) =>
    text.replace(/\{\{([^}]+)\}\}/gu, (_, path) => {
      const value = read(path, scope)
      return value === undefined || value === null ? '' : String(value)
    })
  const expand = (node, scope) => {
    if (node.nodeType === Node.TEXT_NODE) return [document.createTextNode(fill(node.data, scope))]
    if (node.nodeType !== Node.ELEMENT_NODE) return []
    const children = inner => [...node.childNodes].flatMap(child => expand(child, inner))
    const tag = node.tagName.toLowerCase()
    if (tag === 'sc-for') {
      const list = read(node.getAttribute('list').replace(/[{}]/gu, ''), scope) ?? []
      const name = node.getAttribute('as')
      return list.flatMap(item => children({ ...scope, [name]: item }))
    }
    if (tag === 'sc-if') {
      return read(node.getAttribute('value').replace(/[{}]/gu, ''), scope) ? children(scope) : []
    }
    const copy = document.createElementNS(node.namespaceURI, node.tagName.toLowerCase())
    for (const { name, value } of node.attributes) {
      // The event handlers of the design are not in the picture.
      if (/^on[A-Z]/u.test(name) || name.startsWith('onpointer') || name.startsWith('onkey'))
        continue
      copy.setAttribute(name, fill(value, scope))
    }
    copy.append(...children(scope))
    return [copy]
  }
  const template = document.createElement('template')
  template.innerHTML = markup
  document.body.replaceChildren(...[...template.content.childNodes].flatMap(n => expand(n, values)))
}

/** Opens a page with the design in a state. */
async function openDesign(browser, viewport, state) {
  const page = await browser.newPage({ viewport, deviceScaleFactor: 1 })
  await page.setContent(
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><style>${designFont}${designStyle}</style></head><body></body></html>`,
  )
  await page.evaluate(expandDesign, { markup: designMarkup, values: designValues(state) })
  await page.evaluate(() => document.fonts.ready)
  return page
}

/**
 * The state of the design with a drag in progress: the card `id` is over the place `idx` of
 * the lane `lane`. The script of the design needs the box of the card, so the page of the rest
 * state gives it.
 */
async function designDrag(page, id, lane, idx) {
  const box = await page.evaluate(card => {
    const root = document.querySelector('[data-kb]').getBoundingClientRect()
    const r = document.querySelector(`[data-card="${card}"]`).getBoundingClientRect()
    return { x0: r.left - root.left, y0: r.top - root.top, w: r.width, h: r.height }
  }, id)
  const to = await page.evaluate(
    ([name, index]) => {
      const root = document.querySelector('[data-kb]').getBoundingClientRect()
      const list = document.querySelector(`[data-list="${name}"]`)
      const cards = [...list.querySelectorAll('[data-card]')]
      const r = (cards[index] ?? list).getBoundingClientRect()
      return { x: r.left - root.left, y: r.top - root.top }
    },
    [lane, idx],
  )
  // The card is 26px to the right of the slot and 18px above it, with the rest angle.
  return {
    id,
    lane,
    idx,
    s: 1,
    ...box,
    dx: to.x + 26 - box.x0,
    dy: to.y - 18 - box.y0,
    tilt: 1.8,
    dropping: false,
  }
}

// The build ---------------------------------------------------------------------------------

/** Sets the scheme of a page of the build: the `dark` class of Joinery. */
const setScheme = (page, dark) =>
  page.evaluate(on => {
    document.documentElement.classList.toggle('dark', on)
    document.documentElement.style.colorScheme = on ? 'dark' : 'light'
  }, dark)

const BOARD = '[data-test-board-story="Board of Ana"]'

/** Opens the story, with the first board at the place and the size of the lanes of the design. */
async function openStory(browser, viewport, dark) {
  const page = await browser.newPage({ viewport, deviceScaleFactor: 1 })
  page.on('pageerror', error => console.error(`story: ${error.message}`))
  await page.goto(story)
  await page.waitForSelector(`${BOARD} [data-test-inlay-board-card]`)
  await setScheme(page, dark)
  // The canvas of Jig and the surface of the story have a margin, a padding and a title. The
  // page background is not a part of the board, so the script gives it the value of the design.
  await page.evaluate(
    ([selector, padding, background]) => {
      const board = document.querySelector(selector)
      document.body.style.margin = '0'
      document.body.style.background = background
      const surface = board.parentElement
      surface.style.cssText = `display: block; padding: 0 ${padding}px; background: ${background}`
      for (const child of surface.children) if (child !== board) child.style.display = 'none'
      for (let up = surface.parentElement; up && up !== document.body; up = up.parentElement) {
        up.style.padding = '0'
        up.style.margin = '0'
      }
    },
    [BOARD, PAGE_PADDING, dark ? '#0c0c0e' : '#fafafa'],
  )
  await page.waitForTimeout(400)
  return page
}

// The compare -------------------------------------------------------------------------------

/**
 * Compares two pictures in a page: the count of pixels with a difference of more than
 * `threshold` in a channel, and a picture of them.
 */
async function diff(browser, designPng, builtPng, file) {
  const page = await browser.newPage()
  const result = await page.evaluate(
    async ([a, b, threshold]) => {
      const load = async base64 => {
        const image = new Image()
        image.src = `data:image/png;base64,${base64}`
        await image.decode()
        return image
      }
      const [one, two] = [await load(a), await load(b)]
      const width = Math.max(one.width, two.width)
      const height = Math.max(one.height, two.height)
      const pixels = image => {
        const canvas = new OffscreenCanvas(width, height)
        const context = canvas.getContext('2d')
        context.drawImage(image, 0, 0)
        return context.getImageData(0, 0, width, height)
      }
      const [left, right] = [pixels(one), pixels(two)]
      const out = new ImageData(width, height)
      let count = 0
      let most = 0
      for (let i = 0; i < left.data.length; i += 4) {
        const delta = Math.max(
          Math.abs(left.data[i] - right.data[i]),
          Math.abs(left.data[i + 1] - right.data[i + 1]),
          Math.abs(left.data[i + 2] - right.data[i + 2]),
        )
        most = Math.max(most, delta)
        const off = delta > threshold
        if (off) count++
        out.data.set(
          off ? [220, 38, 38, 255] : [left.data[i], left.data[i + 1], left.data[i + 2], 60],
          i,
        )
      }
      const canvas = document.createElement('canvas')
      canvas.width = width
      canvas.height = height
      canvas.getContext('2d').putImageData(out, 0, 0)
      return {
        count,
        most,
        total: width * height,
        sizes: [`${one.width}x${one.height}`, `${two.width}x${two.height}`],
        png: canvas.toDataURL('image/png').split(',')[1],
      }
    },
    [designPng.toString('base64'), builtPng.toString('base64'), 8],
  )
  await page.close()
  const { writeFileSync } = await import('node:fs')
  writeFileSync(join(here, file), Buffer.from(result.png, 'base64'))
  return result
}

const browser = await chromium.launch()
try {
  if (stories !== '-') {
    for (const [size, viewport] of Object.entries(SIZES)) {
      for (const dark of [false, true]) {
        const name = `${size}-${dark ? 'dark' : 'light'}`
        const design = await openDesign(browser, viewport, { dark })
        const built = await openStory(browser, viewport, dark)
        // The lanes of the design, and the board of the build: the same box.
        const lanes = design.locator('[data-kb] > div').nth(1)
        const designPng = await lanes.screenshot({ path: join(here, `${name}.design.png`) })
        const builtPng = await built
          .locator(BOARD)
          .screenshot({ path: join(here, `${name}.built.png`) })
        const result = await diff(browser, designPng, builtPng, `${name}.diff.png`)
        const share = ((result.count / result.total) * 100).toFixed(2)
        console.log(
          `${name}: ${result.count} of ${result.total} pixels are different (${share}%), ` +
            `the largest difference of a channel is ${result.most}, sizes ${result.sizes.join(' and ')}`,
        )

        // A drag in progress: the card c5 over the second place of the lane In review.
        if (size === 'desktop') {
          const drag = await designDrag(design, 'c5', 'review', 1)
          const moving = await openDesign(browser, viewport, { dark, drag })
          // The pickup animation of the design ends.
          await moving.waitForTimeout(400)
          await moving
            .locator('[data-kb]')
            .screenshot({ path: join(here, `${name}-drag.design.png`) })
          await moving.close()
          const card = built.locator(`${BOARD} [data-test-inlay-board-card]`, {
            hasText: 'Pickup and put-down motion for cards',
          })
          const target = built.locator(`${BOARD} [data-test-inlay-board-card]`, {
            hasText: 'Harness test for a move between lanes',
          })
          const from = await card.boundingBox()
          const to = await target.boundingBox()
          await built.mouse.move(from.x + from.width / 2, from.y + from.height / 2)
          await built.mouse.down()
          await built.mouse.move(from.x + from.width / 2 + 8, from.y + from.height / 2 + 8, {
            steps: 3,
          })
          await built.mouse.move(to.x + to.width / 2 + 26, to.y + from.height / 2 - 18, {
            steps: 12,
          })
          await built.waitForTimeout(700)
          await built.screenshot({ path: join(here, `${name}-drag.built.png`) })
          await built.mouse.up()
        }
        await design.close()
        await built.close()
      }
    }
  }

  // The other boards of the guide, in the two schemes and at the width of a phone.
  if (guide !== '-') {
    const present = async page => {
      // Ben presents the plan: the board shows on the stage of each person.
      const ben = page.getByRole('group', { name: 'Pane of Ben' })
      await ben.getByRole('tab', { name: 'Documents' }).click()
      await ben.getByRole('button', { name: 'Present The plan' }).click()
    }
    const pages = [
      { file: 'app', path: '/demos/board', target: '[data-test-demo-panes]' },
      { file: 'hero', path: '/#hero', target: '.hero-demo' },
      {
        file: 'meeting',
        path: '/demos/meeting',
        target: '.demo-meeting-presented',
        before: present,
      },
    ]
    for (const { file, path, target, before } of pages) {
      for (const [size, viewport] of Object.entries(SIZES)) {
        for (const dark of [false, true]) {
          const page = await browser.newPage({
            viewport,
            deviceScaleFactor: 1,
            colorScheme: dark ? 'dark' : 'light',
          })
          page.on('pageerror', error => console.error(`${path}: ${error.message}`))
          try {
            await page.goto(`${guide}${path}`)
            await page.waitForSelector('[data-test-demo-panes]', { timeout: 60_000 })
            await before?.(page)
            const card = `${target} [data-test-inlay-board-card]`
            await page.waitForSelector(card, { timeout: 60_000 })
            await page.waitForTimeout(600)
            const element = page.locator(target).first()
            await element.scrollIntoViewIfNeeded()
            const name = `${file}-${size}-${dark ? 'dark' : 'light'}.built.png`
            await element.screenshot({ path: join(here, name) })
            console.log(`${name}: ${path}`)
          } catch (error) {
            process.exitCode = 1
            console.error(`${path}: ${error instanceof Error ? error.message : String(error)}`)
          } finally {
            await page.close()
          }
        }
      }
    }
  }
} finally {
  await browser.close()
}
