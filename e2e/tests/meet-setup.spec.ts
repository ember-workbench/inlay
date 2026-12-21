// The setup page on the meet page of the built site: "Set up a meeting" on the start screen shows
// the setup page with the interview of the scripted agent and the mode switch, a message in the
// box of the start screen is the first answer, Back goes to the start screen, and at the width of
// a phone the page does not scroll to the side. The page opens no room here: the test of a room with a relay is in
// docs-app/e2e/meet-setup.spec.ts.
import { expect, test as it } from '@playwright/test'
import type { Page } from '@playwright/test'
import { expectLine, SetupPage, test } from './setup-page'

/** The meet page of the guide, with no room in its link. */
const MEET = 'guide/meet'

/** Opens the start screen of the meet page, and then the setup page. */
async function openSetup(page: Page): Promise<SetupPage> {
  await page.goto(MEET)
  await page.getByRole('button', { name: 'Set up a meeting' }).click()
  const setup = new SetupPage(page)
  await expect(setup.root).toBeVisible()
  return setup
}

it('"Set up a meeting" shows the interview of the agent, and Back goes to the start screen', async ({
  page,
}) => {
  const setup = await openSetup(page)
  await expect(setup.root).toHaveAttribute('data-mode', 'agent')
  await expect(setup.mode('With the agent')).toHaveAttribute('aria-pressed', 'true')
  await expect(setup.interview).toBeVisible()
  await expectLine(
    test(setup.interview, 'inlay-setup-progress'),
    'Still needed: the name, the time and the agenda',
  )
  await expect(test(setup.interview, 'inlay-setup-agent')).toHaveText([
    'Tell me about the meeting, as you would in an email: the name, the time, the agenda and the documents. I ask only for what is missing.',
  ])
  // The conversation shows no form.
  await expect(setup.form).toHaveCount(0)
  await expect(setup.livery).toHaveCount(0)
  // By hand shows the form and hides the interview. The meet page has no library of documents:
  // the form links no document.
  await setup.mode('By hand').click()
  await expect(setup.interview).toHaveCount(0)
  await expect(setup.form).toBeVisible()
  await expect(setup.livery).toBeVisible()
  await expect(setup.field('Existing document to link')).toHaveCount(0)
  await setup.mode('With the agent').click()
  await expect(setup.interview).toBeVisible()
  // Nothing opened a room: the link has no room.
  expect(new URL(page.url()).hash).toBe('')

  await page.getByRole('button', { name: 'Back', exact: true }).click()
  await expect(setup.root).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Start a room' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Set up a meeting' })).toBeVisible()
})

it('a message on the start screen is the first answer, and a new visit starts again', async ({
  page,
}) => {
  // The agent reads "14 January" as the next 14 January after today.
  await page.clock.setFixedTime(new Date('2026-12-17T15:00:00Z'))
  await page.goto(MEET)
  const box = page.getByRole('textbox', { name: 'Or tell the agent about the meeting' })
  await box.fill(
    'Q1 planning on Thursday 14 January at 10 for 45 minutes. ' +
      'Agenda: review of Q4 numbers 10 min, hiring plan 15, next steps. ' +
      'Make a new board for the next steps.',
  )
  await box.press('Enter')
  const setup = new SetupPage(page)
  await expect(setup.root).toBeVisible()
  const progress = test(setup.interview, 'inlay-setup-progress')
  await expectLine(progress, 'Ready to check')
  await expect
    .poll(() => setup.summaryRows())
    .toEqual([
      'Name Q1 planning',
      'When Thursday, January 14 · 10:00 AM to 10:45 AM Eastern',
      'Agenda Review of Q4 numbers 10 min Hiring plan 15 min Next steps 5 min 30 of 45 min · 15 min free',
      'Documents Board: Next steps New',
      'Colours Meetings',
    ])
  await test(setup.interview, 'inlay-setup-sample', 'acme').click()
  await expectLine(progress, 'Ready to check')
  await expect.poll(() => setup.summaryRows()).toContain('Colours Acme Legal')

  // Back, then "Set up a meeting" again: a new draft and a new interview.
  await page.getByRole('button', { name: 'Back', exact: true }).click()
  await page.getByRole('button', { name: 'Set up a meeting' }).click()
  await expectLine(progress, 'Still needed: the name, the time and the agenda')
  await expect(test(setup.root, 'inlay-setup-summary')).toHaveCount(0)
})

it.describe('at the width of a phone', () => {
  it.use({ viewport: { width: 390, height: 844 } })

  it('the setup page of the meet page stacks its columns and does not scroll to the side', async ({
    page,
  }) => {
    const setup = await openSetup(page)
    await expect(setup.interview).toBeVisible()
    const interview = await setup.interview.boundingBox()
    expect(interview!.x + interview!.width, 'the interview fits in the window').toBeLessThanOrEqual(
      390.5,
    )
    await setup.mode('By hand').click()
    const regions = ['This meeting', 'Livery', 'What the guest sees', 'The theme file']
    let before: { name: string; x: number; y: number; height: number } | undefined
    for (const name of regions) {
      const box = await setup.region(name).boundingBox()
      if (!box) throw new Error(`The region ${name} has no box.`)
      expect(box.x + box.width, `${name} fits in the window`).toBeLessThanOrEqual(390.5)
      if (before) {
        expect(box.y, `${name} is under ${before.name}`).toBeGreaterThanOrEqual(
          before.y + before.height,
        )
        expect(
          Math.abs(box.x - before.x),
          `${name} starts where ${before.name} starts`,
        ).toBeLessThan(1)
      }
      before = { name, ...box }
    }
    // The room of the page scrolls up and down only.
    const side = await page
      .locator('.meet-main')
      .evaluate(element => element.scrollWidth - element.clientWidth)
    expect(side).toBe(0)
    await expect(page.getByRole('button', { name: 'Back', exact: true })).toBeInViewport()
  })
})

it('the microphone of the start screen says so when the browser gives no microphone', async ({
  page,
}) => {
  // The browser of the test refuses the microphone.
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = () =>
      Promise.reject(new DOMException('Permission denied', 'NotAllowedError'))
  })
  await page.goto(MEET)
  const speak = page.getByRole('button', { name: 'Speak' })
  await speak.click()
  await expect(page.getByText('The page cannot use your microphone.')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Speak' })).toBeVisible()
})
