// At the width of a phone (390 px) the columns of the setup page stack, and no part of the page
// goes past the right edge: the page does not scroll to the side.
import { expect, test as it } from '@playwright/test'
import type { Page } from '@playwright/test'
import { SetupPage, story } from './setup-page'

it.use({ viewport: { width: 390, height: 844 } })

/** The elements of `selector` that go past an edge of the window, outside a scroll box. */
function cutOff(page: Page, selector: string): Promise<string[]> {
  return page.evaluate(selector => {
    const width = document.documentElement.clientWidth
    const scrolls = (element: Element) => {
      for (let at = element.parentElement; at; at = at.parentElement) {
        const overflow = getComputedStyle(at).overflowX
        if (overflow === 'auto' || overflow === 'scroll') return true
      }
      return false
    }
    const out: string[] = []
    for (const root of document.querySelectorAll(selector))
      for (const element of [root, ...root.querySelectorAll('*')]) {
        const box = element.getBoundingClientRect()
        if (box.width === 0 || box.height === 0 || scrolls(element)) continue
        if (box.left < -0.5 || box.right > width + 0.5) {
          const text = (element.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 40)
          out.push(
            `${element.tagName.toLowerCase()} ${Math.round(box.left)} to ${Math.round(box.right)}: ${text}`,
          )
        }
      }
    return out
  }, selector)
}

/** The page does not scroll to the side. */
const sideScroll = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)

/** The boxes of `regions`, in order: each one is under the one before it. */
async function expectStacked(setup: SetupPage, regions: string[]): Promise<void> {
  const boxes = []
  for (const name of regions) {
    const box = await setup.region(name).boundingBox()
    expect(box, `the region ${name}`).not.toBeNull()
    boxes.push({ name, ...box! })
  }
  for (const [index, box] of boxes.entries()) {
    expect(box.x + box.width, `${box.name} fits in the window`).toBeLessThanOrEqual(390.5)
    const before = boxes[index - 1]
    if (before) {
      expect(box.y, `${box.name} is under ${before.name}`).toBeGreaterThanOrEqual(
        before.y + before.height,
      )
      expect(
        Math.abs(box.x - before.x),
        `${box.name} starts where ${before.name} starts`,
      ).toBeLessThan(1)
    }
  }
}

/** The regions of the form, by hand. */
const REGIONS = ['This meeting', 'What people see when they open the link', 'Look']

/** The conversation, the check step and the form each fit a phone. */
async function expectEachStepFits(page: Page, setup: SetupPage): Promise<void> {
  await expectStacked(setup, ['Interview'])
  expect(await cutOff(page, '[data-test-inlay-meeting-setup]')).toEqual([])
  expect(await sideScroll(page)).toBe(0)

  await setup.root.getByRole('button', { name: 'Check the meeting' }).click()
  await expectStacked(setup, ['Check the meeting', 'What people see when they open the link'])
  expect(await cutOff(page, '[data-test-inlay-meeting-setup]')).toEqual([])
  expect(await sideScroll(page)).toBe(0)

  await setup.root.getByRole('button', { name: 'Change it by hand' }).click()
  await expectStacked(setup, REGIONS)
  expect(await cutOff(page, '[data-test-inlay-meeting-setup]')).toEqual([])
  expect(await sideScroll(page)).toBe(0)
}

it('the setup page of the demo stacks its columns and fits a phone', async ({ page }) => {
  const setup = await new SetupPage(page).open()
  // The summary of the meeting shows in the conversation too.
  await setup.answer(
    'A long name for a meeting on a phone, Thursday 14 January at 10 for 45 minutes. ' +
      'Agenda: welcome, the budget for the Denver office 20, questions',
  )
  await expect(setup.summary).toBeVisible()
  await expectEachStepFits(page, setup)

  // The room, after "Open the room".
  await setup.root.getByRole('button', { name: 'Open the room' }).click()
  await expect(page.getByRole('region', { name: 'The room' })).toBeVisible()
  expect(await cutOff(page, '[data-test-meeting-setup-room]')).toEqual([])
  expect(await sideScroll(page)).toBe(0)
})

it('the setup story with a full livery fits a phone', async ({ page }) => {
  await page.goto(story('Inlay/Meeting/Setup, Acme Legal'))
  const setup = new SetupPage(page)
  await expect(setup.root).toBeVisible()
  await expectEachStepFits(page, setup)
})
