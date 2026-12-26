// FR-B5: each control of the setup page works with the keyboard and has a name for a screen
// reader. The test finds the controls by role, reads each name from the accessibility tree of the
// browser, and walks the page with the Tab key.
import { expect, test as it } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'
import { expectLine, SetupPage, test } from './setup-page'

/** The elements that the Tab key can reach, in the order of the page. */
const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), ' +
  'select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

/** Each visible control of `scope`. Each gets a number in `data-e2e-control`. */
async function controls(scope: Locator): Promise<Locator[]> {
  const all = scope.locator(FOCUSABLE)
  const visible: Locator[] = []
  for (const control of await all.all()) if (await control.isVisible()) visible.push(control)
  for (const [index, control] of visible.entries())
    await control.evaluate(
      (element, n) => element.setAttribute('data-e2e-control', String(n)),
      index,
    )
  return visible
}

/** The role and the accessible name of `control`, from the accessibility tree. */
async function roleAndName(control: Locator): Promise<{ role: string; name: string }> {
  const snapshot = await control.ariaSnapshot()
  const match = /^- ([a-z]+)(?: "((?:[^"\\]|\\.)*)")?/u.exec(snapshot)
  return { role: match?.[1] ?? '', name: match?.[2] ?? '' }
}

/** Presses Tab from the top of the page, and gives the controls that took the focus, in order. */
async function tabThrough(page: Page, count: number): Promise<number[]> {
  await page.locator('h1').first().click()
  const reached: number[] = []
  for (let step = 0; step < 400 && reached.length < count; step++) {
    await page.keyboard.press('Tab')
    const n = await page.evaluate(() => document.activeElement?.getAttribute('data-e2e-control'))
    if (n !== null && n !== undefined && !reached.includes(Number(n))) reached.push(Number(n))
  }
  return reached
}

async function checkNamesAndFocus(page: Page, setup: SetupPage): Promise<string[]> {
  const found = await controls(setup.root)
  const described: string[] = []
  for (const control of found) {
    const { role, name } = await roleAndName(control)
    const html = await control.evaluate(element => element.outerHTML.slice(0, 120))
    expect(role, `a role for ${html}`).not.toBe('')
    expect(name.trim(), `a name for ${role} ${html}`).not.toBe('')
    described.push(`${role} ${name}`)
  }
  const reached = await tabThrough(page, found.length)
  const missed = found
    .map((_, index) => index)
    .filter(index => !reached.includes(index))
    .map(index => described[index])
    // The arrow of the time zones is for a pointer. The field opens the list with a key (below).
    .filter(name => name !== 'button Show the time zones')
  expect(missed, 'controls that the Tab key does not reach').toEqual([])
  return described
}

