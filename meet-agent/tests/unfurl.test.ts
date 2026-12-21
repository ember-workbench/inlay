import assert from 'node:assert/strict'
import { test } from 'node:test'
import { publicFetcher, readPreview, unfurl } from '../src/unfurl.ts'
import type { PageFetcher } from '../src/unfurl.ts'

const PAGE = `<!doctype html><html><head>
<title>Jig &amp; stories</title>
<meta property="og:title" content="Jig">
<meta content="Stories for Ember components, with &quot;harness&quot; tests." property="og:description">
<meta property="og:image" content="/jig/social-card.png">
<meta property="og:site_name" content="Ember Workbench">
</head><body><meta property="og:title" content="Not this one"></body></html>`

const page =
  (html: string): PageFetcher =>
  () =>
    Promise.resolve(html)
const never = new AbortController().signal

test('readPreview reads the Open Graph tags, and makes the picture address absolute', () => {
  assert.deepEqual(readPreview(PAGE, new URL('https://ember-workbench.dev/jig/')), {
    url: 'https://ember-workbench.dev/jig/',
    title: 'Jig',
    description: 'Stories for Ember components, with "harness" tests.',
    image: 'https://ember-workbench.dev/jig/social-card.png',
    site: 'Ember Workbench',
  })
})

test('readPreview uses the title and the description of the page without Open Graph tags', () => {
  const html =
    '<title>\n  Plain page </title><meta name="description" content="A page."><meta property="og:image" content="http://a.dev/x.png">'
  assert.deepEqual(readPreview(html, new URL('https://a.dev/p')), {
    url: 'https://a.dev/p',
    title: 'Plain page',
    description: 'A page.',
    // A picture that is not https does not load on an https page.
    image: null,
    site: 'a.dev',
  })
})

test('readPreview gives null for a page with no title', () => {
  assert.equal(readPreview('<p>Hello</p>', new URL('https://a.dev/')), null)
})

test('unfurl refuses each address that is not a plain public web address', async () => {
  for (const address of [
    'ftp://a.dev/',
    'https://user:secret@a.dev/',
    'https://a.dev:8443/',
    'http://127.0.0.1/',
    'http://[::1]/',
    'http://169.254.169.254/latest/meta-data/',
    'http://localhost/',
    'not an address',
  ])
    await assert.rejects(unfurl(address, page(PAGE), never), /not a public web address/, address)
})

test('unfurl gives the preview of a public page', async () => {
  const preview = await unfurl('https://ember-workbench.dev/jig/', page(PAGE), never)
  assert.equal(preview?.title, 'Jig')
})

test('the fetcher connects to no name that has a private address', async () => {
  const fetcher = publicFetcher({ resolve: () => Promise.resolve(['10.0.0.5']) })
  await assert.rejects(
    fetcher(new URL('http://intranet.example/'), AbortSignal.timeout(5000)),
    /not a public site/,
  )
})
