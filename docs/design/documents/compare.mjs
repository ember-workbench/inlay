// Compares the documents with their design: a picture of each state of `Design.dc.html`, a picture
// of the same state of the build, and the pixels that are different.
//
//   node docs/design/documents/compare.mjs                 all the states
//   node docs/design/documents/compare.mjs outline code    the states whose names start so
//   node docs/design/documents/compare.mjs --check         the names and the sizes only, no files
//
// It writes `design/<state>.png` for each state. A state that has a line in `BUILT` (below) also
// gets `built/<state>.png` and `diff/<state>.png`, and the script prints the share of the
// different pixels. A state with no line is only a design: the run that builds it adds the line.
//
// The stories come from `test-app/dist-jig` (`pnpm stories:build`), which the script serves, or
// from `STORIES=<address>`. The Meet page is `MEET=<address>`, with a relay on this computer:
//
//   RELAY_PORT=5187 node docs-app/e2e/relay.ts
//   pnpm --filter docs-app start --port 4392
//   MEET='http://localhost:4392/meet?relay=ws://localhost:5187' node docs/design/documents/compare.mjs
//
// Playwright comes with the machine or from the store of pnpm (`NODE_PATH`), as for
// `docs/design/poll/compare.mjs`. This script is not part of the gate.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { createRequire } from 'node:module'
import { dirname, extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'

const { chromium } = createRequire(import.meta.url)('playwright')

const here = dirname(fileURLToPath(import.meta.url))
const root = join(here, '../../..')

/**
 * The build side of each state. The key is the `data-state` of the design. The value has one of:
 *
 * - `story`: the name of a Jig story, and `part`: the selector of the element to take.
 * - `meet`: a function that gets the pages of the three people (`ana`, `ben`, `chidi`) in one room,
 *   in the Workspace. It makes the state, and gives the locator to take from the page of a person.
 *   The desktop is 1280 by 800, so `.meet-doc` is 840 by 744, as in the design. For a state with
 *   `phone` in its name, the page of Ana is 390 by 844. Take `body` there.
 *
 * The script sets the scheme and the size from the design: a name with `dark` is dark.
 *
 *   'outline-empty': { story: 'Inlay/Outline/Empty', part: '[data-test-inlay-outline]' },
 *   'outline-edit': {
 *     meet: async ({ ana }) => {
 *       await ana.getByRole('button', { name: 'New outline', exact: true }).click()
 *       return ana.locator('.meet-doc')
 *     },
 *   },
 */
const BUILT = {}

const args = process.argv.slice(2)
const checkOnly = args.includes('--check')
const wanted = args.filter(arg => !arg.startsWith('--'))
const isWanted = name => wanted.length === 0 || wanted.some(start => name.startsWith(start))

const between = (text, start, end) => {
  const from = text.indexOf(start) + start.length
  return text.slice(from, text.indexOf(end, from))
}

// The font of the two sides: the files that the packages load, not a font service and not the fonts
// of the machine.
const fontCss = createRequire(join(root, 'packages/ember/package.json')).resolve(
  '@fontsource-variable/inter/wght.css',
)
const font = readFileSync(fontCss, 'utf8')
  .replaceAll("font-family: 'Inter Variable'", "font-family: 'Inter'")
  .replace(/url\(\.\/files\/([^)]+)\)/gu, (_, file) => {
    const data = readFileSync(join(dirname(fontCss), 'files', file)).toString('base64')
    return `url(data:font/woff2;base64,${data})`
  })

/**
 * The artboard as plain HTML. It has no values from its script, so its markup is complete, and it
 * needs no expander (`docs/design/poll/compare.mjs` has one).
 */
async function openDesign(browser) {
  const source = readFileSync(join(here, 'Design.dc.html'), 'utf8')
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  const style = between(source, '<style>', '</style>')
  const markup = between(source, '</helmet>', '</x-dc>')
  await page.setContent(
    `<!doctype html><html lang="en"><head><style>${font}${style}</style></head><body>${markup}</body></html>`,
  )
  await page.evaluate(() => document.fonts.ready)
  return page
}

