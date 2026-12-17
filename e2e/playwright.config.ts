// The end-to-end tests. Playwright drives the built guide and the built stories in headless
// Chromium, as a person does in a browser. Build them first, as pages.yml does:
//
//   pnpm build && pnpm guide:build && pnpm site:build
//   pnpm test:e2e
//
// The server is `pnpm site:serve` (docs/site at http://127.0.0.1:4173/inlay/).
import { defineConfig, devices } from '@playwright/test'

export default defineConfig({
  testDir: 'tests',
  globalSetup: './global-setup.ts',
  // tmp/ is in .gitignore and .prettierignore.
  outputDir: 'tmp/test-results',
  snapshotPathTemplate: '{testDir}/__screenshots__/{arg}-{platform}{ext}',
  fullyParallel: true,
  forbidOnly: true,
  retries: 0,
  reporter: 'list',
  use: {
    ...devices['Desktop Chrome'],
    baseURL: 'http://127.0.0.1:4173/inlay/',
    trace: 'off',
    locale: 'en-US',
  },
  expect: {
    // The design pictures: a small change of anti-aliasing must not fail the test.
    toHaveScreenshot: { maxDiffPixelRatio: 0.01, animations: 'disabled' },
  },
  webServer: {
    command: 'node ../scripts/site-links.mjs --serve',
    url: 'http://127.0.0.1:4173/inlay/',
    reuseExistingServer: true,
  },
})
