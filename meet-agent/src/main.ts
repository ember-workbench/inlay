// The setup agent as one Node server, for a host such as Railway.
import { chromium } from 'playwright-core'
import { anthropicModel } from './anthropic.ts'
import { createAgentServer } from './server.ts'
import { browserInspector } from './site.ts'

const env = process.env
const port = Number(env['PORT'] ?? 8080)
if (!env['ANTHROPIC_API_KEY']) console.warn('inlay-meet-agent: ANTHROPIC_API_KEY is not set.')

// MEET_AGENT_EFFORT: low, medium or high. Low answers sooner.
const effort = (['low', 'medium', 'high'] as const).find(name => name === env['MEET_AGENT_EFFORT'])

const server = createAgentServer({
  model: anthropicModel({
    ...(env['MEET_AGENT_MODEL'] ? { model: env['MEET_AGENT_MODEL'] } : {}),
    ...(effort ? { effort } : {}),
  }),
  inspector: browserInspector({
    launch: args =>
      chromium.launch({
        args,
        ...(env['MEET_AGENT_CHROMIUM'] ? { executablePath: env['MEET_AGENT_CHROMIUM'] } : {}),
      }),
  }),
  ...(env['MEET_AGENT_DAILY_TOKENS']
    ? { dailyTokens: Number(env['MEET_AGENT_DAILY_TOKENS']) }
    : {}),
  onError: error => console.error('inlay-meet-agent:', error),
})
server.http.listen(port, () => console.log(`inlay-meet-agent: listening on port ${port}`))

// The host sends SIGTERM before a new deploy takes the place of this one.
for (const signal of ['SIGTERM', 'SIGINT'] as const) {
  process.once(signal, () => {
    setTimeout(() => process.exit(1), 10_000).unref()
    server.close().then(
      () => process.exit(0),
      error => {
        console.error(error)
        process.exit(1)
      },
    )
  })
}