/** The states of the artboard, in its order, and its size. An error for a name that is not unique. */
async function readStates(page) {
  const { states, size } = await page.evaluate(() => {
    const board = document.querySelector('.board').getBoundingClientRect()
    return {
      size: { width: board.width, height: board.height },
      // A part of a component can have its own `data-state`: the states have a class for the screen.
      states: [...document.querySelectorAll('[data-state]:is(.mp-desk, .mp-phone)')].map(
        element => ({
          name: element.dataset.state,
          width: element.clientWidth,
          height: element.clientHeight,
        }),
      ),
    }
  })
  const names = states.map(state => state.name)
  const twice = names.filter((name, index) => names.indexOf(name) !== index)
  if (twice.length) throw new Error(`Two states have the name ${twice.join(', ')}.`)
  const unknown = Object.keys(BUILT).filter(name => !names.includes(name))
  if (unknown.length) throw new Error(`The design has no state ${unknown.join(', ')}.`)
  if (size.width > 8000 || size.height > 8000)
    throw new Error(`The artboard is ${size.width} by ${size.height}. The limit is 8000 by 8000.`)
  return { states, size }
}

/** The state alone, at a whole pixel. The page keeps the other states for the next picture. */
async function shootDesign(page, { name }) {
  await page.evaluate(name => {
    document.querySelector('.board').style.display = 'none'
    document.querySelector('#shot')?.remove()
    const shot = document.createElement('div')
    shot.id = 'shot'
    shot.className = 'board-shot'
    shot.style.cssText = 'position: fixed; inset: 0 auto auto 0; border-radius: 0; outline: 0'
    shot.append(
      document.querySelector(`[data-state="${name}"]:is(.mp-desk, .mp-phone)`).cloneNode(true),
    )
    document.body.append(shot)
  }, name)
  return page.locator('#shot').screenshot({ animations: 'disabled' })
}

const schemeOf = name => (name.includes('dark') ? 'dark' : 'light')

async function shootStory(browser, stories, state, { story, part }) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  page.on('pageerror', error => console.error(`${state.name}: ${error.message}`))
  await page.goto(`${stories}?jig-canvas&story=${encodeURIComponent(story)}`)
  const element = page.locator(part).first()
  await element.waitFor()
  await page.evaluate(
    dark => document.documentElement.classList.toggle('dark', dark),
    schemeOf(state.name) === 'dark',
  )
  await element.evaluate((node, { width, height }) => {
    document.body.style.margin = '0'
    node.style.cssText += `; position: fixed; inset: 0 auto auto 0; width: ${width}px; height: ${height}px; margin: 0; overflow: hidden`
  }, state)
  await page.addStyleTag({ content: font })
  await page.evaluate(() => document.fonts.ready)
  await page.waitForTimeout(400)
  const png = await element.screenshot({ animations: 'disabled' })
  await page.close()
  return png
}

const NAMES = { ana: 'Ana Lima', ben: 'Ben Okafor', chidi: 'Chidi Mensah' }

/** A person in a browser of their own, with no camera and no microphone. */
async function person(browser, scheme, phone) {
  const context = await browser.newContext({
    viewport: phone ? { width: 390, height: 844 } : { width: 1280, height: 800 },
    hasTouch: phone,
    colorScheme: scheme,
  })
  await context.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = () =>
      Promise.reject(new DOMException('No device in this picture.', 'NotAllowedError'))
  })
  const page = await context.newPage()
  page.on('pageerror', error => console.error(`page error: ${error.message}`))
  return page
}

async function joinRoom(page, name) {
  await page.getByLabel('Your name').fill(name)
  await page.getByRole('button', { name: 'Join now' }).click()
  await page.locator('[data-test-inlay-meeting-call][data-state="connected"]').waitFor()
  await page.getByRole('tab', { name: 'Workspace', exact: true }).click()
}

