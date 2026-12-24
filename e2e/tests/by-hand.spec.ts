// A host sets up a meeting by hand, with no agent: the form, the agenda and the documents. The
// preview of the guest and the total of the agenda follow each change.
import { expect, test as it } from '@playwright/test'
import { expectLine, expectLines, lines, SetupPage, test } from './setup-page'

it('the host fills the form by hand and the preview follows', async ({ page }) => {
  const setup = await new SetupPage(page).open()

  await expect(setup.mode('With the agent')).toHaveAttribute('aria-pressed', 'true')
  await expect(setup.interview).toBeVisible()
  await setup.mode('By hand').click()
  await expect(setup.mode('By hand')).toHaveAttribute('aria-pressed', 'true')
  await expect(setup.mode('With the agent')).toHaveAttribute('aria-pressed', 'false')
  await expect(setup.interview).toHaveCount(0)

  // The name.
  await setup.field('Name').pressSequentially('Q1 planning')
  await expect(setup.field('Name')).toHaveValue('Q1 planning')
  await expectLine(test(setup.preview, 'inlay-setup-room-title'), 'Q1 planning')
  await expectLine(test(setup.root, 'inlay-setup-crumb'), 'Q1 planning')
  await expectLine(test(setup.root, 'inlay-setup-tab'), 'Browser tab: Q1 planning · Meetings')

  // The time.
  const when = test(setup.preview, 'inlay-setup-when')
  await expectLine(when, 'Set a date and a start time')
  await setup.field('Date').fill('2027-01-14')
  await setup.field('Start').fill('10:00')
  await expect(setup.field('Length')).toHaveValue('30')
  await expectLine(when, 'Thursday, January 14 · 10:00 AM to 10:30 AM Eastern')
  await setup.field('Length').selectOption({ label: '45 minutes' })
  await setup.field('Time zone').selectOption({ label: 'Pacific (Los Angeles)' })
  await expectLine(when, 'Thursday, January 14 · 10:00 AM to 10:45 AM Pacific')

  // The agenda: Enter in the field adds an item, and so does the button.
  const total = test(setup.form, 'inlay-setup-total')
  const fit = test(setup.form, 'inlay-setup-fit')
  const previewAgenda = test(setup.preview, 'inlay-setup-room-agenda')
  await expectLine(total, '0 of 45 min')
  await expectLine(fit, '45 min free')
  await expectLine(previewAgenda, '0 items · 0 min')
  const item = setup.field('New agenda item')
  await item.fill('Review of Q4 numbers')
  await item.press('Enter')
  await expect(item).toHaveValue('')
  await item.fill('Hiring plan')
  await setup.form.getByRole('button', { name: 'Add, 5 min' }).click()
  await item.fill('Next steps')
  await item.press('Enter')
  await expect
    .poll(() => setup.agenda())
    .toEqual(['Review of Q4 numbers, 5 min', 'Hiring plan, 5 min', 'Next steps, 5 min'])
  await expectLine(total, '15 of 45 min')
  await expectLine(fit, '30 min free')
  await expectLine(previewAgenda, '3 items · 15 min')
  await expectLines(test(setup.preview, 'inlay-setup-room-item'), [
    'Review of Q4 numbers 5 min',
    'Hiring plan 5 min',
    'Next steps 5 min',
  ])

  await setup.form.getByRole('button', { name: 'Remove the agenda item Hiring plan' }).click()
  await expect
    .poll(() => setup.agenda())
    .toEqual(['Review of Q4 numbers, 5 min', 'Next steps, 5 min'])
  await expectLine(total, '10 of 45 min')
  await expectLine(fit, '35 min free')
  await expectLine(previewAgenda, '2 items · 10 min')

  // An empty item is not added.
  await item.fill('   ')
  await item.press('Enter')
  await expect.poll(() => setup.agenda()).toHaveLength(2)

  // A shorter meeting: the total follows the length.
  await setup.field('Length').selectOption({ label: '30 minutes' })
  await expectLine(total, '10 of 30 min')
  await expectLine(fit, '20 min free')

  // The documents: new documents of two kinds, and one removed.
  const previewDocuments = test(setup.preview, 'inlay-setup-room-document')
  await expect(previewDocuments).toHaveCount(0)
  await setup.field('Kind of the new document').selectOption({ label: 'Sheet' })
  await setup.field('Title of the new document').fill('Q4 numbers')
  await setup.form.getByRole('button', { name: 'Add', exact: true }).click()
  await setup.field('Kind of the new document').selectOption({ label: 'Poll' })
  await setup.field('Title of the new document').fill('Where to meet')
  await setup.field('Title of the new document').press('Enter')
  await expect
    .poll(() => setup.documents())
    .toEqual(['Sheet Q4 numbers, New', 'Poll Where to meet, New'])
  await expectLines(previewDocuments, ['Q4 numbers Sheet', 'Where to meet Poll'])
  await expect(setup.preview).toContainText('2 ready to open')

  await setup.form.getByRole('button', { name: 'Remove the document Where to meet' }).click()
  await expect.poll(() => setup.documents()).toEqual(['Sheet Q4 numbers, New'])
  await expectLines(previewDocuments, ['Q4 numbers Sheet'])

  // By hand and back: the interview shows again, with no form, and the draft stays.
  await setup.mode('With the agent').click()
  await expect(setup.interview).toBeVisible()
  await expect(setup.form).toHaveCount(0)
  await setup.root.getByRole('button', { name: 'Check the meeting' }).click()
  await expect.poll(() => setup.summaryRows()).toContain('Name Q1 planning')
  await expect(test(setup.summary, 'inlay-setup-summary-item')).toHaveCount(2)
  await setup.root.getByRole('button', { name: 'Change it by hand' }).click()
  await expect(setup.field('Name')).toHaveValue('Q1 planning')
  await expect.poll(() => setup.agenda()).toHaveLength(2)
})

