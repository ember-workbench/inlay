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

/** Records each state of the voice, so a test can see that a state never came. */
async function recordVoice(page: Page): Promise<() => Promise<string[]>> {
  await page.evaluate(() => {
    const seen: string[] = []
    ;(window as unknown as { voiceStates: string[] }).voiceStates = seen
    const root = document.querySelector('[data-test-inlay-meeting-setup]')!
    const note = () => {
      const state = root.getAttribute('data-voice') ?? 'none'
      if (seen.at(-1) !== state) seen.push(state)
    }
    note()
    new MutationObserver(note).observe(root, { attributes: true, attributeFilter: ['data-voice'] })
  })
  return () => page.evaluate(() => (window as unknown as { voiceStates: string[] }).voiceStates)
}

it('Stop ends the voice of the agent, and the page listens again', async ({ page }) => {
  const setup = await talk(page)
  const activity = test(setup.interview, 'inlay-setup-activity')
  await page.locator('[data-test-fake-say="0"]').click()
  await expect(activity).toHaveText('Speaking')
  await test(page, 'inlay-setup-voice-stop').click()
  await expect(activity).toHaveText('Listening')
  await expect(test(setup.interview, 'inlay-setup-agent').last()).toContainText('Thursday the 24th')
  await expect(test(page, 'inlay-setup-voice-orb')).toHaveAttribute('aria-label', 'Mute')
})

it('the big button mutes the conversation while the agent speaks', async ({ page }) => {
  const setup = await talk(page)
  const activity = test(setup.interview, 'inlay-setup-activity')
  const orb = test(page, 'inlay-setup-voice-orb')
  await page.locator('[data-test-fake-say="0"]').click()
  await expect(activity).toHaveText('Speaking')
  await orb.click()
  // The agent stops at once, and the page hears nothing.
  await expect(activity).toHaveText('Muted')
  await expect(orb).toHaveAttribute('aria-label', 'Unmute')
  await page.locator('[data-test-fake-say="1"]').click()
  await expect(test(setup.interview, 'inlay-setup-hearing')).toHaveCount(0)
  await expect(activity).toHaveText('Muted')
  // Unmute: the page hears the person again.
  await orb.click()
  await expect(activity).toHaveText('Listening')
  await page.locator('[data-test-fake-say="1"]').click()
  await expect(activity).toHaveText('Working')
})

it('the big button mutes while the agent works, so the agent does not speak its reply', async ({
  page,
}) => {
  const setup = await talk(page)
  const activity = test(setup.interview, 'inlay-setup-activity')
  const states = await recordVoice(page)
  await page.locator('[data-test-fake-say="0"]').click()
  await expect(activity).toHaveText('Working')
  await test(page, 'inlay-setup-voice-orb').click()
  await expect(test(setup.interview, 'inlay-setup-agent').last()).toContainText('Thursday the 24th')
  await expect(activity).toHaveText('Muted')
  expect(await states()).not.toContain('speaking')
})

it('with Read replies aloud off, the agent answers in text only', async ({ page }) => {
  const setup = await talk(page)
  const activity = test(setup.interview, 'inlay-setup-activity')
  const states = await recordVoice(page)
  await setup.root.getByRole('button', { name: 'Read replies aloud' }).click()
  await page.locator('[data-test-fake-say="0"]').click()
  await expect(activity).toHaveText('Working')
  await expect(test(setup.interview, 'inlay-setup-agent').last()).toContainText('Thursday the 24th')
  await expect(activity).toHaveText('Listening')
  expect(await states()).not.toContain('speaking')
})

it('Check the meeting stops Talk, and Back offers Talk again', async ({ page }) => {
  const setup = await talk(page)
  await setup.root.getByRole('button', { name: 'Check the meeting' }).click()
  await expect(test(page, 'inlay-setup-voice')).toHaveCount(0)
  await expect(setup.root).toHaveAttribute('data-voice', 'off')
  await setup.root.getByRole('button', { name: 'Back to the conversation' }).click()
  await expect(setup.root.getByRole('button', { name: 'Talk to the agent' })).toBeVisible()
})

it('By hand stops Talk', async ({ page }) => {
  const setup = await talk(page)
  await setup.root.getByRole('button', { name: 'By hand' }).click()
  await expect(setup.root).toHaveAttribute('data-mode', 'hand')
  await expect(setup.root).toHaveAttribute('data-voice', 'off')
  await expect(test(page, 'inlay-setup-voice')).toHaveCount(0)
  await setup.root.getByRole('button', { name: 'With the agent' }).click()
  await expect(setup.root.getByRole('button', { name: 'Talk to the agent' })).toBeVisible()
})

it('with no microphone, the page says why and the person types', async ({ page }) => {
  await page.goto(story('Inlay/Meeting/Setup, talk with no microphone'))
  const setup = new SetupPage(page)
  await expect(setup.interview).toBeVisible()
  await setup.root.getByRole('button', { name: 'Talk to the agent' }).click()
  await expect(test(page, 'inlay-setup-voice-error')).toHaveText(
    'The page cannot use your microphone. Allow it in the browser, or type instead.',
  )
  await expect(setup.root).toHaveAttribute('data-voice', 'failed')
  await expect(setup.root.getByRole('textbox', { name: 'Message to the agent' })).toBeVisible()
})

it('Open the room says so when the room did not open, and opens it at the next click', async ({
  page,
}) => {
  await page.goto(story('Inlay/Meeting/Setup, the room opens at the second try'))
  const setup = new SetupPage(page)
  await expect(setup.root).toBeVisible()
  // The check comes before the room.
  await test(page, 'inlay-setup-review').click()
  const open = test(page, 'inlay-setup-open')
  await open.click()
  await expect(test(page, 'inlay-setup-open-error')).toHaveText('The room did not open. Try again.')
  await expect(setup.root).toHaveAttribute('data-state', 'failed')
  await open.click()
  await expect(setup.root).toHaveAttribute('data-state', 'open')
  await expect(test(page, 'inlay-setup-open-error')).toHaveCount(0)
  await expect(test(page, 'inlay-setup-status')).toHaveText('Open')
})
