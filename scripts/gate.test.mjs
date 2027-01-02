import assert from 'node:assert/strict'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { test } from 'node:test'
import { inShard, missed, shards } from '../docs-app/tests/shard.ts'
import { PARTS, STEPS, stepsFrom, stepsOf } from './gate.mjs'

test('the gate runs each check of CI, format first, then the site build and the e2e tests on it', () => {
  assert.deepEqual(
    STEPS.map(([name]) => name),
    [
      'format',
      'build',
      'lint',
      'typecheck',
      'unit',
      'servers',
      'ember',
      'guide-app',
      'guide',
      'meet',
      'conformance',
      'site',
      'e2e',
    ],
  )
})

test('the site step builds what pages.yml builds, so a PR proves the docs site', () => {
  const scripts = JSON.parse(readFileSync(new URL('../package.json', import.meta.url))).scripts
  const pages = readFileSync(new URL('../.github/workflows/pages.yml', import.meta.url), 'utf8')
  assert.match(pages, /build: pnpm build:pages/)
  for (const command of ['pnpm guide:build', 'pnpm site:build', 'pnpm site:check'])
    assert.ok(scripts['build:pages'].split(' && ').includes(command), `build:pages runs ${command}`)
  // The two builds write different folders, so the gate runs them at the same time.
  const [, builds, check] = /^pnpm run '\/(.+)\/' && (.+)$/.exec(scripts['site:gate']) ?? []
  const names = Object.keys(scripts).filter(name => new RegExp(builds).test(name))
  assert.deepEqual(names, ['guide:build', 'site:build'])
  assert.equal(check, 'pnpm site:check')
})

test('each step is a script of the root package.json', () => {
  const scripts = JSON.parse(readFileSync(new URL('../package.json', import.meta.url))).scripts
  for (const [, command] of STEPS) assert.ok(scripts[command.replace('pnpm ', '')], command)
})

test('the guide and the meet steps run on one app, and the gate leaves out the real speech model', () => {
  const names = STEPS.map(([name]) => name)
  assert.equal(names.indexOf('guide'), names.indexOf('guide-app') + 1)
  assert.equal(names.indexOf('meet'), names.indexOf('guide') + 1)
  const scripts = JSON.parse(
    readFileSync(new URL('../docs-app/package.json', import.meta.url)),
  ).scripts
  // A development build: Ember checks the page more, and the `meet` step runs on it.
  assert.equal(scripts['test:app'], 'NODE_ENV=development vite build --mode development')
  assert.equal(scripts.test, 'pnpm test:app && pnpm test:run')
  assert.match(scripts['test:meet'], /MEET_GATE=1/)
  const config = readFileSync(new URL('../docs-app/playwright.config.ts', import.meta.url), 'utf8')
  assert.ok(config.includes('transcript-engines.spec.ts'))
})

test('CI runs the gate and no other check', () => {
  const ci = readFileSync(new URL('../.github/workflows/ci.yml', import.meta.url), 'utf8')
  const runs = [...ci.matchAll(/^\s+(?:- )?run: (.+)$/gm)].map(match => match[1])
  assert.equal(runs.filter(run => run.startsWith('pnpm ')).at(-1), 'pnpm gate --part "$PART"')
  assert.deepEqual(
    runs.filter(run => /^pnpm (?!install|gate)/.test(run)),
    [],
    'CI runs a pnpm check that the gate does not run',
  )
})

test('CI has one job for each part of the gate', () => {
  const ci = readFileSync(new URL('../.github/workflows/ci.yml', import.meta.url), 'utf8')
  const list = /^ {8}part:\n((?: {10}- .+\n)+)/m.exec(ci)?.[1] ?? ''
  const jobs = [...list.matchAll(/- (.+)/g)].map(match => match[1])
  assert.deepEqual(jobs, [...PARTS.keys()])
})

