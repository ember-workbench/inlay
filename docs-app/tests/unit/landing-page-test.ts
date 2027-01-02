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

const SCRIPT = Object.values(
  import.meta.glob<string>('../../../docs/site/site.js', {
    query: '?raw',
    import: 'default',
    eager: true,
  }),
)[0]!

const EXAMPLES = import.meta.glob<string>('../examples/*.{ts,gts}', {
  query: '?raw',
  import: 'default',
  eager: true,
})

/** The source of the parts of the meeting, with the names that it shows. */
const MEETING = Object.values(
  import.meta.glob<string>(
    ['../../../packages/ember/src/**/*.{ts,gts}', '../../app/**/*.{ts,gts}'],
    {
      query: '?raw',
      import: 'default',
      eager: true,
    },
  ),
).join('\n')

/** The demos, each with the library that draws it. */
const DEMOS: [demo: string, library: string][] = [
  ['meeting', 'Dovetail'],
  ['docs', 'Tiptap'],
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

  test('the shared header has the gem, the guide, the stories, GitHub and the search', function (assert) {
    const header = /<header class="wb-header"[\s\S]*?<\/header>/.exec(PAGE)?.[0] ?? ''
    const links = attributes(header, 'href')
    for (const href of ['./', 'guide/', 'stories/', 'https://github.com/ember-workbench/inlay'])
      assert.true(links.includes(href), `the header links ${href}`)
    assert.true(header.includes('src="logo.svg"'), 'the header has the gem')
    assert.true(header.includes('data-workbench-search="header"'), 'the header has the search')
    assert.false(PAGE.includes('data-site-scheme-toggle'), 'the page is dark, with no toggle')
  })

  test('the hero has the title, the two buttons and the drawn app', function (assert) {
    const hero = section(PAGE, 'top')
    const words = text(hero).replace(/\s+/g, ' ')
    assert.true(words.includes('Documents and meetings that people edit together'), 'the title')
    for (const label of ['Try a live demo', 'Read the guide'])
      assert.true(words.includes(label), `the button ${label}`)
    assert.deepEqual(attributes(hero, 'href'), ['#kinds', 'guide/'], 'the links of the buttons')
    assert.true(PAGE.includes('class="stage"'), 'the drawn app')
  })

  test('the share image has the title of the page in its text', function (assert) {
    const title = text(/<h1[^>]*>([\s\S]*?)<\/h1>/.exec(PAGE)![1]!)
      .replace(/\s+/g, ' ')
      .trim()
    const alt = /property="og:image:alt"\s+content="([^"]*)"/.exec(PAGE)?.[1] ?? ''
    assert.true(alt.includes(title), alt)
    assert.false(/\b(nine|eleven) kinds\b/i.test(PAGE), 'the page counts ten kinds in each place')
  })

  test('the drawn app has the parts of the meeting, with their names', function (assert) {
    const drawing = PAGE.slice(PAGE.indexOf('class="stage"'), PAGE.indexOf('<main'))
    const words = text(drawing.replace(/</g, ' <')).replace(/\s+/g, ' ')
    const names = [
      'Grid',
      'Stage',
      'Workspace',
      'Invite',
      'Share',
      'Chat',
      'Hands',
      'Agenda',
      'Docs',
    ]
    for (const name of [...names, 'Mute', 'Camera', 'Present', 'Hand', 'Panel', 'Leave']) {
      assert.true(words.includes(` ${name} `), `the drawing has ${name}`)
      assert.true(MEETING.includes(name), `the meeting has ${name}`)
    }
    assert.false(words.includes('New document'), 'a document is a tab, with + for a new one')
  })

  test('the live meeting is on the page, with its caption', function (assert) {
    const live = section(PAGE, 'live')
    assert.true(live.includes('src="guide/#demo=showcase"'), 'the frame of the live meeting')
    assert.true(live.includes('data-site-demo'), 'the frame gets the dark scheme of the page')
    assert.true(text(live).includes('This is not a video.'), 'the caption of the live demo')
  })

  test('the facts are the facts of the guide', function (assert) {
    const facts = text(section(PAGE, 'facts')).replace(/\s+/g, ' ')
    for (const fact of ['10 kinds', '3 CRDT engines', '4 people', '24 hours'])
      assert.true(facts.includes(fact), `it says: ${fact}`)
  })

  test('each demo has a link that shows it in the frame, its library and a link to its page', function (assert) {
    const html = section(PAGE, 'kinds')
    assert.true(/<iframe[^>]*data-site-demos/.test(html), 'the frame of the demos')
    assert.true(/<iframe[^>]*allow="camera; microphone; display-capture"/.test(html), 'a call')
    for (const [demo, library] of DEMOS) {
      const button = new RegExp(
        `<a\\s+href="guide/#demo=${demo}"\\s+target="inlay-demos"[^>]*data-demo="${demo}"\\s+data-library="${library}"`,
      )
      assert.true(button.test(html), `${demo}: a link that shows it in the frame, with ${library}`)
      assert.true(
        attributes(html, 'href').includes(`guide/demos/${demo}.md`),
        `${demo}: a link to guide/demos/${demo}.md`,
      )
    }
    assert.strictEqual([...html.matchAll(/data-demo="/g)].length, DEMOS.length, 'no other demo')
    assert.false(PAGE.includes('images/kinds/'), 'no screenshot of a kind: the demos are live')
  })

  test('the note of the whiteboard tells the tools of a team whiteboard', function (assert) {
    const note = /<p data-demo-note="whiteboard"[\s\S]*?<\/p>/.exec(PAGE)?.[0] ?? ''
    const words = text(note).replace(/\s+/g, ' ').toLowerCase()
    for (const tool of ['sticky notes', 'shapes', 'text', 'connectors', 'sections', 'a pen'])
      assert.true(words.includes(tool), `it tells the tool: ${tool}`)
    assert.true(words.includes('cursor'), 'it tells the cursor of each person')
    assert.false(words.includes('nodes and edges'), 'no stale text: Nodes and edges')
  })

  test('the office suite has five apps, with Whiteboard after Board', function (assert) {
    const office = section(PAGE, 'office')
    assert.deepEqual(
      attributes(office, 'data-app'),
      ['docs', 'sheets', 'slides', 'board', 'whiteboard'],
      'the apps, in order',
    )
    const card = section(PAGE, 'office-whiteboard')
    assert.true(card.includes('src="images/office/whiteboard-dark.png"'), 'the dark picture')
    assert.true(card.includes('>Spline<'), 'the library')
    assert.true(
      attributes(card, 'href').includes('guide/demos/whiteboard.md'),
      'a link to the demo',
    )
    assert.true(/Docs, Sheets, Slides, Board and\s+Whiteboard/.test(text(office)), 'the list')
    assert.true(
      /<meta\s+name="description"[^>]*Board and Whiteboard/.test(PAGE),
      'the description of the page',
    )
  })

  test('a click on the picture of an office app runs its live demo in place', async function (assert) {
    const page = document.createElement('iframe')
    page.srcdoc = `<ul class="office">${section(PAGE, 'office').split('<ul class="office">')[1]}<script type="module">${SCRIPT}</script>`
    const loaded = new Promise(resolve => page.addEventListener('load', resolve))
    document.querySelector('#ember-testing')!.append(page)
    await loaded
    const doc = page.contentDocument!
    for (const [app, demo] of [
      ['docs', 'docs'],
      ['sheets', 'sheet'],
      ['slides', 'slides'],
      ['board', 'board'],
      ['whiteboard', 'whiteboard'],
    ]) {
      const card = doc.querySelector(`#office-${app}`)!
      const picture = card.querySelector<HTMLAnchorElement>('a.shot')
      assert.strictEqual(
        picture?.getAttribute('href'),
        `guide/demos/${demo}.md`,
        `${app}: with no script, the picture opens the demo page`,
      )
      picture?.click()
      assert.strictEqual(
        card.querySelector('iframe')?.getAttribute('src'),
        `guide/#demo=${demo}`,
        `${app}: the live demo is in the card`,
      )
      assert.strictEqual(card.querySelector('img'), null, `${app}: the picture is gone`)
    }
    page.remove()
  })

  test('"Storage" says that its server part needs PostgreSQL, with the archives in Postgres or a bucket', function (assert) {
    const words = text(section(PAGE, 'storage')).replace(/\s+/g, ' ')
    for (const phrase of [
      'The server part needs PostgreSQL.',
      'DATABASE_URL',
      'migrateStorage',
      'inlay_storage_blobs',
      'INLAY_ARCHIVE_BUCKET',
      'a bucket of S3, R2 or MinIO',
      '7 days',
      '5 MB',
      '200 MB',
      'no test runs them on a real disk or bucket',
    ])
      assert.true(words.includes(phrase), `it says: ${phrase}`)
    assert.false(words.includes('works only on PostgreSQL'), 'no stale text: only on PostgreSQL')
    assert.true(
      attributes(section(PAGE, 'storage'), 'href').includes('guide/storage/targets.md'),
      'a link to the targets',
    )
  })

  test('"Storage" shows the versions demo live, with a link to its guide page', function (assert) {
    const html = section(PAGE, 'storage')
    assert.true(
      /<iframe[^>]*src="guide\/#demo=versions"[^>]*data-site-demo/.test(html),
      'the frame of the versions demo, which gets the dark scheme of the page',
    )
    assert.true(/<iframe[^>]*loading="lazy"/.test(html), 'the frame loads when it is near')
    assert.true(attributes(html, 'href').includes('guide/storage/demo.md'), 'a link to the demo')
  })

  test('"How it works" tells the records, the rank, the engines, the relay and presence', function (assert) {
    const how = text(section(PAGE, 'how-it-works'))
    for (const word of ['record', 'rank', 'Yjs', 'Loro', 'Automerge', 'relay', 'presence'])
      assert.true(how.toLowerCase().includes(word.toLowerCase()), `it tells: ${word}`)
  })

  test('"Meetings" says what a meeting is, where it runs and what is not built', function (assert) {
    const html = section(PAGE, 'meetings')
    const words = text(html).replace(/\s+/g, ' ')
    for (const phrase of [
      'Inlay calls no third-party meeting service.',
      'Up to 4 people connect peer to peer.',
      'LiveKit server for larger meetings is planned, not built.',
      'Today only the client checks the role.',
      'presents',
      'livery',
    ])
      assert.true(words.includes(phrase), `it says: ${phrase}`)
    for (const stale of ['on a branch of the repository', 'No app connects a real call'])
      assert.false(PAGE.includes(stale), `no stale text: ${stale}`)
    assert.false(/Google Meet/i.test(PAGE), 'no Google Meet (DEC-7)')
    for (const href of ['guide/kinds/meeting.md', 'guide/kinds/meeting-components.md', '#kinds'])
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
    // A release does not change this page, so a version number in its text gets old.
    assert.false(/\bversion \d+\.\d+/i.test(text(PAGE)), 'no version number in the text')
    assert.false(PAGE.includes('next release'), 'no promise about a release')
    assert.false(PAGE.includes('—'), 'no em dash (BRAND.md)')
    const stale = attributes(PAGE, 'href').filter(href => /^https:\/\/joegaudet\.com\/./.test(href))
    assert.deepEqual(stale, [], 'no link to a site on joegaudet.com')
  })
})
