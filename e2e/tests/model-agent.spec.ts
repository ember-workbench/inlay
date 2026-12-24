// The setup agent with a model (ADR 0011), on the story with a fake server: the host types in
// their own words, gives the address of a site, and adds a screenshot. The agent streams its
// reply, and its changes fill the meeting through the functions of the form.
import { expect, test as it } from '@playwright/test'
import type { Page } from '@playwright/test'
import { expectLine, SetupPage, story, test } from './setup-page'

const STORY = story('Inlay/Meeting/Setup, with a model agent')

async function open(page: Page): Promise<SetupPage> {
  await page.goto(STORY)
  const setup = new SetupPage(page)
  await expect(setup.interview).toBeVisible()
  return setup
}

/** A PNG of one colour, made in the page. */
async function png(page: Page, colour: string): Promise<Buffer> {
  const data = await page.evaluate(fill => {
    const canvas = document.createElement('canvas')
    canvas.width = 60
    canvas.height = 30
    const context = canvas.getContext('2d')!
    context.fillStyle = fill
    context.fillRect(0, 0, 60, 30)
    return canvas.toDataURL('image/png').split(',')[1]!
  }, colour)
  return Buffer.from(data, 'base64')
}

it('a free message fills the meeting, and a site gives the livery', async ({ page }) => {
  const setup = await open(page)
  const progress = test(setup.interview, 'inlay-setup-progress')
  const agent = test(setup.interview, 'inlay-setup-agent')
  await expectLine(progress, 'Still needed: the name, the time and the agenda')

  await setup.answer('Q1 planning on Thursday 14 January at 5pm, make it 45 minuters')
  await expect(agent.last()).toHaveText(
    'Q1 planning is on Thursday 14 January at 5 PM for 45 minutes. Do you want brand colours? Give the address of your site.',
  )
  await expectLine(progress, 'Ready to check')
  await expect.poll(() => setup.summaryRows()).toContain('Name Q1 planning')

  await setup.answer('Use the livery of https://www.throughline.run/')
  await expect(agent.last()).toHaveText(
    'I used the blue of the Throughline site as the accent, on a light background.',
  )
  await expect.poll(() => setup.summaryRows()).toContain('Colours Throughline')
  await expect(test(setup.interview, 'inlay-setup-agent-status')).toHaveText('')
})

it('an image from the file picker and an image that is pasted go with the next message', async ({
  page,
}) => {
  const setup = await open(page)
  await setup.root
    .getByLabel('Add an image')
    .setInputFiles({ name: 'logo.png', mimeType: 'image/png', buffer: await png(page, '#6d28d9') })
  const names = test(setup.interview, 'inlay-setup-attachment-name')
  await expect(names).toHaveText(['logo.png'])

  // A paste of an image file in the box adds it too.
  const box = setup.root.getByRole('textbox', { name: 'Message to the agent' })
  const pasted = (await png(page, '#0e7490')).toString('base64')
  await box.evaluate((element, data) => {
    const bytes = Uint8Array.from(atob(data), char => char.charCodeAt(0))
    const transfer = new DataTransfer()
    transfer.items.add(new File([bytes], 'screenshot.png', { type: 'image/png' }))
    element.dispatchEvent(new ClipboardEvent('paste', { clipboardData: transfer, bubbles: true }))
  }, pasted)
  await expect(names).toHaveText(['logo.png', 'screenshot.png'])

  await setup.root.getByRole('button', { name: 'Remove screenshot.png' }).click()
  await expect(names).toHaveText(['logo.png'])

  await setup.answer('Make it look like this')
  await expect(names).toHaveCount(0)
  await expect(test(setup.interview, 'inlay-setup-attached')).toHaveText(['logo.png'])
})
