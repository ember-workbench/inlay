// Compares the poll with its design: a picture of each state of the design (`*.dc.html`), a
// picture of the same state of the story, and the pixels that are different.
//
//   pnpm stories:build
//   node docs/design/poll/compare.mjs [stories]
//
// `stories` is the address of the stories page. The default is the build in `test-app/dist-jig`,
// which the script serves. Playwright comes with the machine or from the store of pnpm
// (`NODE_PATH`); this script is not part of the gate.
//
// The script runs each design file as plain HTML, as `docs/design/board/compare.mjs` does. The
// design has the dark scheme only. The story gets the page colours of the design, so a red pixel
// is a size, a place, a text or a colour of the poll itself.
import { readFileSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { createRequire } from 'node:module'
import { dirname, extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'

const { chromium } = createRequire(import.meta.url)('playwright')

const here = dirname(fileURLToPath(import.meta.url))
const root = join(here, '../../..')

/** Each state: its design file, the state of its script, the part of it, the story, the width. */
const STATES = {
  voted: ['Main', { mine: 'tue' }, 'main > section', 'Voted', 640],
  closed: ['Main', { mine: 'tue', closed: true }, 'main > section', 'Closed', 640],
  empty: ['ACreate', { step: 'empty' }, 'main > div', 'Empty', 640],
  writing: ['ACreate', { step: 'edit' }, 'main > div', 'Writing', 640],
  asking: ['ACreate', { step: 'confirm' }, 'main > div', 'Edit with votes', 640],
  'call-voted': ['AMeet', {}, 'main section', 'In a call', 620],
  'call-writing': ['AMeetCreate', {}, 'main form', 'Writing in a call', 570],
}
/** The page colours of the design, as the tokens of Joinery. */
const COLOURS =
  '--background: #0b1215; --card: #111a1f; --border: #22313a; --muted-foreground: #93a4ad; ' +
  '--foreground: #e7eef1;'

const between = (text, start, end) => {
  const from = text.indexOf(start) + start.length
  return text.slice(from, text.indexOf(end, from))
}

// The font of the two sides: the files that the poll loads, not a font service.
const fontCss = createRequire(join(root, 'packages/ember/package.json')).resolve(
  '@fontsource-variable/inter/wght.css',
)
const font = readFileSync(fontCss, 'utf8')
  .replaceAll("font-family: 'Inter Variable'", "font-family: 'Inter'")
  .replace(/url\(\.\/files\/([^)]+)\)/gu, (_, file) => {
    const data = readFileSync(join(dirname(fontCss), 'files', file)).toString('base64')
    return `url(data:font/woff2;base64,${data})`
  })

/** The values that the script of a design file gives to its markup, for a state. */
function valuesOf(source, state) {
  const script = between(source, 'data-dc-script', '</script>').replace(/^[^>]*>/u, '')
  class DCLogic {
    setState() {}
  }
  const Component = new Function('DCLogic', `${script}; return Component`)(DCLogic)
  const logic = new Component()
  logic.state = state
  return JSON.parse(JSON.stringify(logic.renderVals()))
}

/** Runs in the page: writes the markup of the design with its values, as plain HTML. */
function expandDesign({ markup, values }) {
  const read = (path, scope) =>
    path
      .replace(/[{}]/gu, '')
      .trim()
      .split('.')
      .reduce((value, key) => value?.[key], scope)
  const fill = (text, scope) =>
    text.replace(/\{\{([^}]+)\}\}/gu, (_, path) => String(read(path, scope) ?? ''))
  const expand = (node, scope) => {
    if (node.nodeType === Node.TEXT_NODE) return [document.createTextNode(fill(node.data, scope))]
    if (node.nodeType !== Node.ELEMENT_NODE) return []
    const children = inner => [...node.childNodes].flatMap(child => expand(child, inner))
    const tag = node.tagName.toLowerCase()
    if (tag === 'sc-for') {
      const list = read(node.getAttribute('list'), scope) ?? []
      return list.flatMap(item => children({ ...scope, [node.getAttribute('as')]: item }))
    }
    if (tag === 'sc-if') return read(node.getAttribute('value'), scope) ? children(scope) : []
    const copy = document.createElementNS(node.namespaceURI, tag)
    for (const { name, value } of node.attributes)
      if (!/^on/iu.test(name)) copy.setAttribute(name, fill(value, scope))
    copy.append(...children(scope))
    return [copy]
  }
  const template = document.createElement('template')
  template.innerHTML = markup
  document.body.replaceChildren(...[...template.content.childNodes].flatMap(n => expand(n, values)))
}

