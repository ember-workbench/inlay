// A host talks to the scripted agent. The agent reads each message for all the fields that it
// has, asks only for what is missing, and shows the meeting so far. The conversation shows no
// form. "Check the meeting" shows the summary and the preview; "Change it by hand" the form.
import { expect, test as it } from '@playwright/test'
import { computed, expectLine, expectLines, lines, SetupPage, test } from './setup-page'

it('the agent reads the answers, asks only for what is missing, and the host checks the meeting', async ({
  page,
}) => {
  // The agent reads "14 January" as the next 14 January after today.
  await page.clock.setFixedTime(new Date('2026-12-17T15:00:00Z'))
  const setup = await new SetupPage(page).open()
  const progress = test(setup.interview, 'inlay-setup-progress')
  const agent = test(setup.interview, 'inlay-setup-agent')

  await expectLine(progress, 'Still needed: the name, the time and the agenda')
  await expectLines(agent, [
    'Tell me about the meeting, as you would in an email: the name, the time, the agenda and the documents. I ask only for what is missing.',
  ])
  // The conversation shows no form.
  await expect(setup.form).toHaveCount(0)
  await expect(setup.livery).toHaveCount(0)

  // 1. The name, and a day with a typo in the month. The agent asks for the time.
  await setup.answer('Q1 planning on Thursday 14 Janaury')
  await expect(setup.root.getByRole('textbox', { name: 'Message to the agent' })).toHaveValue('')
  await expect.poll(() => setup.summaryRows()).toContain('Name Q1 planning')
  await expect(agent.last()).toHaveText('What time does it start?')
  await expectLine(progress, 'Still needed: the time and the agenda')

  // 2. An answer with no time gets a hint, and the question stays.
  await setup.answer('Soon')
  await expect(agent.last()).toHaveText(
    'I did not find a day or a time. Try: today at 9 pm for an hour, or Thursday 14 January at 10 for 45 minutes.',
  )
  await setup.answer('at 10 for 45 minutes, Eastern time')
  await expect
    .poll(() => setup.summaryRows())
    .toContain('When Thursday, January 14 · 10:00 AM to 10:45 AM Eastern')
  await expectLine(progress, 'Still needed: the agenda')

  // 3. The agenda: one item on each line (Shift and Enter), with minutes or the default 5.
  await setup.answer(
    'Review of Q4 numbers, 10 min\nHiring plan, 15\nBudget for the Denver office, 15\nNext steps',
  )
  await expectLines(test(setup.summary, 'inlay-setup-summary-item'), [
    'Review of Q4 numbers 10 min',
    'Hiring plan 15 min',
    'Budget for the Denver office 15 min',
    'Next steps 5 min',
  ])
  await expectLine(test(setup.summary, 'inlay-setup-summary-fit'), '45 of 45 min · Fits')

  // 4. The documents: two linked from the library, and one new.
  await setup.answer(
    'The Q4 numbers sheet and the hiring plan slides. Make a new board for the Denver options.',
  )
  await expectLines(test(setup.summary, 'inlay-setup-summary-document'), [
    'Sheet: Q4 numbers Linked',
    'Slides: Hiring plan Linked',
    'Board: Denver office options New',
  ])
  await expectLine(progress, 'Ready to check')
  await expect(agent.last()).toHaveText(
    'Do you have brand colours? Drop a logo, paste hex codes, or give the address of your site.',
  )

  // 5. A sample drop: the livery of Tidewater Clinic.
  const tidewater = test(setup.interview, 'inlay-setup-sample', 'tidewater')
  await expect(tidewater).toHaveAttribute('aria-pressed', 'false')
  await tidewater.click()
  await expect(tidewater).toHaveAttribute('aria-pressed', 'true')
  await expectLine(progress, 'Ready to check')
  await expect(agent.last()).toHaveText('The meeting is ready. Check it, then open the room.')
  await expect.poll(() => setup.summaryRows()).toContain('Colours Tidewater Clinic')

  // A change after the interview.
  await setup.answer('make it an hour')
  await expect(agent.last()).toHaveText('I changed the length. Check the meeting when it is right.')
  await expectLine(test(setup.summary, 'inlay-setup-summary-fit'), '45 of 60 min · 15 min free')

  // Check the meeting: the summary and what the guest sees.
  await setup.root.getByRole('button', { name: 'Check the meeting' }).click()
  await expect(setup.root).toHaveAttribute('data-step', 'check')
  await expect(setup.interview).toHaveCount(0)
  await expectLine(
    test(setup.preview, 'inlay-setup-when'),
    'Thursday, January 14 · 10:00 AM to 11:00 AM Eastern',
  )
  await expectLines(test(setup.preview, 'inlay-setup-room-document'), [
    'Q4 numbers Sheet',
    'Hiring plan Slides',
    'Denver office options Board',
  ])
  await expect.poll(() => computed(setup.preview, '--inlay-meeting-accent')).toBe('#0e7490')
  await expectLine(test(setup.preview, 'inlay-setup-brand'), 'Tidewater Clinic')
  await setup.root.getByRole('button', { name: 'Back to the conversation' }).click()
  await expect(setup.interview).toBeVisible()

  // Change it by hand: the form has the answers, and a hand edit works.
  await setup.root.getByRole('button', { name: 'Check the meeting' }).click()
  await setup.root.getByRole('button', { name: 'Change it by hand' }).click()
  await expect(setup.mode('By hand')).toHaveAttribute('aria-pressed', 'true')
  await expect(setup.field('Name')).toHaveValue('Q1 planning')
  await expect(setup.field('Date')).toHaveValue('2027-01-14')
  await expect(setup.field('Start')).toHaveValue('10:00')
  await expect(setup.field('Length')).toHaveValue('60')
  await expect(setup.field('Time zone')).toHaveValue('America/New_York')
  await expect(setup.field('Brand name')).toHaveValue('Tidewater Clinic')
  await expect.poll(() => setup.tokens()).toContain('#0e7490')
  await expect
    .poll(() => lines(test(setup.livery, 'inlay-setup-check')))
    .toContain('Text on accent 5.4:1 passes')
  await expect
    .poll(() => setup.themeFile())
    .toContain('/* livery/tidewater-clinic.css · tenant tidewater-clinic */')
  await setup.field('Name').fill('Q1 planning, revised')
  await expectLine(test(setup.preview, 'inlay-setup-room-title'), 'Q1 planning, revised')
  await setup.form.getByRole('button', { name: 'Remove the agenda item Next steps' }).click()
  await expectLine(test(setup.form, 'inlay-setup-total'), '40 of 60 min')

  // Back to the agent: the conversation shows the draft as it is now.
  await setup.mode('With the agent').click()
  await expect(setup.form).toHaveCount(0)
  await setup.answer('Use #7c2d12 and #0b1720')
  await expect.poll(() => setup.summaryRows()).toContain('Name Q1 planning, revised')
  await expect(test(setup.interview, 'inlay-setup-sample', 'tidewater')).toHaveAttribute(
    'aria-pressed',
    'false',
  )
})
