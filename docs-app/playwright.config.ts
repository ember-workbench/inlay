// The Playwright tests of the meet page (`pnpm --filter docs-app test:e2e`). They run the page in
// Chromium with the fake camera of the browser, and a relay in memory, so two browsers are in one
// real call. The Ember tests (`pnpm test`) do not start a real call.
import { defineConfig } from '@playwright/test'

const APP_PORT = 5199
const RELAY_PORT = 5196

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
      command: `vite --port ${APP_PORT} --strictPort`,
      port: APP_PORT,
      reuseExistingServer: !process.env['CI'],
      timeout: 180_000,
    },
  ],
})
