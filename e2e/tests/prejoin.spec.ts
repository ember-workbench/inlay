// The join screen (WI-B2), on its stories with fake devices: the switches, the name and the join.
// The statechart of the screen is `PrejoinMachine`.
import { expect, test as it } from '@playwright/test'
import { story, test } from './setup-page'

it('the person turns the microphone and the camera off, needs a name, and joins', async ({
  page,
}) => {
  await page.goto(story('Inlay/Meeting/Pre-join check'))
  const check = test(page, 'inlay-meeting-prejoin')
  await expect(check).toHaveAttribute('data-state', 'ready')
  const mute = check.getByRole('button', { name: 'Mute microphone' })
  const camera = check.getByRole('button', { name: 'Turn off camera' })
  await mute.click()
  await expect(mute).toHaveAttribute('aria-pressed', 'true')
  await camera.click()
  await expect(camera).toHaveAttribute('aria-pressed', 'true')
  await camera.click()
  await expect(camera).toHaveAttribute('aria-pressed', 'false')

  const name = test(check, 'inlay-meeting-name')
  await name.fill('')
  await test(check, 'inlay-meeting-join').click()
  await expect(test(check, 'inlay-meeting-name-problem')).toHaveText('Type your name.')
  await expect(name).toBeFocused()
  await expect(test(page, 'joined')).toHaveText('')
  await name.fill('Dara Park')
  await expect(test(check, 'inlay-meeting-name-problem')).toHaveCount(0)
  await test(check, 'inlay-meeting-join').click()
  await expect(test(page, 'joined')).toHaveText('Dara Park, microphone off, camera on')
})

it('with no devices, the person asks again, then joins without them', async ({ page }) => {
  await page.goto(story('Inlay/Meeting/Pre-join check, no devices'))
  const check = test(page, 'inlay-meeting-prejoin')
  await expect(check).toHaveAttribute('data-state', 'blocked')
  await expect(test(check, 'inlay-meeting-message')).toHaveText(
    'The browser gives no camera or microphone. You can join without them.',
  )
  await test(check, 'inlay-meeting-ask-again').click()
  await expect(check).toHaveAttribute('data-state', 'blocked')
  await test(check, 'inlay-meeting-name').fill('Ben')
  await test(check, 'inlay-meeting-join').click()
  await expect(test(page, 'joined')).toHaveText('Ben, microphone off, camera off')
})