test('the job gate fails when a part fails, is cancelled or does not run', () => {
  const ci = readFileSync(new URL('../.github/workflows/ci.yml', import.meta.url), 'utf8')
  const gate = ci.slice(ci.indexOf('\n  gate:\n'))
  assert.match(gate, /^ {4}needs: part$/m)
  assert.match(gate, /^ {4}if: always\(\) && github\.event\.pull_request\.draft != true$/m)
  assert.match(gate, /RESULT: \$\{\{ needs\.part\.result \}\}/)
  assert.match(gate, /run: test "\$RESULT" = success/)
})

test('the parts have each step, each with all its shards', () => {
  const commands = new Map(STEPS.map(([name]) => [name, new Set()]))
  for (const steps of PARTS.values())
    for (const [name, command] of steps) commands.get(name).add(command)
  for (const [name, command] of STEPS) {
    const found = [...commands.get(name)]
    if (found[0] === command) assert.deepEqual(found, [command], name)
    else {
      const total = found.length
      const parts = found.map(one => /(\d+\/\d+)/.exec(one)?.[1])
      const wanted = Array.from({ length: total }, (_, index) => `${index + 1}/${total}`)
      assert.deepEqual(parts, wanted, name)
      for (const one of found) assert.ok(one.includes(command), one)
    }
  }
  assert.throws(() => stepsOf('nope'), /no part nope/)
})

test('each guide test is in exactly one shard, in each order of the modules', () => {
  const tests = ['a', 'b', 'c'].flatMap((module, size) =>
    Array.from({ length: 5 + size }, (_, index) => ({ module, testId: `${module}${index}` })),
  )
  const parts = ['1/3', '2/3', '3/3'].map(inShard)
  for (const one of tests) assert.equal(parts.filter(part => part(one)).length, 1, one.testId)
  // The second question of QUnit for a test, and a job that loads the modules in another order.
  const [first, other] = [shards(3), shards(3)]
  const before = new Map(tests.map(one => [one.testId, first(one)]))
  const turned = tests.toSorted((x, y) => (x.module < y.module ? 1 : x.module > y.module ? -1 : 0))
  for (const one of [...turned, ...tests]) assert.equal(other(one), before.get(one.testId))
  for (const wrong of ['', '0/3', '4/3', '1', 'x/3', '1/3/2'])
    assert.throws(() => inShard(wrong), /is not a part/, wrong)
})

test('a guide test that loads before the shard filter is an error', () => {
  const modules = [
    {
      name: 'a',
      tests: [
        { name: 'one', testId: '1' },
        { name: 'two', testId: '2' },
      ],
    },
  ]
  assert.deepEqual(missed(modules, new Set(['1', '2'])), [])
  assert.deepEqual(missed(modules, new Set(['1'])), ['a: two'])
  const page = readFileSync(new URL('../docs-app/tests/index.html', import.meta.url), 'utf8')
  assert.doesNotMatch(page, /eager/)
})

test('stepsFrom starts at a step, and refuses a step that does not exist', () => {
  assert.deepEqual(
    stepsFrom('guide').map(([name]) => name),
    ['guide', 'meet', 'conformance', 'site', 'e2e'],
  )
  assert.throws(() => stepsFrom('nope'), /no step nope/)
})

test('the servers step runs the tests of each server of the workspace', () => {
  const root = new URL('../', import.meta.url)
  const read = path => JSON.parse(readFileSync(new URL(path, root), 'utf8')).scripts
  // A server is a folder of the root with a Dockerfile and tests.
  const servers = readdirSync(root).filter(
    name =>
      existsSync(new URL(`${name}/Dockerfile`, root)) && existsSync(new URL(`${name}/tests`, root)),
  )
  assert.deepEqual(servers, ['meet-agent', 'relay', 'transcribe'])
  const command = read('package.json')['test:servers']
  for (const name of servers) {
    assert.ok(command.includes(`--filter ./${name} `), name)
    assert.match(read(`${name}/package.json`).test, /^node --test .*"tests\/\*\.test\.ts"$/, name)
  }
})