/** One room for each state, so a state does not get the documents of a different state. */
async function shootMeet(browser, state, { meet }) {
  const address = process.env['MEET']
  if (!address) throw new Error(`${state.name} needs MEET=<address of the Meet page>.`)
  const scheme = schemeOf(state.name)
  const ana = await person(browser, scheme, state.name.includes('phone'))
  const people = { ana }
  try {
    await ana.goto(address, { timeout: 90_000 })
    await ana.getByRole('button', { name: 'Start a room' }).click()
    await ana.getByLabel('Meeting link').waitFor()
    await ana.waitForURL(/#room=/u)
    const link = ana.url()
    await joinRoom(ana, NAMES.ana)
    // The order of the joins gives the colours of the people, so they join one after the other.
    for (const name of ['ben', 'chidi']) {
      people[name] = await person(browser, scheme, false)
      await people[name].goto(link)
      await joinRoom(people[name], NAMES[name])
    }
    const element = await meet(people)
    const page = element.page()
    await page.addStyleTag({ content: font })
    await page.evaluate(() => document.fonts.ready)
    await page.waitForTimeout(500)
    const box = await element.boundingBox()
    return await page.screenshot({
      animations: 'disabled',
      clip: { x: box.x, y: box.y, width: state.width, height: state.height },
    })
  } finally {
    await Promise.all(Object.values(people).map(page => page.context().close()))
  }
}

/** The count of pixels with a channel that is more than 8 apart, and a picture of them. */
async function diff(browser, design, built) {
  const page = await browser.newPage()
  const result = await page.evaluate(
    async pngs => {
      const images = await Promise.all(
        pngs.map(async data => {
          const image = new Image()
          image.src = `data:image/png;base64,${data}`
          await image.decode()
          return image
        }),
      )
      const width = Math.max(...images.map(image => image.width))
      const height = Math.max(...images.map(image => image.height))
      const [a, b] = images.map(image => {
        const context = new OffscreenCanvas(width, height).getContext('2d')
        context.drawImage(image, 0, 0)
        return context.getImageData(0, 0, width, height).data
      })
      const canvas = document.createElement('canvas')
      Object.assign(canvas, { width, height })
      const out = new ImageData(width, height)
      let count = 0
      for (let i = 0; i < a.length; i += 4) {
        const off = [0, 1, 2].some(channel => Math.abs(a[i + channel] - b[i + channel]) > 8)
        if (off) count++
        out.data.set(off ? [220, 38, 38, 255] : [a[i], a[i + 1], a[i + 2], 60], i)
      }
      canvas.getContext('2d').putImageData(out, 0, 0)
      return {
        count,
        total: width * height,
        sizes: images.map(image => `${image.width}x${image.height}`).join(' and '),
        png: canvas.toDataURL('image/png').split(',')[1],
      }
    },
    [design, built].map(png => png.toString('base64')),
  )
  await page.close()
  return result
}

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' }
/** Serves the built stories at /jig/. */
function serveStories() {
  const folder = join(root, 'test-app/dist-jig')
  const server = createServer((request, response) => {
    const asked = normalize(new URL(request.url, 'http://localhost').pathname).replace('/jig/', '/')
    const path = asked === '/' ? '/index.html' : asked
    try {
      const data = readFileSync(join(folder, path))
      const type = TYPES[extname(path)] ?? 'application/octet-stream'
      response.writeHead(200, { 'content-type': type }).end(data)
    } catch {
      response.writeHead(404).end()
    }
  })
  return new Promise(done => server.listen(0, '127.0.0.1', () => done(server)))
}

const write = (folder, name, png) => {
  mkdirSync(join(here, folder), { recursive: true })
  writeFileSync(join(here, folder, `${name}.png`), png)
}

const browser = await chromium.launch({
  args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'],
})
let server
try {
  const design = await openDesign(browser)
  const { states, size } = await readStates(design)
  const chosen = states.filter(state => isWanted(state.name))
  console.log(`The artboard is ${size.width} by ${size.height}, with ${states.length} states.`)
  if (checkOnly)
    for (const { name, width, height } of chosen) console.log(`${name} ${width}x${height}`)
  else {
    const usesStories = chosen.some(state => BUILT[state.name]?.story)
    if (usesStories && !process.env['STORIES']) server = await serveStories()
    const stories = process.env['STORIES'] ?? `http://127.0.0.1:${server?.address().port}/jig/`
    for (const state of chosen) {
      const picture = await shootDesign(design, state)
      write('design', state.name, picture)
      const build = BUILT[state.name]
      if (!build) continue
      const built = build.story
        ? await shootStory(browser, stories, state, build)
        : await shootMeet(browser, state, build)
      const { count, total, sizes, png } = await diff(browser, picture, built)
      write('built', state.name, built)
      write('diff', state.name, Buffer.from(png, 'base64'))
      const share = ((count * 100) / total).toFixed(2)
      console.log(`| ${state.name} | ${count} of ${total} | ${share}% | ${sizes} |`)
    }
    const built = chosen.filter(state => BUILT[state.name]).length
    console.log(`${chosen.length} design pictures. ${built} of them have a picture of the build.`)
  }
} finally {
  await browser.close()
  server?.close()
}