it('the host links an existing document by hand, and the room has it', async ({ page }) => {
  const setup = await new SetupPage(page).open()
  await setup.mode('By hand').click()
  const link = setup.field('Existing document to link')
  const linkButton = setup.form.getByRole('button', { name: 'Link', exact: true })
  const options = () => lines(test(setup.form, 'inlay-setup-link-option'))

  // The library of the demo: the documents that the meeting can link.
  await expect.poll(options).toEqual(['Sheet: Q4 numbers', 'Slides: Hiring plan'])
  await link.selectOption({ label: 'Slides: Hiring plan' })
  await linkButton.click()
  await expect.poll(() => setup.documents()).toEqual(['Slides Hiring plan, Linked'])
  await expectLines(test(setup.preview, 'inlay-setup-room-document'), ['Hiring plan Slides'])
  // A linked document is not in the list again.
  await expect.poll(options).toEqual(['Sheet: Q4 numbers'])

  // A new document, then the last library document: the link control goes away.
  await setup.field('Title of the new document').fill('Notes')
  await setup.field('Title of the new document').press('Enter')
  await link.selectOption({ label: 'Sheet: Q4 numbers' })
  await linkButton.click()
  await expect
    .poll(() => setup.documents())
    .toEqual(['Slides Hiring plan, Linked', 'Board Notes, New', 'Sheet Q4 numbers, Linked'])
  await expect(link).toHaveCount(0)
  await expect(linkButton).toHaveCount(0)

  // A removed linked document can be linked again.
  await setup.form.getByRole('button', { name: 'Remove the document Hiring plan' }).click()
  await expect.poll(options).toEqual(['Slides: Hiring plan'])

  // The room has the linked documents and the new one.
  await setup.field('Name').fill('Linked documents')
  await setup.root.getByRole('button', { name: 'Open the room' }).click()
  const room = page.getByRole('region', { name: 'The room' })
  await room.getByRole('tab', { name: 'Documents' }).click()
  await expectLines(test(room, 'inlay-meeting-document-title'), ['Notes', 'Q4 numbers'])
})
