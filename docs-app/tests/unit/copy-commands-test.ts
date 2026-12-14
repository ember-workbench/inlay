import { module, test } from 'qunit'

/**
 * The guide gives two ways in: `pnpm add`, and `npx @inlay-ts/cli add`, the CLI that copies the
 * source in (getting-started/copy.md). These tests hold the pages to the manifest of the CLI
 * (packages/cli/registry, which `pnpm build` writes): each copy command names parts that the CLI
 * has, the copy page names each part, and the installation page has a copy command.
 */
const PAGES = Object.fromEntries(
  Object.entries(
    import.meta.glob<string>('../../app/templates/**/*.md', {
      query: '?raw',
      import: 'default',
      eager: true,
    }),
  ).map(([path, source]) => [path.replace('../../app/templates/', ''), source]),
)

const MANIFESTS = Object.values(
  import.meta.glob<{ items: Record<string, unknown> }>(
    '../../../packages/cli/registry/manifest.json',
    { import: 'default', eager: true },
  ),
)

/** The names in each copy command of a page. Options, file names and comments are not names. */
function copyCommands(source: string): string[][] {
  return [...source.matchAll(/npx @inlay-ts\/cli(?:@\S+)? add ([^\n`#]*)/g)].map(match =>
    match[1]!.split(/\s+/).filter(arg => /^[a-z][a-z-]*$/.test(arg)),
  )
}

/** The names in the first column of the table of parts of the copy page. */
function tableParts(source: string): string[] {
  return [...source.matchAll(/^\| `([a-z][a-z-]*)` +\|/gm)].map(match => match[1]!)
}

module('Unit | copy commands', function () {
  test('the manifest of the CLI is built', function (assert) {
    assert.strictEqual(MANIFESTS.length, 1, 'run `pnpm build` to write packages/cli/registry')
  })

  test('each copy command names parts that the CLI has', function (assert) {
    const items = MANIFESTS[0]?.items ?? {}
    const commands = Object.entries(PAGES).flatMap(([page, source]) =>
      copyCommands(source).map(names => ({ page, names })),
    )
    assert.true(commands.length > 0, 'the guide has copy commands')
    const unknown = commands.flatMap(({ page, names }) =>
      names.filter(name => !(name in items)).map(name => `${page}: ${name}`),
    )
    assert.deepEqual(unknown, [])
  })

  test('the copy page names each part of the CLI', function (assert) {
    const items = Object.keys(MANIFESTS[0]?.items ?? {}).sort()
    assert.deepEqual(tableParts(PAGES['getting-started/copy.md'] ?? '').sort(), items)
  })

  test('the installation page has a copy command after its install command', function (assert) {
    const source = PAGES['getting-started/installation.md'] ?? ''
    assert.true(source.includes('pnpm add @inlay-ts/core @inlay-ts/ember'))
    assert.true(copyCommands(source).length > 0, 'installation.md has no copy command')
  })

  test('the helpers find the names of a command and of a table', function (assert) {
    assert.deepEqual(
      copyCommands('npx @inlay-ts/cli@latest add outline --diff outline.gts   # the change'),
      [['outline']],
    )
    assert.deepEqual(copyCommands('`npx @inlay-ts/cli add spline lattice-sheet`'), [
      ['spline', 'lattice-sheet'],
    ])
    assert.deepEqual(tableParts('| Part | What |\n| `poll` | A poll |\n| `map-follow`  | x |'), [
      'poll',
      'map-follow',
    ])
  })
})
