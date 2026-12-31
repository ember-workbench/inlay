#!/usr/bin/env node
// `pnpm gate`: every check that CI runs. CI (ci.yml) runs this script and nothing else, so the
// local gate and CI are the same. CI runs the parts of the gate at the same time, one in each job.
// docs/gate.md explains it.
//
//   volta run --node 24.11.1 pnpm gate      # all the steps
//   pnpm gate --from lint                   # from one step to the end
//   pnpm gate --part 'meet 1/3'             # one part, as a job of CI runs it
//
// Each step must pass. The script stops at the first step that fails and prints a summary.
import { spawnSync } from 'node:child_process'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'

export const STEPS = [
  ['format', 'pnpm format:check'],
  ['build', 'pnpm build'],
  ['lint', 'pnpm lint'],
  ['typecheck', 'pnpm typecheck'],
  ['unit', 'pnpm test'],
  // The relay, the transcript server and the setup agent of the meetings (`node --test`).
  ['servers', 'pnpm test:servers'],
  ['ember', 'pnpm test:ember'],
  // The app of the guide tests. The `meet` step uses it too.
  ['guide-app', 'pnpm guide:app'],
  ['guide', 'pnpm guide:tests'],
  // The Playwright tests of the meet page run on the app of the `guide-app` step (docs-app/e2e).
  ['meet', 'pnpm test:meet'],
  ['conformance', 'pnpm conformance'],
  ['site', 'pnpm site:gate'],
  // The Playwright tests run on the site that the `site` step builds (e2e/).
  ['e2e', 'pnpm test:e2e'],
]

/** The steps from the step `from` to the end. All the steps without it. */
export function stepsFrom(from) {
  if (from === undefined) return STEPS
  const index = STEPS.findIndex(([name]) => name === from)
  if (index === -1)
    throw new Error(`gate: no step ${from}; the steps are ${STEPS.map(([n]) => n).join(', ')}`)
  return STEPS.slice(index)
}

/**
 * The slow steps. In CI, each one has its own jobs: `shards` jobs, with a part of the tests in each.
 * `needs` are the steps that make its files. `shard` gives the command of one part.
 */
const SLOW = [
  { step: 'ember', needs: ['build'], shards: 1 },
  {
    step: 'guide',
    needs: ['build', 'guide-app'],
    shards: 3,
    shard: (command, part) => `GUIDE_SHARD=${part} ${command}`,
  },
  {
    step: 'meet',
    needs: ['build', 'guide-app'],
    shards: 3,
    shard: (command, part) => `${command} --shard=${part}`,
  },
  {
    step: 'e2e',
    needs: ['build', 'site'],
    shards: 3,
    shard: (command, part) => `${command} --shard=${part}`,
  },
]

/** The steps of the slow parts of CI only. All the other steps are in the part `checks`. */
const ONLY_SLOW = new Set(SLOW.flatMap(({ step, needs }) => [step, ...needs]))
ONLY_SLOW.delete('build')

/**
 * The parts of the gate, by name: the steps of each job of CI. A new step goes into `checks` by
 * itself, so no step can be outside CI.
 */
export const PARTS = new Map([
  ['checks', STEPS.filter(([name]) => !ONLY_SLOW.has(name))],
  ...SLOW.flatMap(({ step, needs, shards, shard }) =>
    Array.from({ length: shards }, (_, index) => {
      const part = `${index + 1}/${shards}`
      const steps = STEPS.filter(([name]) => name === step || needs.includes(name))
      if (shards === 1) return [step, steps]
      return [
        `${step} ${part}`,
        steps.map(([name, command]) => [name, name === step ? shard(command, part) : command]),
      ]
    }),
  ),
])

/** The steps of the part `name`. */
export function stepsOf(name) {
  const steps = PARTS.get(name)
  if (!steps)
    throw new Error(`gate: no part ${name}; the parts are ${[...PARTS.keys()].join(', ')}`)
  return steps
}

/** ESLint and the Ember builds need Node 24 (AGENTS.md). */
export const NODE_MAJOR = 24

function main() {
  const major = Number(process.versions.node.split('.')[0])
  if (major < NODE_MAJOR) {
    console.error(
      `gate: Node ${process.versions.node}; use Node ${NODE_MAJOR}: volta run --node 24.11.1 pnpm gate`,
    )
    process.exit(1)
  }
  const { values } = parseArgs({ options: { from: { type: 'string' }, part: { type: 'string' } } })
  const steps = values.part === undefined ? stepsFrom(values.from) : stepsOf(values.part)
  const results = []
  for (const [name, command] of steps) {
    console.log(`\n== gate: ${name} (${command})`)
    const started = Date.now()
    const { status } = spawnSync(command, { shell: true, stdio: 'inherit' })
    results.push({ name, ok: status === 0, seconds: Math.round((Date.now() - started) / 1000) })
    if (status !== 0) break
  }
  console.log('\n== gate summary')
  for (const { name, ok, seconds } of results)
    console.log(`${ok ? 'pass' : 'FAIL'}  ${name} (${seconds}s)`)
  const failed = results.some(result => !result.ok)
  if (!failed) console.log('gate: all steps pass')
  process.exit(failed ? 1 : 0)
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main()
