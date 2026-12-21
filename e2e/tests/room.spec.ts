// "Open the room": the room shows the title, the time, the agenda with minutes and the documents,
// in the livery of the setup page, and no Inlay brand.
import { expect, test as it } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'
import { computed, expectLine, expectLines, lines, rgb, SetupPage, style, test } from './setup-page'

/** The room below the setup page of the demo. */
const roomOf = (page: Page) => page.getByRole('region', { name: 'The room' })

/** The custom properties of the livery on `element`, as the browser computes them. */
async function livery(element: Locator): Promise<Record<string, string>> {
  const names = ['accent', 'accent-foreground', 'background', 'foreground', 'tile', 'radius']
  const values: Record<string, string> = {}
  for (const name of names) values[name] = await computed(element, `--inlay-meeting-${name}`)
  return values
}

/** Checks that the room shows no Inlay brand: no text, no picture with the name. */
async function expectNoInlayBrand(room: Locator): Promise<void> {
  await expect(room).not.toContainText(/inlay/i)
  await expect(room.getByRole('img', { name: /inlay/i })).toHaveCount(0)
  await expect(room.locator('img[alt*="Inlay" i], svg[aria-label*="Inlay" i]')).toHaveCount(0)
}

it('a meeting set up by hand opens a room with its title, time, agenda, documents and livery', async ({
  page,
}) => {
  const setup = await new SetupPage(page).open()
  await setup.mode('By hand').click()
  await setup.field('Name').fill('Board review')
  await setup.field('Date').fill('2027-03-02')
  await setup.field('Start').fill('14:30')
  await setup.field('Length').selectOption({ label: '60 minutes' })
  await setup.field('Time zone').selectOption({ label: 'Mountain (Denver)' })
  for (const item of ['Minutes of the last meeting', 'Budget', 'Questions']) {
    await setup.field('New agenda item').fill(item)
    await setup.field('New agenda item').press('Enter')
  }
  await setup.field('Kind of the new document').selectOption({ label: 'Slides' })
  await setup.field('Title of the new document').fill('Budget deck')
  await setup.field('Title of the new document').press('Enter')
  await setup.field('Brand name').fill('Acme Legal')
  await setup.field('Paste hex codes').fill('#1e3a5f #fbf8f3')
  await setup.livery.getByRole('button', { name: 'Use these' }).click()
  await setup.field('Video tile').fill('#ece6da')
  await setup.field('Corners').selectOption({ label: 'Round, 14 px' })
  await setup.field('Font').selectOption({ label: 'Georgia, serif' })

  await expect(roomOf(page)).toHaveCount(0)
  await expectLine(test(setup.root, 'inlay-setup-status'), 'Draft')
  await setup.root.getByRole('button', { name: 'Open the room' }).click()
  await expect(setup.root).toHaveAttribute('data-state', 'open')
  await expectLine(test(setup.root, 'inlay-setup-status'), 'Open')

  const room = roomOf(page)
  await expect(room).toBeVisible()
  await expect(room.getByRole('heading', { name: 'Board review' })).toBeVisible()
  await expectLine(test(room, 'inlay-meeting-when'), 'Tuesday 2 March · 2:30 to 3:30 PM Mountain')
  await expectLine(test(room, 'inlay-meeting-brand'), 'Acme Legal')

  // The agenda, with the minutes of each item and the total.
  const agenda = room.getByRole('tabpanel', { name: 'Agenda' })
  await expect(room.getByRole('tab', { name: 'Agenda' })).toHaveAttribute('aria-selected', 'true')
  await expect(agenda).toContainText('3 items · 15 min')
  const items = agenda.getByRole('list', { name: 'Agenda items' }).getByRole('listitem')
  await expect(items).toHaveCount(3)
  await expect
    .poll(() => lines(items))
    .toEqual([
      expect.stringMatching(/^Minutes of the last meeting\b.*\b5 min/),
      expect.stringMatching(/^Budget\b.*\b5 min/),
      expect.stringMatching(/^Questions\b.*\b5 min/),
    ])

  // The documents.
  await room.getByRole('tab', { name: 'Documents' }).click()
  const documents = room
    .getByRole('tabpanel', { name: 'Documents' })
    .getByRole('list', { name: 'Documents in the meeting' })
  await expectLines(test(documents, 'inlay-meeting-document-title'), ['Budget deck'])
  await expect(documents.getByRole('button', { name: 'Present Budget deck' })).toBeVisible()

  // The livery of the setup page, as the browser computes it on the room.
  await expect
    .poll(() => livery(room))
    .toEqual({
      accent: '#1e3a5f',
      'accent-foreground': '#ffffff',
      background: '#fbf8f3',
      foreground: '#172026',
      tile: '#ece6da',
      radius: '14px',
    })
  await expect.poll(() => computed(room, '--inlay-meeting-font')).toMatch(/^Georgia/)
  const header = test(room, 'inlay-meeting-header')
  await expect.poll(() => style(header, 'background-color')).toBe(rgb('#fbf8f3'))
  await expect.poll(() => style(header, 'color')).toBe(rgb('#172026'))
  await expect.poll(() => style(header, 'font-family')).toMatch(/^Georgia/)
  await expect.poll(() => style(room, 'border-radius')).toBe('14px')
  await expectNoInlayBrand(room)
})

