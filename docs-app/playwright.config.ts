// The Playwright tests of the meet page (`pnpm --filter docs-app test:e2e`). They run the page in
// Chromium with the fake camera of the browser, and a relay in memory, so two browsers are in one
// real call. The Ember tests (`pnpm test`) do not start a real call.
import { defineConfig } from '@playwright/test'

// A second checkout sets the ports, so its tests do not use the servers of the first one.
const APP_PORT = Number(process.env['MEET_APP_PORT'] ?? 5199)
const RELAY_PORT = Number(process.env['MEET_RELAY_PORT'] ?? 5196)
const TRANSCRIBE_PORT = Number(process.env['MEET_TRANSCRIBE_PORT'] ?? 5197)

// The browser, as the end-to-end tests of the site choose it (e2e/playwright.config.ts): CHROME_BIN
// names a Chrome or a Chromium; without it, the Chromium of Playwright.
const chrome = process.env['CHROME_BIN']

export default defineConfig({
  testDir: 'e2e',
  timeout: 60_000,
  fullyParallel: true,
  forbidOnly: Boolean(process.env['CI']),
  reporter: 'list',
  use: {
    baseURL: `http://localhost:${APP_PORT}`,
    viewport: { width: 1440, height: 900 },
    colorScheme: 'dark',
    permissions: ['camera', 'microphone'],
    launchOptions: {
      ...(chrome ? { executablePath: chrome } : {}),
      // A fake camera and a fake microphone, and no question about them.
      args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'],
    },
  },
  webServer: [
    {
      command: 'node e2e/relay.ts',
      env: { RELAY_PORT: String(RELAY_PORT) },
      port: RELAY_PORT,
      reuseExistingServer: !process.env['CI'],
    },
    {
      // The transcript server, with its real decoder and its real model.
      command: 'node ../transcribe/src/main.ts',
      env: { PORT: String(TRANSCRIBE_PORT) },
      port: TRANSCRIBE_PORT,
      reuseExistingServer: !process.env['CI'],
    },
    {
      command: `vite --port ${APP_PORT} --strictPort`,
      env: { VITE_MEET_TRANSCRIBE: `ws://localhost:${TRANSCRIBE_PORT}` },
      port: APP_PORT,
      reuseExistingServer: !process.env['CI'],
      timeout: 180_000,
    },
  ],
})
