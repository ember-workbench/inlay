// The registry of this repo: copy.config.json gives each component of @inlay-ts/ember and each
// binding, and a copy of each one has every file that it imports.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildRegistry } from '../lib/build-registry.mjs'
import { run } from '../lib/copy.mjs'

const pkg = join(dirname(fileURLToPath(import.meta.url)), '..')
const root = join(pkg, '../..')
const version = name =>
  JSON.parse(readFileSync(join(root, 'packages', name, 'package.json'), 'utf8')).version
const outDir = mkdtempSync(join(tmpdir(), 'inlay-registry-'))
const manifest = buildRegistry({ configFile: join(pkg, 'copy.config.json'), outDir })

/** Runs the CLI in a new app with no dependencies. Gives the app and the installs. */
async function add(...argv) {
  const cwd = mkdtempSync(join(tmpdir(), 'inlay-app-'))
  writeFileSync(join(cwd, 'package.json'), JSON.stringify({ name: 'my-app' }))
  const installs = []
  const out = []
  const code = await run(['add', ...argv], {
    cwd,
    registryDir: outDir,
    isTTY: false,
    stdout: text => out.push(text),
    stderr: text => out.push(text),
    install: (pm, specs) => installs.push({ pm, specs }),
  })
  assert.equal(code, 0, out.join(''))
  return { cwd, installs, out: out.join('') }
}

/** The text of a copy and of the same file in the registry are the same. */
function assertCopied(cwd, files) {
  for (const file of files) {
    assert.equal(
      readFileSync(join(cwd, 'app/inlay', file), 'utf8'),
      readFileSync(join(outDir, 'files', file), 'utf8'),
      file,
    )
  }
}

test('the registry has the components of @inlay-ts/ember and the bindings', () => {
  for (const name of ['outline', 'poll', 'slides', 'presence-ring', 'code', 'map-follow']) {
    assert.equal(manifest.items[name]?.package, '@inlay-ts/ember', name)
  }
  const bindings = {
    codemirror: '@inlay-ts/codemirror',
    formwright: '@inlay-ts/formwright',
    lattice: '@inlay-ts/lattice',
    'lattice-sheet': '@inlay-ts/lattice',
    meridian: '@inlay-ts/meridian',
    spline: '@inlay-ts/spline',
  }
  for (const [name, from] of Object.entries(bindings)) {
    assert.equal(manifest.items[name]?.package, from, name)
  }
  assert.equal(manifest.command, 'inlay')
  assert.equal(manifest.config, 'inlay.json')
  assert.equal(manifest.path, 'app/inlay')
  assert.equal(manifest.version, version('cli'))
})

test('each component file of @inlay-ts/ember is an item', () => {
  const components = readdirSync(join(root, 'packages/ember/src/components/inlay'))
    .filter(file => file.endsWith('.gts'))
    .map(file => `components/inlay/${file}`)
  assert.ok(components.length > 0)
  const entries = Object.values(manifest.items).map(item => item.files[0])
  for (const file of components) assert.ok(entries.includes(file), file)
})

test('the core, the conformance suite and the test support are not items', () => {
  const packages = new Set(Object.values(manifest.items).map(item => item.package))
  for (const name of ['@inlay-ts/core', '@inlay-ts/conformance', '@inlay-ts/test-support']) {
    assert.ok(!packages.has(name), name)
  }
})

test('each file of each item is in the registry', () => {
  for (const [name, item] of Object.entries(manifest.items)) {
    for (const file of item.files)
      assert.ok(existsSync(join(outDir, 'files', file)), `${name}: ${file}`)
    for (const other of item.registryDependencies)
      assert.ok(manifest.items[other], `${name}: ${other}`)
    for (const dependency of item.dependencies) {
      assert.ok(manifest.dependencies[dependency], `${name}: ${dependency}`)
    }
  }
})

test('a copy installs the Inlay packages at the version of this release', () => {
  assert.equal(manifest.dependencies['@inlay-ts/core'], `^${version('core')}`)
  assert.equal(manifest.dependencies['@inlay-ts/meridian'], `^${version('meridian')}`)
  assert.ok(manifest.items['map-follow'].dependencies.includes('@inlay-ts/meridian'))
})

test('add outline copies the outline and the files that it imports into app/inlay', async () => {
  const { cwd, installs, out } = await add('outline')
  assertCopied(cwd, ['components/inlay/outline.gts', 'outline.css', 'ink.ts'])
  assert.ok(existsSync(join(cwd, 'inlay.json')))
  assert.equal(installs[0].pm, 'npm')
  assert.ok(installs[0].specs.includes(`@inlay-ts/core@^${version('core')}`))
  assert.ok(installs[0].specs.some(spec => spec.startsWith('@ember-joinery/ember@')))
  assert.match(out, /joinery\.css/)
})

test('the landing page shows the files that add outline creates', async () => {
  const { out } = await add('outline')
  const page = readFileSync(join(root, 'docs/site/index.html'), 'utf8')
  const created = text => text.match(/^Created \S+?(?=<|$)/gm)
  assert.deepEqual(created(page), created(out))
})

test('add slides copies the follow statechart that the slides import', async () => {
  const { cwd, installs } = await add('slides')
  assertCopied(cwd, ['components/inlay/slides.gts', 'follow.ts'])
  assert.ok(installs[0].specs.some(spec => spec.startsWith('@switchyard-ts/core@')))
})

test('add spline lattice-sheet copies the bindings into their own folders', async () => {
  const { cwd, installs } = await add('spline', 'lattice-sheet')
  assertCopied(cwd, ['spline/index.ts', 'lattice/sheet.ts'])
  assert.ok(installs[0].specs.some(spec => spec.startsWith('@ember-lattice/sheet@')))
  assert.ok(installs[0].specs.includes(`@inlay-ts/core@^${version('core')}`))
})

test('the board items install the font package that board.css imports', async () => {
  for (const name of ['board-card', 'board-lane-header']) {
    assert.ok(manifest.items[name].files.includes('board.css'), name)
    assert.ok(manifest.items[name].dependencies.includes('@fontsource-variable/inter'), name)
  }
  const { cwd, installs } = await add('board-card')
  assertCopied(cwd, ['components/inlay/board-card.gts', 'board.css'])
  assert.ok(installs[0].specs.some(spec => spec.startsWith('@fontsource-variable/inter@')))
})
