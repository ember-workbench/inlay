// The setup page on the meet page of the built site: "Set up a meeting" on the start screen shows
// the setup page by hand only, Back goes to the start screen, and at the width of a phone the
// columns stack. The page opens no room here: the test of a room with a relay is in
// docs-app/e2e/meet-setup.spec.ts.
import { expect, test as it } from '@playwright/test'
import type { Page } from '@playwright/test'
import { SetupPage } from './setup-page'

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

it('"Set up a meeting" shows the setup page by hand, and Back goes to the start screen', async ({
  page,
}) => {
  const setup = await openSetup(page)
  await expect(setup.root).toHaveAttribute('data-mode', 'hand')
  await expect(setup.root.getByRole('group', { name: 'How to set up the meeting' })).toHaveCount(0)
  await expect(setup.interview).toHaveCount(0)
  await expect(setup.field('Existing document to link')).toHaveCount(0)
  await expect(setup.form).toBeVisible()
  await expect(setup.livery).toBeVisible()
  // Nothing opened a room: the link has no room.
  expect(new URL(page.url()).hash).toBe('')

  await page.getByRole('button', { name: 'Back', exact: true }).click()
  await expect(setup.root).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Start a room' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Set up a meeting' })).toBeVisible()
})

it.describe('at the width of a phone', () => {
  it.use({ viewport: { width: 390, height: 844 } })

  it('the setup page of the meet page stacks its columns and does not scroll to the side', async ({
    page,
  }) => {
    const setup = await openSetup(page)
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
