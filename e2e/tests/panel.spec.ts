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
