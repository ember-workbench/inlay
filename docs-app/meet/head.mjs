// Writes the head of the meet page into the built `index.html` of the guide, so a shared room link
// shows as a meeting (the title, the description and the Open Graph tags), not as the guide.
// Run: `node docs-app/meet/head.mjs <path of index.html>`. `node docs-app/meet/head.mjs` checks itself.
import { readFileSync, writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'

const TITLE = 'Join the meeting · Inlay Meet'
const DESCRIPTION =
  'You have a link to a meeting on Inlay Meet. Open it to check your camera and join. No account is necessary.'
const URL = 'https://meet.inlay.ember-workbench.dev/'

// shortcut: no og:image, because the site has only an SVG logo and most apps do not show an SVG.
// Add a 1200 x 630 PNG and its tag when the site has one.
const TAGS = [
  `<title>${TITLE}</title>`,
  `<meta name="description" content="${DESCRIPTION}" />`,
  `<meta property="og:type" content="website" />`,
  `<meta property="og:site_name" content="Inlay Meet" />`,
  `<meta property="og:title" content="${TITLE}" />`,
  `<meta property="og:description" content="${DESCRIPTION}" />`,
  `<meta property="og:url" content="${URL}" />`,
  `<meta name="twitter:card" content="summary" />`,
  // A room link is private to the people who have it.
  `<meta name="robots" content="noindex" />`,
  `<link rel="canonical" href="${URL}" />`,
].join('\n    ')

/** The page with the head of the meet page in the place of the title, description and canonical of the guide. */
export function meetHead(html) {
  const without = html
    .replace(/<meta\s+name="description"[^>]*>\s*/s, '')
    .replace(/<link\s+rel="canonical"[^>]*>\s*/s, '')
  const next = without.replace(/<title>[^<]*<\/title>/, TAGS)
  assert.notEqual(next, without, 'The page has no <title> to replace.')
  return next
}

const file = process.argv[2]
if (file) {
  writeFileSync(file, meetHead(readFileSync(file, 'utf8')))
} else {
  const out = meetHead(
    '<head><title>Inlay guide</title>\n<meta\n name="description"\n content="The guide" />\n<link rel="canonical" href="https://x/" /></head>',
  )
  assert.equal(out.match(/<title>/g).length, 1)
  assert.equal(out.match(/name="description"/g).length, 1)
  assert.equal(out.match(/rel="canonical"/g).length, 1)
  assert.ok(out.includes('og:title') && !out.includes('The guide') && !out.includes('https://x/'))
  console.log('head.mjs: ok')
}
