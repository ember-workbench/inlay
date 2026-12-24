// The interview as a chat (ADR 0012): on the meet page only the thread scrolls, and the box stays
// at the bottom of the window; while the agent works, the thread shows each step, the heading shows
// "Working", and Stop ends the turn; a reply that comes while the person reads above shows "New
// reply".
import { expect, test as it } from '@playwright/test'
import type { Page } from '@playwright/test'
import { SetupPage, story, test } from './setup-page'

/** What scrolls: the window, and the thread of the interview. */
function scrolls(page: Page) {
  return page.evaluate(() => {
    const thread = document.querySelector('[data-test-inlay-setup-thread]')!
    const box = document.querySelector('[data-test-inlay-setup-composer]')!.getBoundingClientRect()
    return {
      window: document.documentElement.scrollHeight - innerHeight,
      thread: thread.scrollHeight - thread.clientHeight,
      boxInView: box.top >= 0 && box.bottom <= innerHeight,
    }
  })
}

for (const [name, viewport] of [
  ['a tablet', { width: 1024, height: 768 }],
  ['a phone', { width: 390, height: 844 }],
] as const) {
  it(`on ${name}, only the thread scrolls and the box stays in view`, async ({ page }) => {
    await page.setViewportSize(viewport)
    await page.goto('guide/meet')
    await page.getByRole('button', { name: 'Set up a meeting' }).click()
    const setup = new SetupPage(page)
    for (const text of [
      'Throughline weekly',
      'Thursday at 10 for 45 minutes',
      'Agenda: wins 10, launch plan 20, questions 15',
      'No documents',
    ]) {
      await setup.answer(text)
    }
    await expect.poll(async () => (await scrolls(page)).thread).toBeGreaterThan(0)
    const now = await scrolls(page)
    expect(now.window).toBeLessThanOrEqual(0)
    expect(now.boxInView).toBe(true)
    // The newest reply is in view.
    const thread = await test(page, 'inlay-setup-thread').boundingBox()
    const last = await test(page, 'inlay-setup-agent').last().boundingBox()
    expect(last!.y + last!.height).toBeLessThanOrEqual(thread!.y + thread!.height + 1)
  })
}

async function openModel(page: Page): Promise<SetupPage> {
  await page.goto(story('Inlay/Meeting/Setup, with a model agent'))
  const setup = new SetupPage(page)
  await expect(setup.interview).toBeVisible()
  await setup.answer('Q1 planning on Thursday 14 January at 5pm for 45 minutes')
  await expect(test(setup.interview, 'inlay-setup-agent')).toHaveCount(2)
  return setup
}

it('while the agent works, the thread shows its steps and Stop ends the turn', async ({ page }) => {
  const setup = await openModel(page)
  await setup.answer('Use the livery of throughline.run')
  const step = test(setup.interview, 'inlay-setup-step')
  await expect(step).toHaveText(['Reading www.throughline.run'])
  await expect(step).toHaveAttribute('data-done', 'false')
  await expect(test(setup.interview, 'inlay-setup-activity')).toHaveText('Working')
  await expect(test(setup.interview, 'inlay-setup-agent-status')).toHaveText(
    'Reading www.throughline.run',
  )
  await test(setup.interview, 'inlay-setup-stop').click()
  await expect(test(setup.interview, 'inlay-setup-agent').last()).toHaveText('Stopped.')
  await expect(step).toHaveAttribute('data-done', 'true')
  await expect(test(setup.interview, 'inlay-setup-activity')).toHaveCount(0)
  await expect(setup.root.getByRole('button', { name: 'Send' })).toBeVisible()
})

it('a reply that comes while the person reads above shows "New reply"', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 640 })
  const setup = await openModel(page)
  await setup.answer('Use the livery of throughline.run')
  await expect(test(setup.interview, 'inlay-setup-step')).toHaveCount(1)
  const thread = test(page, 'inlay-setup-thread')
  await thread.evaluate(element => element.scrollTo({ top: 0 }))
  const chip = test(setup.interview, 'inlay-setup-new-reply')
  await expect(chip).toBeVisible()
  await chip.click()
  await expect(chip).toHaveCount(0)
  await expect(test(setup.interview, 'inlay-setup-agent').last()).toBeInViewport()
})
