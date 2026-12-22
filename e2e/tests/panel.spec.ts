// The meeting panel (WI-B4), on its stories with a meeting in memory: the tabs, the chat draft
// and follow. The statechart of the panel is `PanelMachine`.
import { expect, test as it } from '@playwright/test'
import { story, test } from './setup-page'

it('the person moves between the tabs, and the chat says when a message cannot go', async ({
  page,
}) => {
  await page.goto(story('Inlay/Meeting/Panel'))
  const panel = test(page, 'inlay-meeting-panel')
  await expect(panel).toHaveAttribute('data-state', 'chat')
  await panel.getByRole('tab', { name: /^Hands/ }).click()
  await expect(panel).toHaveAttribute('data-state', 'hands')
  await panel.getByRole('tab', { name: /^Chat/ }).click()
  await expect(panel).toHaveAttribute('data-state', 'chat')

  await test(panel, 'inlay-meeting-chat-send').click()
  await expect(test(panel, 'inlay-meeting-chat-problem')).toHaveText(
    'Type a message of no more than 2000 characters.',
  )
  await test(panel, 'inlay-meeting-chat-input').fill('See you at ten.')
  await expect(test(panel, 'inlay-meeting-chat-problem')).toHaveCount(0)
  await test(panel, 'inlay-meeting-chat-send').click()
  await expect(test(panel, 'inlay-meeting-chat-text').last()).toHaveText('See you at ten.')
})

it('Follow opens the document that the host presents', async ({ page }) => {
  await page.goto(story('Inlay/Meeting/Panel/Present'))
  const panel = test(page, 'inlay-meeting-panel')
  await expect(test(page, 'opened')).toHaveText('')
  const follow = panel.getByRole('button', { name: 'Follow the presenter' })
  await follow.click()
  await expect(follow).toHaveAttribute('aria-pressed', 'true')
  await expect(test(page, 'opened')).toHaveText('Sprint board')
  await follow.click()
  await expect(follow).toHaveAttribute('aria-pressed', 'false')
})

it('a web address in the chat is a link, and its preview card opens the same address', async ({
  page,
}) => {
  await page.goto(story('Inlay/Meeting/Panel, chat with links'))
  const panel = test(page, 'inlay-meeting-panel')
  const links = test(panel, 'inlay-meeting-chat-link')
  await expect(links).toHaveText(['https://ember-workbench.dev/jig/', 'www.example.com/notes'])
  await expect(links.first()).toHaveAttribute('href', 'https://ember-workbench.dev/jig/')
  await expect(links.last()).toHaveAttribute('href', 'https://www.example.com/notes')
  for (const link of await links.all()) {
    await expect(link).toHaveAttribute('target', '_blank')
    await expect(link).toHaveAttribute('rel', 'noopener noreferrer')
  }

  // One card: the second address has no preview.
  const card = test(panel, 'inlay-meeting-chat-preview')
  await expect(card).toHaveCount(1)
  await expect(card).toHaveAttribute('href', 'https://ember-workbench.dev/jig/')
  await expect(card).toHaveAttribute('rel', 'noopener noreferrer')
  await expect(test(card, 'inlay-meeting-chat-preview-title')).toHaveText(
    'Jig: stories for Ember components',
  )

  // A new message with an address is a link at once. Markup stays text.
  await test(panel, 'inlay-meeting-chat-input').fill('<b>See</b> https://example.org/a.')
  await test(panel, 'inlay-meeting-chat-send').click()
  await expect(test(panel, 'inlay-meeting-chat-text').last()).toHaveText(
    '<b>See</b> https://example.org/a.',
  )
  await expect(links.last()).toHaveAttribute('href', 'https://example.org/a')
  await expect(links.last()).toHaveText('https://example.org/a')
})