it('each control of the setup page has a name and the Tab key reaches it', async ({ page }) => {
  const setup = await new SetupPage(page).open()
  // The conversation: the mode switch, the main action of the bar and the box.
  await setup.answer('Q1 planning')
  const withAgent = await checkNamesAndFocus(page, setup)
  for (const control of [
    'button With the agent',
    'button By hand',
    'button Check the meeting',
    'textbox Message to the agent',
    'button Send',
  ])
    expect(withAgent).toContain(control)
  // The sample drops are buttons with the name of the drop.
  await setup.answer('Thursday 14 January at 10, for 45 minutes.')
  await setup.answer('Budget, 10')
  await setup.answer('Make a new poll for the date')
  const drops = await checkNamesAndFocus(page, setup)
  expect(drops).toEqual(
    expect.arrayContaining([
      expect.stringMatching(/^button .*Acme Legal/),
      expect.stringMatching(/^button .*Tidewater Clinic/),
      expect.stringMatching(/^button .*No colours/),
    ]),
  )

  // The check step.
  await setup.root.getByRole('button', { name: 'Check the meeting' }).click()
  const check = await checkNamesAndFocus(page, setup)
  for (const control of [
    'button Open the room',
    'button Back to the conversation',
    'button Change it by hand',
  ])
    expect(check).toContain(control)

  // The form. A drop and an item, so that the list of colours and the remove buttons show too.
  await setup.mode('By hand').click()
  await setup.field('Title of the new document').fill('Budget deck')
  await setup.field('Title of the new document').press('Enter')
  await setup.openLook()
  const byHand = await checkNamesAndFocus(page, setup)
  for (const control of [
    'textbox Name',
    'textbox Date',
    'textbox Start',
    'combobox Length',
    'combobox Time zone',
    'textbox New agenda item',
    'button Add the agenda item',
    'button Remove the agenda item Budget',
    'combobox Kind of the new document',
    'textbox Title of the new document',
    'button Remove the document Budget deck',
    'textbox Brand name',
    'button Paste hex codes',
    'textbox Hex codes',
    'button Use these',
    'textbox Accent',
    'textbox Text on accent',
    'textbox Background',
    'textbox Text',
    'textbox Video tile',
    'combobox Corners',
    'combobox Font',
    'button Reset to the default',
  ])
    expect(byHand).toContain(control)

  // The keyboard opens the list of the time zones from its field, and closes it.
  const zone = setup.root.getByRole('combobox', { name: 'Time zone', exact: true })
  await zone.focus()
  await page.keyboard.press('ArrowDown')
  await expect(zone).toHaveAttribute('aria-expanded', 'true')
  await expect(page.getByRole('listbox', { name: 'Time zone' })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(zone).toHaveAttribute('aria-expanded', 'false')
})

it('the host sets up and opens a meeting with the keyboard only', async ({ page }) => {
  const setup = await new SetupPage(page).open()
  const by = setup.mode('By hand')
  await by.focus()
  await page.keyboard.press('Enter')
  await expect(by).toHaveAttribute('aria-pressed', 'true')

  await setup.field('Name').focus()
  await page.keyboard.type('Keyboard meeting')
  await page.keyboard.press('Tab')
  await expect(setup.field('Date')).toBeFocused()
  // Chrome on macOS takes the order of the parts of a date field (month, day, year) from the
  // region of the computer, not from the locale of the browser. So the test sets the date as a
  // value, the same on each computer. The Tab key still goes through the field.
  await setup.field('Date').fill('2027-03-02')
  await page.keyboard.press('Tab')
  while (!(await setup.field('Start').evaluate(element => element === document.activeElement)))
    await page.keyboard.press('Tab')
  await page.keyboard.type('0930AM')
  await expect(setup.field('Date')).toHaveValue('2027-03-02')
  await expect(setup.field('Start')).toHaveValue('09:30')

  // On macOS an arrow key opens the list of a select. Type-ahead selects an option on each platform.
  await setup.field('Length').focus()
  await page.keyboard.type('45')
  await expect(setup.field('Length')).toHaveValue('45')

  await setup.field('New agenda item').focus()
  await page.keyboard.type('Welcome')
  await page.keyboard.press('Enter')
  await page.keyboard.press('Tab')
  await expect(setup.form.getByRole('button', { name: 'Add the agenda item' })).toBeFocused()
  await expectLine(test(setup.form, 'inlay-setup-total'), '5 of 45 min planned')
  const remove = setup.form.getByRole('button', { name: 'Remove the agenda item Welcome' })
  await remove.focus()
  await page.keyboard.press('Space')
  await expectLine(test(setup.form, 'inlay-setup-total'), '0 of 45 min planned')

  // The look is closed until the host changes it. The corners are in "More choices".
  const look = setup.root.getByRole('button', { name: 'Change the look' })
  await look.focus()
  await page.keyboard.press('Enter')
  await setup.root.locator('summary', { hasText: 'More choices' }).focus()
  await page.keyboard.press('Enter')
  await setup.field('Corners').focus()
  await page.keyboard.type('Slight')
  await expect(setup.field('Corners')).toHaveValue('3px')
  await setup.root.getByRole('button', { name: 'Paste hex codes' }).focus()
  await page.keyboard.press('Enter')
  await setup.field('Hex codes').focus()
  await page.keyboard.type('#0e7490 #0b1720')
  await page.keyboard.press('Enter')
  await expect.poll(() => setup.tokens()).toContain('#0e7490')

  const open = setup.root.getByRole('button', { name: 'Open the room' })
  await open.focus()
  await page.keyboard.press('Enter')
  await expect(setup.root).toHaveAttribute('data-state', 'open')
  const room = page.getByRole('region', { name: 'The room' })
  await expect(room.getByRole('heading', { name: 'Keyboard meeting' })).toBeVisible()
  // The tabs of the room work with the arrow keys.
  await room.getByRole('tab', { name: 'Agenda' }).focus()
  await page.keyboard.press('ArrowRight')
  await expect(room.getByRole('tab', { name: 'Documents' })).toBeFocused()
})
