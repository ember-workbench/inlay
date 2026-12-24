// Runs the eval cases against the Claude API: `pnpm --filter inlay-meet-agent evals`.
// It needs `ANTHROPIC_API_KEY`, the network, and a Chromium (`MEET_AGENT_CHROMIUM`, or the one
// of Playwright). `MEET_AGENT_MODEL` chooses the model. It is not in the gate.
import { applySetupOp, emptyAgentDraft } from '@inlay-ts/core'
import type { AgentDraft, AgentEvent, AgentMessage, AgentTurn } from '@inlay-ts/core'
import { chromium } from 'playwright-core'
import { runTurn } from '../src/agent.ts'
import { anthropicModel, DEFAULT_MODEL } from '../src/anthropic.ts'
import { browserInspector } from '../src/site.ts'
import { CASES, IMAGE_PAGES } from './cases.ts'
import type { EvalImages } from './cases.ts'

const env = process.env
const executablePath = env['MEET_AGENT_CHROMIUM']
const launch = (args: string[] = []) =>
  chromium.launch({ args, ...(executablePath ? { executablePath } : {}) })

/** A screenshot of each image page, with its colours as the page would count them. */
async function images(): Promise<EvalImages> {
  const browser = await launch()
  const page = await browser.newPage({ viewport: { width: 800, height: 400 } })
  const made: Partial<EvalImages> = {}
  for (const [name, html] of Object.entries(IMAGE_PAGES)) {
    await page.setContent(html)
    const data = (await page.screenshot({ type: 'png' })).toString('base64')
    const colours = [...new Set(html.match(/#[0-9a-f]{6}/gi) ?? [])].map(hex => hex.toLowerCase())
    made[name as keyof EvalImages] = { mediaType: 'image/png', data, colours, name: `${name}.png` }
  }
  await browser.close()
  return made as EvalImages
}

const model = anthropicModel({
  ...(env['MEET_AGENT_MODEL'] ? { model: env['MEET_AGENT_MODEL'] } : {}),
})
const inspector = browserInspector({ launch })
const made = await images()
const only = process.argv[2]
let failed = 0

for (const entry of CASES.filter(c => !only || c.name.includes(only))) {
  let draft: AgentDraft = emptyAgentDraft()
  const messages: AgentMessage[] = []
  const events: AgentEvent[] = []
  let tokens = 0
  const started = Date.now()
  for (const [index, text] of entry.host.entries()) {
    messages.push({ role: 'host', text })
    const turn: AgentTurn = {
      messages: [...messages],
      images: index === 0 ? (entry.images ?? []).map(name => made[name]) : [],
      draft,
      today: '2026-12-19',
      zone: 'America/New_York',
      library: [],
    }
    let reply = ''
    const usage = await runTurn(turn, { model, inspector }, event => {
      events.push(event)
      if (event.type === 'text') reply += event.text
      if (event.type === 'op') draft = applySetupOp(draft, event.op)
    })
    tokens += usage.input + usage.output
    messages.push({ role: 'agent', text: reply.trim() || '(no reply)' })
  }
  const problems = entry.checks.flatMap(check => check(draft, events) ?? [])
  if (problems.length > 0) failed += 1
  const seconds = ((Date.now() - started) / 1000).toFixed(1)
  console.log(
    `${problems.length === 0 ? 'PASS' : 'FAIL'} ${entry.name} (${seconds} s, ${tokens} tokens)`,
  )
  for (const problem of problems) console.log(`  - ${problem}`)
  console.log(`  agent: ${messages.at(-1)!.text.replace(/\n/g, ' ')}`)
}
console.log(`${env['MEET_AGENT_MODEL'] ?? DEFAULT_MODEL}: ${failed} failed`)
process.exitCode = failed === 0 ? 0 : 1
