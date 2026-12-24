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
      chromium
        .launch({
          args,
          // The sandbox of Chromium: a page that breaks the renderer cannot reach this process and
          // its key. Playwright turns it off by default. Without a sandbox, the launch fails, and
          // the agent asks the host for a screenshot.
          chromiumSandbox: true,
          ...(env['MEET_AGENT_CHROMIUM'] ? { executablePath: env['MEET_AGENT_CHROMIUM'] } : {}),
        })
        .catch((error: unknown) => {
          console.error('inlay-meet-agent: Chromium did not start', error)
          throw new Error('The site cannot be read now. Ask the host for a screenshot.')
        }),
  }),
  ...(env['MEET_AGENT_DAILY_TOKENS']
    ? { dailyTokens: Number(env['MEET_AGENT_DAILY_TOKENS']) }
    : {}),
  onError: error => console.error('inlay-meet-agent:', error),
  // One line for each turn: the tools, the tokens and the end. No text of the host.
  onTurn: summary => console.log(`inlay-meet-agent: turn ${JSON.stringify(summary)}`),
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
