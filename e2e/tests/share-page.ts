// The meeting of the share tests (share.spec.ts and screenshots.spec.ts): the meeting of the
// design (canvas "Meet: fixes, share links and invites"), set up by hand on the meet page of the
// built site, with the relay in memory (docs-app/e2e/relay.ts).
import { expect } from '@playwright/test'
import type { Page, Request } from '@playwright/test'
import { SITE_PORT } from '../site-port'
import { SetupPage } from './setup-page'

/** The relay in memory of the tests (playwright.config.ts). */
export const RELAY = `ws://localhost:${process.env['E2E_RELAY_PORT'] ?? 5186}`

/** The meet page of the guide on the relay in memory. A dev relay must have a local origin. */
export const MEET = `http://localhost:${SITE_PORT}/inlay/guide/meet?relay=${encodeURIComponent(RELAY)}`

/** The code that the stub of the relay gives, so the pictures do not change from run to run. */
export const CODE = 'kqz-mwtr-pfa'

/**
 * Sets up the meeting of the design by hand and opens its room. The code of the link comes from
 * a stub of `/api/codes`; the documents and the call use the relay in memory. Gives the request
 * of the code, with the card and its picture.
 */
export async function openDesignMeeting(page: Page): Promise<{ codeRequest: () => Request }> {
  // Monday 21 December 2026 is the next day: the setup page refuses a time in the past.
  await page.clock.setFixedTime(new Date('2026-12-20T18:00:00Z'))
  let codeRequest: Request | undefined
  await page.route('**/api/codes', async route => {
    codeRequest = route.request()
    await route.fulfill({
      status: 200,
      headers: { 'access-control-allow-origin': '*', 'content-type': 'application/json' },
      body: JSON.stringify({ code: CODE }),
    })
  })
  await page.goto(MEET)
  await page.getByRole('button', { name: 'Set up a meeting' }).click()
  const setup = new SetupPage(page)
  await expect(setup.root).toBeVisible()
  await setup.mode('By hand').click()
  await setup.field('Name').fill('Throughline with Tina and Devin')
  await setup.field('Date').fill('2026-12-21')
  await setup.field('Start').fill('10:00')
  await setup.field('Length').selectOption({ label: '45 minutes' })
  await setup.field('Time zone').selectOption({ label: 'Pacific (Los Angeles)' })
  const item = setup.field('New agenda item')
  for (const title of ['Recap', 'The new start screen', 'Questions']) {
    await item.fill(title)
    await item.press('Enter')
  }
  await setup.field('Brand name').fill('throughline')
  await setup.field('Paste hex codes').fill('#0c1a3c, #f4f1ea')
  await setup.livery.getByRole('button', { name: 'Use these' }).click()
  await setup.field('Text').fill('#0c1a3c')
  await setup.root.getByRole('button', { name: 'Open the room' }).first().click()
  await expect(page.locator('[data-test-meet-share-sheet]')).toBeVisible()
  // The sheet shows the link with no `https://`, so its code shows; Copy gives the whole link.
  await expect(page.locator('[data-test-meet-share-link]')).toHaveValue(
    `meet.inlay.ember-workbench.dev/${CODE}`,
  )
  return {
    codeRequest: () => {
      if (!codeRequest) throw new Error('The page asked the relay for no code.')
      return codeRequest
    },
  }
}
