import assert from 'node:assert/strict'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { test } from 'node:test'
import { STEPS, stepsFrom } from './gate.mjs'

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
  const site = scripts['site:gate']
  for (const command of ['pnpm guide:build', 'pnpm site:build', 'pnpm site:check']) {
    assert.ok(pages.includes(`run: ${command}`), `pages.yml runs ${command}`)
    assert.ok(site?.includes(command), `site:gate runs ${command}`)
  }
})

test('each step is a script of the root package.json', () => {
  const scripts = JSON.parse(readFileSync(new URL('../package.json', import.meta.url))).scripts
  for (const [, command] of STEPS) assert.ok(scripts[command.replace('pnpm ', '')], command)
})

test('the meet step runs on the app that the guide step builds, and leaves out the real speech model', () => {
  const names = STEPS.map(([name]) => name)
  assert.equal(names.indexOf('meet'), names.indexOf('guide') + 1)
  const scripts = JSON.parse(
    readFileSync(new URL('../docs-app/package.json', import.meta.url)),
  ).scripts
  // A development build: Ember checks the page more, and the `meet` step runs on it.
  assert.match(scripts.test, /^NODE_ENV=development vite build --mode development/)
  assert.match(scripts['test:meet'], /MEET_GATE=1/)
  const config = readFileSync(new URL('../docs-app/playwright.config.ts', import.meta.url), 'utf8')
  assert.ok(config.includes('transcript-engines.spec.ts'))
})

test('CI runs the gate and no other check', () => {
  const ci = readFileSync(new URL('../.github/workflows/ci.yml', import.meta.url), 'utf8')
  const runs = [...ci.matchAll(/^\s+(?:- )?run: (.+)$/gm)].map(match => match[1])
  assert.equal(runs.filter(run => run.startsWith('pnpm ')).at(-1), 'pnpm gate')
  assert.deepEqual(
    runs.filter(run => /^pnpm (?!install|gate)/.test(run)),
    [],
    'CI runs a pnpm check that the gate does not run',
  )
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