async function shootDesign(browser, [file, state, part]) {
  const source = readFileSync(join(here, `${file}.dc.html`), 'utf8')
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  const style = between(source, '<style>', '</style>')
  await page.setContent(
    `<!doctype html><html lang="en"><head><style>${font}${style}</style></head><body></body></html>`,
  )
  const markup = between(source, '</helmet>', '</x-dc>')
  await page.evaluate(expandDesign, { markup, values: valuesOf(source, state) })
  // The open menu of the design is over the form. It is a part of the page, not of the poll.
  await page.addStyleTag({ content: '[aria-label="New document"] { display: none !important }' })
  await page.evaluate(() => document.fonts.ready)
  // The part alone at a whole pixel, with the height of its content.
  await page
    .locator(part)
    .first()
    .evaluate(element => {
      element.style.position = 'fixed'
      element.style.inset = '0 auto auto 0'
      element.style.background = '#0b1215'
    })
  const png = await page.locator(part).first().screenshot()
  await page.close()
  return png
}

async function shootStory(browser, stories, [, , , name, width]) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  page.on('pageerror', error => console.error(`story ${name}: ${error.message}`))
  await page.goto(`${stories}?jig-canvas&story=${encodeURIComponent(`Inlay/Poll/${name}`)}`)
  const poll = page.locator('[data-test-inlay-poll]')
  await poll.waitFor()
  await page.evaluate(
    ([colours, size]) => {
      document.documentElement.classList.add('dark')
      document.documentElement.style.cssText += `color-scheme: dark; ${colours}`
      const element = document.querySelector('[data-test-inlay-poll]')
      // The poll alone at a whole pixel, on the page colour of the design.
      document.body.style.cssText = 'margin: 0; background: #0b1215'
      element.style.cssText = `position: fixed; inset: 0 auto auto 0; width: ${size}px; margin: 0; background: #0b1215`
    },
    [COLOURS, width],
  )
  await page.evaluate(() => document.fonts.ready)
  await page.waitForTimeout(400)
  const png = await poll.screenshot()
  await page.close()
  return png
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
    const path = normalize(new URL(request.url, 'http://localhost').pathname).replace('/jig/', '/')
    try {
      const data = readFileSync(join(folder, path === '/' ? 'index.html' : path))
      const type = TYPES[extname(path === '/' ? '.html' : path)] ?? 'application/octet-stream'
      response.writeHead(200, { 'content-type': path === '/' ? 'text/html' : type }).end(data)
    } catch {
      response.writeHead(404).end()
    }
  })
  return new Promise(done => server.listen(0, '127.0.0.1', () => done(server)))
}

const server = process.argv[2] ? undefined : await serveStories()
const stories = process.argv[2] ?? `http://127.0.0.1:${server.address().port}/jig/`
const browser = await chromium.launch()
try {
  const lines = await Promise.all(
    Object.entries(STATES).map(async ([name, state]) => {
      const [design, built] = await Promise.all([
        shootDesign(browser, state),
        shootStory(browser, stories, state),
      ])
      const { count, total, sizes, png } = await diff(browser, design, built)
      writeFileSync(join(here, `${name}.design.png`), design)
      writeFileSync(join(here, `${name}.built.png`), built)
      writeFileSync(join(here, `${name}.diff.png`), Buffer.from(png, 'base64'))
      return `| ${name} | ${count} of ${total} | ${((count * 100) / total).toFixed(2)}% | ${sizes} |`
    }),
  )
  console.log(lines.join('\n'))
} finally {
  await browser.close()
  server?.close()
}
