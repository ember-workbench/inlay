// The deploy of the meet page (.github/workflows/meet.yml): it runs only after CI passes on a push
// to main, it deploys the commit that CI checked, and it never makes a new Railway project.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const meet = readFileSync(new URL('../.github/workflows/meet.yml', import.meta.url), 'utf8')

test('the meet page deploys only after CI passes on a push to main', () => {
  assert.match(
    meet,
    /workflow_run:\s+workflows: \[ci\]\s+types: \[completed\]\s+branches: \[main\]/,
  )
  assert.ok(meet.includes("github.event.workflow_run.conclusion == 'success'"))
  assert.ok(meet.includes("github.event.workflow_run.event == 'push'"))
})

test('the deploy uploads the commit that CI checked', () => {
  assert.ok(meet.includes('ref: ${{ github.event.workflow_run.head_sha || github.sha }}'))
})

test('the deploy uses a fixed version of the Railway CLI, and a service of the token', () => {
  const up = meet.match(/^\s+run: (npx .+ up .+)$/m)?.[1]
  assert.ok(up, 'meet.yml runs railway up')
  assert.match(up, /@railway\/cli@\d+\.\d+\.\d+ /)
  assert.match(up, /--ci/)
  assert.match(up, /--service/)
  // `-y` and `--new` of `railway up` can make a new project when the token does not name one.
  assert.doesNotMatch(up.split(' up ')[1], /(^|\s)(-y|--yes|--new)\b/)
})
