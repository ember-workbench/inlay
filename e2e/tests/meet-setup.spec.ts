// The setup page on the meet page of the built site: "Set up a meeting" on the start screen shows
// the setup page with the interview of the scripted agent and the mode switch, Back goes to the
// start screen, and at the width of a phone the columns stack. The page opens no room here: the test of a room with a relay is in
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
  await expectLine(test(setup.interview, 'inlay-setup-progress'), '0 of 5 answered')
  await expect(test(setup.interview, 'inlay-setup-agent')).toHaveText([
    'What is the name of the meeting?',
  ])
  // The meet page has no library of documents: the form links no document.
  await expect(setup.field('Existing document to link')).toHaveCount(0)
  await expect(setup.form).toBeVisible()
  await expect(setup.livery).toBeVisible()
  // By hand hides the interview, and the agent shows it again.
  await setup.mode('By hand').click()
  await expect(setup.interview).toHaveCount(0)
  await setup.mode('With the agent').click()
  await expect(setup.interview).toBeVisible()
  // Nothing opened a room: the link has no room.
  expect(new URL(page.url()).hash).toBe('')

  await page.getByRole('button', { name: 'Back', exact: true }).click()
  await expect(setup.root).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Start a room' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Set up a meeting' })).toBeVisible()
})

it('the answers to the agent fill the form of the meet page, and a new visit starts again', async ({
  page,
}) => {
  // The agent reads "14 January" as the next 14 January after today.
  await page.clock.setFixedTime(new Date('2026-12-17T15:00:00Z'))
  const setup = await openSetup(page)
  const progress = test(setup.interview, 'inlay-setup-progress')
  await setup.answer('Q1 planning')
  await setup.answer('Thursday 14 January at 10, for 45 minutes. Eastern time.')
  await setup.answer('Review of Q4 numbers, 10 min\nHiring plan, 15\nNext steps')
  await setup.answer('Make a new board for the next steps.')
  await expectLine(progress, '4 of 5 answered')
  await expect(setup.field('Name')).toHaveValue('Q1 planning')
  await expect(setup.field('Date')).toHaveValue('2027-01-14')
  await expect(setup.field('Start')).toHaveValue('10:00')
  await expect(setup.field('Length')).toHaveValue('45')
  await expect
    .poll(() => setup.agenda())
    .toEqual(['Review of Q4 numbers, 10 min', 'Hiring plan, 15 min', 'Next steps, 5 min'])
  await expect.poll(() => setup.documents()).toEqual(['Board Next steps, New'])
  await test(setup.interview, 'inlay-setup-sample', 'acme').click()
  await expectLine(progress, '5 of 5 answered')
  await expect(setup.field('Brand name')).toHaveValue('Acme Legal')

  // Back, then "Set up a meeting" again: a new draft and a new interview.
  await page.getByRole('button', { name: 'Back', exact: true }).click()
  await page.getByRole('button', { name: 'Set up a meeting' }).click()
  await expectLine(progress, '0 of 5 answered')
  await expect(setup.field('Name')).toHaveValue('')
})

it.describe('at the width of a phone', () => {
  it.use({ viewport: { width: 390, height: 844 } })

  it('the setup page of the meet page stacks its columns and does not scroll to the side', async ({
    page,
  }) => {
    const setup = await openSetup(page)
    const regions = ['Interview', 'This meeting', 'Livery', 'What the guest sees', 'The theme file']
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
