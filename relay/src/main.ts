// The relay as one Node server, for a host such as Railway (ADR 0003, section "Railway"). The
// WebSockets stay open: no function stops them after 300 s.
import { readEnv, readPort } from './env.ts'
import { forLog } from './log.ts'
import { startRelay } from './start.ts'

const port = readPort(process.env)
const started = await startRelay(readEnv(process.env))
started.relay.http.listen(port, () => console.log(`inlay-relay: listening on port ${port}`))

// The host sends SIGTERM before a new deploy takes the place of this one.
for (const signal of ['SIGTERM', 'SIGINT'] as const) {
  process.once(signal, () => {
    // A stop must not wait for ever: the host kills the process later anyway.
    setTimeout(() => process.exit(1), 10_000).unref()
    started.close().then(
      () => process.exit(0),
      error => {
        console.error(forLog(error))
        process.exit(1)
      },
    )
  })
}
