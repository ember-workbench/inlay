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

test('readPreview reads a large head with no end of a tag in a short time', () => {
  const url = new URL('https://a.dev/')
  const started = performance.now()
  for (const html of [
    '<meta '.repeat(80_000),
    '<title>'.repeat(70_000),
    '<title '.repeat(70_000),
    `<title>A</title><meta ${'a'.repeat(500_000)}>`,
    `<title>A</title><meta ${'a '.repeat(250_000)}>`,
    `<title>A</title><meta ${'a="'.repeat(160_000)}>`,
  ])
    readPreview(html, url)
  assert.ok(performance.now() - started < 1500)
})

const head = (html: string) => readPreview(html, new URL('https://a.dev/p'))

test('readPreview reads each form of an attribute and of a tag', () => {
  const site = (tag: string) => head(`<TITLE lang=en>T</TITLE ><${tag}>`)?.site
  assert.equal(site('META PROPERTY="OG:Site_Name" CONTENT="A"'), 'A')
  assert.equal(site("meta name='og:site_name' content='A \"B\"'"), 'A "B"')
  assert.equal(site('meta name=og:site_name content=A/'), 'A/')
  assert.equal(site('meta name = "og:site_name" content = "A"'), 'A')
  assert.equal(site('meta\ncontent="a > b" name="og:site_name"'), 'a.dev')
  assert.equal(site('meta name="og:site_name"'), 'a.dev')
  assert.equal(site('metadata name="og:site_name" content="A"'), 'a.dev')
  assert.equal(site('meta name="og:site_name" content=""'), 'a.dev')
  assert.equal(site('meta property="x" name="og:site_name" content="A"'), 'a.dev')
  assert.equal(
    head('<title>T</title><meta name="og:title" content="A"><meta name="og:title" content="B">')
      ?.title,
    'A',
  )
})

test('readPreview reads the title until its end tag, and only in the head', () => {
  assert.equal(head('<title>A</b> <i>B</title>')?.title, 'A</b> <i>B')
  assert.equal(head('<title>A')?.title, undefined)
  assert.equal(head('<title><title>A</title>')?.title, '<title>A')
  assert.equal(head('</head><title>A</title>'), null)
  assert.equal(head('<body><title>A</title>'), null)
  assert.equal(
    head('<title>A</title><body class="b"><meta name="og:title" content="B">')?.title,
    'A',
  )
})

test('readPreview reads the entities, and cuts long texts', () => {
  assert.equal(
    head('<title>&#65;&#x42;&#X43; &lt;&nbsp;&apos;&#0;&#x110000;&bogus;&AMP;</title>')?.title,
    "ABC < '&bogus;&",
  )
  const long = `<title>${'t'.repeat(300)}</title><meta name=description content="${'d'.repeat(400)}"><meta name="og:site_name" content="${'s'.repeat(100)}">`
  const { title, description, site } = head(long)!
  assert.deepEqual([title.length, description.length, site.length], [200, 300, 80])
})

test('readPreview gives no picture for an address that is not a URL', () => {
  assert.equal(head('<title>A</title><meta name="og:image" content="https://[">')?.image, null)
  assert.equal(head('<title>A</title><meta name="og:image" content="">')?.image, null)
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
