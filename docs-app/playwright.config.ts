// The Playwright tests of the meet page (`pnpm --filter docs-app test:e2e`). They run the page in
// Chromium with the fake camera of the browser, and a relay in memory, so two browsers are in one
// real call. The Ember tests (`pnpm test`) do not start a real call.
//
// The gate runs them as `pnpm test:meet` (`MEET_GATE=1`). Then the page is the app that the
// `guide-app` step of the gate built (`dist/`), and `transcript-engines.spec.ts` does not run: it needs a real
// speech model from the network.
import { existsSync } from 'node:fs'
import { defineConfig } from '@playwright/test'

// A second checkout sets the ports, so its tests do not use the servers of the first one.
const APP_PORT = Number(process.env['MEET_APP_PORT'] ?? 5199)
const RELAY_PORT = Number(process.env['MEET_RELAY_PORT'] ?? 5196)
const TRANSCRIBE_PORT = Number(process.env['MEET_TRANSCRIBE_PORT'] ?? 5197)

// The browser, as the end-to-end tests of the site choose it (e2e/playwright.config.ts): CHROME_BIN
// names a Chrome or a Chromium. Without it, the Google Chrome of the machine in the gate (CI has
// no other browser), and else the Chromium of Playwright.
const chrome = process.env['CHROME_BIN']

const gate = Boolean(process.env['MEET_GATE'])
// Playwright runs from this folder (`pnpm --filter docs-app`), and so do its servers.
if (gate && !existsSync('dist/index.html'))
  throw new Error(
    'test:meet: docs-app/dist is not there. Run `pnpm test:guide:app` first: it builds it.',
  )

export default defineConfig({
  testDir: 'e2e',
  // tmp/ is in .gitignore and .prettierignore.
  outputDir: 'tmp/test-results',
  timeout: 60_000,
  fullyParallel: true,
  forbidOnly: Boolean(process.env['CI']),
  testIgnore: gate ? ['transcript-engines.spec.ts'] : [],
  reporter: 'list',
  use: {
    ...(gate && !chrome ? { channel: 'chrome' } : {}),
    baseURL: `http://localhost:${APP_PORT}`,
    viewport: { width: 1440, height: 900 },
    colorScheme: 'dark',
    permissions: ['camera', 'microphone'],
    launchOptions: {
      ...(chrome ? { executablePath: chrome } : {}),
      // A fake camera and a fake microphone, and no question about them.
      args: [
        '--use-fake-device-for-media-stream',
        '--use-fake-ui-for-media-stream',
        // No test asks the real map service. e2e/map-service.ts answers for it.
        '--host-resolver-rules=MAP tiles.openfreemap.org ~NOTFOUND',
      ],
    },
  },
  webServer: [
    {
      command: 'node e2e/relay.ts',
      env: { RELAY_PORT: String(RELAY_PORT) },
      port: RELAY_PORT,
      reuseExistingServer: !process.env['CI'],
    },
    ...(gate
      ? []
      : [
          {
            // The transcript server, with its real decoder and its real model.
            command: 'node ../transcribe/src/main.ts',
            env: { PORT: String(TRANSCRIBE_PORT) },
            port: TRANSCRIBE_PORT,
            reuseExistingServer: !process.env['CI'],
          },
        ]),
    {
      command: gate
        ? `vite preview --port ${APP_PORT} --strictPort`
        : `vite --port ${APP_PORT} --strictPort`,
      env: { VITE_MEET_TRANSCRIBE: `ws://localhost:${TRANSCRIBE_PORT}` },
      port: APP_PORT,
      // In the gate, a server that runs already can be of a different checkout.
      reuseExistingServer: !gate && !process.env['CI'],
      timeout: 180_000,
    },
  ],
})
