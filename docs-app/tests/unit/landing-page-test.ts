import { module, test } from 'qunit'

/**
 * The landing page (docs/site/index.html). `pnpm site:check` (scripts/site-links.mjs) checks that
 * each local link resolves. This test checks what the page must say and show.
 */
const PAGE = Object.values(
  import.meta.glob<string>('../../../docs/site/index.html', {
    query: '?raw',
    import: 'default',
    eager: true,
  }),
)[0]!

/** The screenshots of the kinds, by their path from docs/site. */
const SHOTS = new Set(
  Object.keys(import.meta.glob('../../../docs/site/images/kinds/*.png')).map(path =>
    path.replace('../../../docs/site/', ''),
  ),
)

const EXAMPLES = import.meta.glob<string>('../examples/*.{ts,gts}', {
  query: '?raw',
  import: 'default',
  eager: true,
})

/** The kinds, each with the library that draws it. */
const KINDS: [kind: string, library: string][] = [
  ['board', 'Lattice'],
  ['outline', 'Joinery'],
  ['code', 'CodeMirror'],
  ['whiteboard', 'Spline'],
  ['slides', 'Joinery'],
  ['poll', 'Joinery'],
  ['form', 'Formwright'],
  ['map', 'Meridian'],
  ['sheet', 'Lattice'],
]

/** The HTML of the element with `id`, to its end tag. */
function section(html: string, id: string): string {
  const start = html.indexOf(` id="${id}"`)
  if (start === -1) return ''
  const tag = /^<(\w+)/.exec(html.slice(html.lastIndexOf('<', start)))?.[1] ?? 'section'
  const end = html.indexOf(`</${tag}>`, start)
  return html.slice(start, end === -1 ? undefined : end)
}

/** The text of HTML: no tags, and the entities that code uses as characters. */
function text(html: string): string {
  return html
    .replace(/<[^>]*>/g, '')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&#x3C;/g, '<')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&')
}

/** The values of an attribute. */
function attributes(html: string, name: string): string[] {
  return [...html.matchAll(new RegExp(`\\s${name}="([^"]*)"`, 'g'))].map(match => match[1]!)
}

/** The code of the region `name` of an example test. */
function region(source: string, name: string): string | undefined {
  const match = new RegExp(`// #region ${name}\\n([\\s\\S]*?)\\n\\s*// #endregion`).exec(source)
  return match?.[1]
}

/** The code without its white space, as tests/unit/samples-test.ts compares it. */
function tokens(code: string): string {
  return code.replace(/\s+/g, '').replace(/,([)\]}])/g, '$1')
}

