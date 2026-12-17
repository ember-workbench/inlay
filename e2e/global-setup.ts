import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

/** The parts of the site that the tests open. `pnpm site:gate` builds them. */
const BUILT = ['guide/index.html', 'stories/index.html']

export default function globalSetup(): void {
  const site = fileURLToPath(new URL('../docs/site/', import.meta.url))
  const missing = BUILT.filter(file => !existsSync(`${site}${file}`))
  if (missing.length > 0)
    throw new Error(
      `e2e: docs/site has no ${missing.join(', ')}. Build the site first: ` +
        'pnpm build && pnpm guide:build && pnpm site:build',
    )
}
