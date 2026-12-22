// The end-to-end tests. Playwright drives the built guide and the built stories in headless
// Chrome, as a person does in a browser. The gate runs them last (`e2e`), after the `site` step
// builds the site. To run them alone, build the site first, as pages.yml does:
//
//   pnpm build && pnpm guide:build && pnpm site:build
//   pnpm test:e2e
//
// The server is `pnpm site:serve` (docs/site at http://127.0.0.1:4173/inlay/).
import { existsSync, readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { defineConfig, devices } from '@playwright/test'

// The browser, as the Ember tests choose it (testem.cjs): CHROME_BIN names a Chrome or a
// Chromium; without it, the Google Chrome of the machine. The gate needs that Chrome already, so
// the tests need no browser download.
const chrome = process.env['CHROME_BIN']
const browser = chrome ? { launchOptions: { executablePath: chrome } } : { channel: 'chrome' }

// The pictures of the design depend on the fonts and the Chrome of the machine. Each machine kind
// has its own set: `setup-linux.png` here, `setup-darwin.png` on a Mac, `setup-linux-ci.png` in CI.
// The pictures are compared only where the set of the machine is there; `--update-snapshots`
// takes a new set.
const SCREENSHOTS = fileURLToPath(new URL('tests/__screenshots__/', import.meta.url))
const machine = `${process.platform}${process.env['CI'] ? '-ci' : ''}`
const updating = process.argv.some(arg => arg === '-u' || arg.startsWith('--update-snapshots'))
const pictures =
  existsSync(SCREENSHOTS) && readdirSync(SCREENSHOTS).some(file => file.endsWith(`-${machine}.png`))
// Workers load this file too: only the main process says it.
if (!pictures && !updating && process.env['TEST_WORKER_INDEX'] === undefined)
  console.log(
    `e2e: no pictures of the design for "${machine}" in e2e/tests/__screenshots__, so the ` +
      'tests do not compare pictures. pnpm test:e2e screenshots --update-snapshots takes them.',
  )

/** The port of the built site. */
const SITE_PORT = Number(process.env['E2E_SITE_PORT'] ?? 4173)

export default defineConfig({
  testDir: 'tests',
  testIgnore: pictures || updating ? [] : ['screenshots.spec.ts'],
  globalSetup: './global-setup.ts',
  // tmp/ is in .gitignore and .prettierignore.
  outputDir: 'tmp/test-results',
  snapshotPathTemplate: `{testDir}/__screenshots__/{arg}-${machine}{ext}`,
  fullyParallel: true,
  forbidOnly: true,
  retries: 0,
  reporter: 'list',
  use: {
    ...devices['Desktop Chrome'],
    ...browser,
    baseURL: `http://127.0.0.1:${SITE_PORT}/inlay/`,
    trace: 'off',
    locale: 'en-US',
  },
  expect: {
    // The design pictures: a small change of anti-aliasing must not fail the test.
    toHaveScreenshot: { maxDiffPixelRatio: 0.01, animations: 'disabled' },
  },
  webServer: [
    {
      // `E2E_SITE_PORT` lets two worktrees run the tests at the same time.
      command:
        SITE_PORT === 4173
          ? 'node ../scripts/site-links.mjs --serve'
          : `node --input-type=module -e "const { serve } = await import('../scripts/site-links.mjs'); await serve('../docs/site', { port: ${SITE_PORT} })"`,
      url: `http://127.0.0.1:${SITE_PORT}/inlay/`,
      reuseExistingServer: true,
    },
    {
      // The relay in memory of the meet page (PGlite): the documents and the call of a room in
      // share.spec.ts. The page takes it from `?relay=`, as a relay on this computer.
      command: 'node ../docs-app/e2e/relay.ts',
      env: { RELAY_PORT: String(process.env['E2E_RELAY_PORT'] ?? 5186) },
      port: Number(process.env['E2E_RELAY_PORT'] ?? 5186),
      reuseExistingServer: true,
    },
  ],
})