module('Unit | landing page', function () {
  test('the helpers find a section, its text and a region', function (assert) {
    const html = '<section id="a"><p>A &amp; &lt;b&gt;</p></section><article id="b">B</article>'
    assert.strictEqual(text(section(html, 'a')), ' id="a">A & <b>')
    assert.strictEqual(section(html, 'b'), ' id="b">B')
    assert.strictEqual(section(html, 'c'), '')
    assert.deepEqual(attributes('<a href="x"><a href="y">', 'href'), ['x', 'y'])
    assert.strictEqual(region('// #region r\nconst a = 1\n// #endregion', 'r'), 'const a = 1')
    assert.strictEqual(tokens('f(a,\n  b,\n)'), 'f(a,b)')
  })

  test('the bar has the gem, the sections, the guide, the stories, GitHub and the theme toggle', function (assert) {
    const nav = /<nav class="site-nav"[\s\S]*?<\/nav>/.exec(PAGE)?.[0] ?? ''
    const links = attributes(nav, 'href')
    for (const href of ['./', '#kinds', '#how-it-works', '#install', 'guide/', 'stories/'])
      assert.true(links.includes(href), `the bar links ${href}`)
    assert.true(links.includes('https://github.com/ember-workbench/inlay'), 'the bar links GitHub')
    assert.true(nav.includes('src="logo.svg"'), 'the bar has the gem')
    assert.true(nav.includes('data-site-scheme-toggle'), 'the bar has the theme toggle')
  })

  test('the hero has the eyebrow, the buttons, the install line and the live demo', function (assert) {
    const hero = /<header class="hero-band"[\s\S]*?<\/header>/.exec(PAGE)?.[0] ?? ''
    assert.true(/Co-edited documents for Ember/i.test(text(hero)), 'the eyebrow')
    for (const label of ['Read the guide', 'See the demos', 'GitHub'])
      assert.true(text(hero).includes(label), `the button ${label}`)
    assert.true(text(hero).includes('pnpm add @inlay-ts/core @inlay-ts/ember'), 'the install line')
    assert.true(text(hero).includes('npx @inlay-ts/cli add outline'), 'the copy line')
    assert.true(hero.includes('src="guide/#hero"'), 'the frame of the live demo')
    assert.true(text(hero).includes('This is not a video.'), 'the caption of the live demo')
  })

  test('each kind has a section with its library, a screenshot and a link to its demo', function (assert) {
    for (const [kind, library] of KINDS) {
      const html = section(PAGE, kind)
      assert.notStrictEqual(html, '', `a section for ${kind}`)
      assert.true(text(html).includes(library), `${kind}: ${library} draws it`)
      assert.true(
        attributes(html, 'href').includes(`guide/demos/${kind}.md`),
        `${kind}: a link to guide/demos/${kind}.md`,
      )
      for (const scheme of ['light', 'dark']) {
        const shot = `images/kinds/${kind}-${scheme}.png`
        assert.true(attributes(html, 'src').includes(shot), `${kind}: the image ${shot}`)
        assert.true(SHOTS.has(shot), `${kind}: docs/site/${shot} is there`)
      }
    }
  })

  test('"How it works" tells the records, the rank, the engines, the relay and presence', function (assert) {
    const how = text(section(PAGE, 'how-it-works'))
    for (const word of ['record', 'rank', 'Yjs', 'Loro', 'Automerge', 'relay', 'presence'])
      assert.true(how.toLowerCase().includes(word.toLowerCase()), `it tells: ${word}`)
  })

  test('"Meetings" says that the meetings are a preview, and what is not built', function (assert) {
    const html = section(PAGE, 'meetings')
    const words = text(html).replace(/\s+/g, ' ')
    for (const phrase of [
      'Meetings are a preview.',
      'on a branch of the repository, not on npm',
      'No app connects a real call to them yet.',
      'Inlay calls no third-party meeting service.',
      'Up to 4 people connect peer to peer.',
      'LiveKit server for larger meetings is planned, not built.',
      'Today only the client checks the role.',
      'livery',
    ])
      assert.true(words.includes(phrase), `it says: ${phrase}`)
    assert.false(/Google Meet/i.test(PAGE), 'no Google Meet (DEC-7)')
    for (const href of ['guide/kinds/meeting.md', 'guide/kinds/meeting-components.md'])
      assert.true(attributes(html, 'href').includes(href), `a link to ${href}`)
  })

  test('the install section has the install line and the code of a guide test', function (assert) {
    const install = section(PAGE, 'install')
    assert.true(text(install).includes('pnpm add @inlay-ts/core @inlay-ts/ember'))
    const code = [...install.matchAll(/<pre[^>]*data-sample="([^"]+)"[^>]*>([\s\S]*?)<\/pre>/g)]
    assert.true(code.length > 0, 'the section has a sample')
    for (const [, name, html] of code) {
      const [file, regionName] = name!.split('#')
      const source = EXAMPLES[`../examples/${file}`]
      assert.strictEqual(
        tokens(text(html!)),
        tokens(region(source ?? '', regionName!) ?? 'no such region'),
        `the sample is the region ${name}`,
      )
    }
  })

  test('the page shows how to copy the source in, with the CLI', function (assert) {
    const kinds = text(section(PAGE, 'kinds'))
    assert.true(kinds.includes('$ npx @inlay-ts/cli add outline'), 'the copy command')
    assert.true(
      kinds.includes('Created app/inlay/components/inlay/outline.gts'),
      'the output of the copy command',
    )
    assert.true(kinds.includes('OutlineHarness'), 'the harness tests the copy')
    const install = section(PAGE, 'install')
    assert.true(text(install).includes('Or copy the source in'), 'the copy part of the install')
    assert.true(text(install).includes('npx @inlay-ts/cli add outline --diff'), 'an update')
    assert.true(
      attributes(install, 'href').includes('guide/getting-started/copy.md'),
      'a link to the guide page',
    )
  })

  test('the copy is current, and each Workbench link goes to ember-workbench.dev', function (assert) {
    assert.false(PAGE.includes('No package is on npm'), 'no stale npm text')
    assert.false(PAGE.includes('in development'), 'no stale status')
    assert.false(PAGE.includes('—'), 'no em dash (BRAND.md)')
    const stale = attributes(PAGE, 'href').filter(href => /^https:\/\/joegaudet\.com\/./.test(href))
    assert.deepEqual(stale, [], 'no link to a site on joegaudet.com')
  })
})