it('a meeting from the agent opens a room with the linked documents and the dropped livery', async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date('2026-12-17T15:00:00Z'))
  const setup = await new SetupPage(page).open()
  await setup.answer('Q1 planning')
  await setup.answer('Thursday 14 January at 10, for 45 minutes. Eastern time.')
  await setup.answer(
    'Review of Q4 numbers, 10 min\nHiring plan, 15\nBudget for the Denver office, 15\nNext steps',
  )
  await setup.answer(
    'The Q4 numbers sheet and the hiring plan slides. Make a new board for the Denver options.',
  )
  await test(setup.interview, 'inlay-setup-sample', 'tidewater').click()
  // The check comes before the room.
  await setup.root.getByRole('button', { name: 'Check the meeting' }).click()
  await setup.root.getByRole('button', { name: 'Open the room' }).click()

  const room = roomOf(page)
  await expect(room.getByRole('heading', { name: 'Q1 planning' })).toBeVisible()
  await expectLine(
    test(room, 'inlay-meeting-when'),
    'Thursday 14 January · 10:00 to 10:45 AM Eastern',
  )
  await expectLine(test(room, 'inlay-meeting-brand'), 'Tidewater Clinic')
  const agenda = room.getByRole('tabpanel', { name: 'Agenda' })
  await expect(agenda).toContainText('4 items · 45 min')
  await expect
    .poll(() => lines(agenda.getByRole('list', { name: 'Agenda items' }).getByRole('listitem')))
    .toEqual([
      expect.stringMatching(/^Review of Q4 numbers\b.*\b10 min/),
      expect.stringMatching(/^Hiring plan\b.*\b15 min/),
      expect.stringMatching(/^Budget for the Denver office\b.*\b15 min/),
      expect.stringMatching(/^Next steps\b.*\b5 min/),
    ])
  await room.getByRole('tab', { name: 'Documents' }).click()
  await expectLines(test(room, 'inlay-meeting-document-title'), [
    'Q4 numbers',
    'Hiring plan',
    'Denver office options',
  ])

  await expect
    .poll(() => livery(room))
    .toEqual({
      accent: '#0e7490',
      'accent-foreground': '#ffffff',
      background: '#0b1720',
      foreground: '#e6f1f4',
      tile: '#13242f',
      radius: '14px',
    })
  const header = test(room, 'inlay-meeting-header')
  await expect.poll(() => style(header, 'background-color')).toBe(rgb('#0b1720'))
  await expect.poll(() => style(header, 'color')).toBe(rgb('#e6f1f4'))
  await expectNoInlayBrand(room)
})
