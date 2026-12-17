// A host answers the scripted agent. The five answers fill the fields of the form, a sample drop
// changes the livery, and a change by hand after that still works.
import { expect, test as it } from '@playwright/test'
import { computed, expectLine, expectLines, lines, SetupPage, test } from './setup-page'

it('the answers to the five questions fill the form, and a hand edit after them works', async ({
  page,
}) => {
  // The agent reads "14 January" as the next 14 January after today.
  await page.clock.setFixedTime(new Date('2026-12-17T15:00:00Z'))
  const setup = await new SetupPage(page).open()
  const progress = test(setup.interview, 'inlay-setup-progress')
  const agent = test(setup.interview, 'inlay-setup-agent')
  const filled = test(setup.interview, 'inlay-setup-filled')

  await expectLine(progress, '0 of 5 answered')
  await expectLines(agent, ['What is the name of the meeting?'])

  // 1. The name.
  await setup.answer('Q1 planning')
  await expect(setup.field('Name')).toHaveValue('Q1 planning')
  await expectLine(progress, '1 of 5 answered')
  await expect(setup.root.getByRole('textbox', { name: 'Answer the agent' })).toHaveValue('')

  // 2. The time. An answer with no time gets a hint, and the question stays.
  await setup.answer('Soon')
  await expect(agent.last()).toHaveText(
    'I did not find a date or a time. Try: Thursday 14 January at 10, for 45 minutes.',
  )
  await expectLine(progress, '1 of 5 answered')
  await setup.answer('Thursday 14 January at 10, for 45 minutes. Eastern time.')
  await expect(setup.field('Date')).toHaveValue('2027-01-14')
  await expect(setup.field('Start')).toHaveValue('10:00')
  await expect(setup.field('Length')).toHaveValue('45')
  await expect(setup.field('Time zone')).toHaveValue('America/New_York')
  await expectLine(
    test(setup.preview, 'inlay-setup-when'),
    'Thursday, January 14 · 10:00 AM to 10:45 AM Eastern',
  )

  // 3. The agenda: one item on each line (Shift and Enter), with minutes or the default 5.
  await setup.answer(
    'Review of Q4 numbers, 10 min\nHiring plan, 15\nBudget for the Denver office, 15\nNext steps',
  )
  await expect
    .poll(() => setup.agenda())
    .toEqual([
      'Review of Q4 numbers, 10 min',
      'Hiring plan, 15 min',
      'Budget for the Denver office, 15 min',
      'Next steps, 5 min',
    ])
  await expectLine(test(setup.form, 'inlay-setup-total'), '45 of 45 min')
  await expectLine(test(setup.form, 'inlay-setup-fit'), 'Fits')

  // 4. The documents: two linked from the library, and one new.
  await setup.answer(
    'The Q4 numbers sheet and the hiring plan slides. Make a new board for the Denver options.',
  )
  await expect
    .poll(() => setup.documents())
    .toEqual([
      'Sheet Q4 numbers, Linked',
      'Slides Hiring plan, Linked',
      'Board Denver office options, New',
    ])
  await expectLines(test(setup.preview, 'inlay-setup-room-document'), [
    'Q4 numbers Sheet',
    'Hiring plan Slides',
    'Denver office options Board',
  ])
  await expectLine(progress, '4 of 5 answered')
  await expectLines(filled, [
    'Filled: Name',
    'Filled: Date, Start, Length, Time zone',
    'Filled: Agenda, 4 items',
    'Filled: Documents, 3 (1 new)',
  ])
  await expect(agent.last()).toHaveText(
    'Do you have brand colours? Drop a logo, paste hex codes, or give the address of your site.',
  )

  // 5. A sample drop: the livery of Tidewater Clinic.
  const tidewater = test(setup.interview, 'inlay-setup-sample', 'tidewater')
  await expect(tidewater).toHaveAttribute('aria-pressed', 'false')
  await tidewater.click()
  await expect(tidewater).toHaveAttribute('aria-pressed', 'true')
  await expectLine(progress, '5 of 5 answered')
  await expect.poll(() => setup.tokens()).toContain('#0e7490')
  await expect(setup.field('Brand name')).toHaveValue('Tidewater Clinic')
  await expect
    .poll(() => lines(test(setup.livery, 'inlay-setup-check')))
    .toContain('Text on accent 5.4:1 passes')
  await expect
    .poll(() => setup.themeFile())
    .toContain('/* livery/tidewater-clinic.css · tenant tidewater-clinic */')
  await expect.poll(() => computed(setup.preview, '--inlay-meeting-accent')).toBe('#0e7490')
  await expectLine(test(setup.preview, 'inlay-setup-brand'), 'Tidewater Clinic')

  // Another drop replaces it.
  await test(setup.interview, 'inlay-setup-sample', 'acme').click()
  await expect(tidewater).toHaveAttribute('aria-pressed', 'false')
  await expect.poll(() => setup.themeFile()).toContain('  --inlay-meeting-font: Georgia, serif;')
  await expect(setup.field('Brand name')).toHaveValue('Acme Legal')

  // Hand edits after the interview: the form, the agenda, the documents and the livery.
  await setup.field('Name').fill('Q1 planning, revised')
  await expectLine(test(setup.preview, 'inlay-setup-room-title'), 'Q1 planning, revised')
  await setup.form.getByRole('button', { name: 'Remove the agenda item Next steps' }).click()
  await expectLine(test(setup.form, 'inlay-setup-total'), '40 of 45 min')
  await expectLine(test(setup.form, 'inlay-setup-fit'), '5 min free')
  await setup.form.getByRole('button', { name: 'Remove the document Hiring plan' }).click()
  await expect
    .poll(() => setup.documents())
    .toEqual(['Sheet Q4 numbers, Linked', 'Board Denver office options, New'])
  await setup.field('Accent').fill('#7c2d12')
  await expect.poll(() => computed(setup.preview, '--inlay-meeting-accent')).toBe('#7c2d12')
  await expect.poll(() => setup.themeFile()).toContain('  --inlay-meeting-accent: #7c2d12;')
  // A change by hand is not the sample any more.
  await expect(test(setup.interview, 'inlay-setup-sample', 'acme')).toHaveAttribute(
    'aria-pressed',
    'false',
  )

  // Hex codes typed as an answer after the interview are a drop too.
  await setup.answer('Use #0e7490 and #0b1720')
  await expect.poll(() => setup.tokens()).toContain('#0e7490')
  await expect(setup.field('Name')).toHaveValue('Q1 planning, revised')
})
