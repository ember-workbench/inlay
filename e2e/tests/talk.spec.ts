// "Talk" on the setup page (ADR 0012), on the story with a fake engine of transcription, a fake
// speaker and a fake agent server: the buttons of the story stand for the person who talks.
import { expect, test as it } from '@playwright/test'
import type { Page } from '@playwright/test'
import { expectLine, SetupPage, story, test } from './setup-page'

const STORY = story('Inlay/Meeting/Setup, talk to the agent')

async function talk(page: Page): Promise<SetupPage> {
  await page.goto(STORY)
  const setup = new SetupPage(page)
  await expect(setup.interview).toBeVisible()
  await setup.root.getByRole('button', { name: 'Talk to the agent' }).click()
  await expect(test(page, 'inlay-setup-voice')).toBeVisible()
  return setup
}

it('the person talks, the agent fills the meeting and answers aloud', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  const setup = await talk(page)
  const activity = test(setup.interview, 'inlay-setup-activity')
  await expect(activity).toHaveText('Listening')
  await expect(test(page, 'inlay-setup-voice-orb')).toHaveAttribute('aria-label', 'Mute')

  await page.locator('[data-test-fake-say="0"]').click()
  await expect(test(setup.interview, 'inlay-setup-hearing')).toBeVisible()
  await expect(activity).toHaveText('Working')
  await expect(activity).toHaveText('Speaking')
  await expect(test(page, 'inlay-setup-voice-orb')).toHaveAttribute('aria-label', 'Mute')
  await expect(test(page, 'inlay-setup-voice-stop')).toHaveText('Skip the rest')
  await expect(test(setup.interview, 'inlay-setup-agent').last()).toContainText('Thursday the 24th')
  // At this width the meeting so far is beside the thread.
  await expectLine(
    test(page, 'inlay-setup-voice-draft'),
    /^The meeting so far Name Throughline weekly/,
  )
  await expect(activity).toHaveText('Listening')

  // "Type instead" goes back to the box.
  await setup.root.getByRole('button', { name: 'Type instead' }).click()
  await expect(test(page, 'inlay-setup-voice')).toHaveCount(0)
  await expect(setup.root.getByRole('textbox', { name: 'Message to the agent' })).toBeVisible()
})

it('the big button mutes and unmutes with a real click', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  await talk(page)
  const orb = test(page, 'inlay-setup-voice-orb')
  await expect(orb).toHaveAttribute('aria-label', 'Mute')
  // A real click: the ring around the button must not take it.
  await orb.click()
  await expect(orb).toHaveAttribute('aria-label', 'Unmute')
  await orb.click()
  await expect(orb).toHaveAttribute('aria-label', 'Mute')
})

it('on a phone, the bar of the voice fits and the page does not scroll to the side', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  const setup = await talk(page)
  await expect(setup.root.getByRole('button', { name: 'Read replies aloud' })).toBeVisible()
  await expect(setup.root.getByRole('button', { name: 'Type instead' })).toBeVisible()
  const bar = await test(page, 'inlay-setup-voice').boundingBox()
  expect(bar!.x + bar!.width).toBeLessThanOrEqual(390)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
  await expect(test(page, 'inlay-setup-voice-draft')).toBeHidden()
})
