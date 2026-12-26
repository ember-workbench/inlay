// "Present a document on the stage" (docs/design/meet-present): three people in a real call on
// the meet page. While a person presents, the others watch, and only the presenter can change
// the document.
import { expect, test as it } from '@playwright/test'
import {
  control,
  meeting,
  menuRow,
  mode,
  present,
  presenterBar,
  stage,
  tiles,
} from './present-page'
import { expectLine, test } from './setup-page'

it.describe.configure({ timeout: 90_000 })

const shown = '[data-test-meet-stage][data-state="shown"]'
const layout = '[data-test-meet-layout]'

it('criteria 3, 5, 6 and 17: the others are on the stage, and see the slide and the changes of the presenter', async ({
  browser,
}) => {
  const { ana, ben, chidi } = await meeting(browser)
  await present(ana, 'Slides')
  await expectLine(test(ana, 'meet-presenter-text'), 'Ben and Chidi see this')
  for (const page of [ben, chidi]) {
    await expect(page.locator(shown)).toBeVisible()
    await expectLine(test(page, 'meet-stage-title'), 'Ana is presenting Slides.')
    await expectLine(test(page, 'meet-stage-place'), 'Slide 1 of 3.')
    await expect(page.getByRole('tab', { name: 'Board' })).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'New slide' })).toHaveCount(0)
    for (const name of ['Grid', 'Stage', 'Workspace']) await expect(mode(page, name)).toHaveCount(0)
    // The tile of the presenter has the mark, for each person.
    await expect(
      page.locator('[data-test-inlay-meeting-tile][data-presenting="true"]'),
    ).toHaveAttribute('aria-label', 'Ana Lima')
  }
  await expect(
    ana.locator('[data-test-inlay-meeting-tile][data-presenting="true"]'),
  ).toHaveAttribute('aria-label', /^You/u)
  // Ana opens slide 2.
  await ana.getByRole('button', { name: 'Plan', exact: true }).click()
  await expectLine(test(ben, 'meet-stage-place'), 'Slide 2 of 3.')
  await expect(ben.getByRole('textbox', { name: 'Slide title' })).toHaveValue('Plan')
  await expect(chidi.getByRole('textbox', { name: 'Slide title' })).toHaveValue('Plan')
  // Ana changes the title and the text of the slide.
  await ana.getByRole('textbox', { name: 'Slide title' }).fill('The plan of Ana')
  await expect(ben.getByRole('textbox', { name: 'Slide title' })).toHaveValue('The plan of Ana')
  const text = ana.getByRole('textbox', { name: 'Slide of Ana Lima' })
  await text.click()
  await ana.keyboard.press('Control+End')
  await ana.keyboard.type(' Typed by the presenter.')
  await expect(ben.locator('[data-test-meet-stage-document]')).toContainText(
    'Typed by the presenter.',
  )
  // The pointer of the presenter shows with the first name.
  const box = await ana.locator('.demo-slide').boundingBox()
  if (!box) throw new Error('Ana has no slide.')
  await ana.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await expectLine(test(ben, 'meet-stage-pointer'), 'Ana')
})

it('criterion 4: a person on the stage cannot change the document', async ({ browser }) => {
  const { ana, ben } = await meeting(browser)
  await present(ana, 'Slides')
  await expect(ben.locator(shown)).toBeVisible()
  const title = ben.getByRole('textbox', { name: 'Slide title' })
  await expect(title).toHaveValue('Intro')
  await expect(title).not.toBeEditable()
  await title.click()
  await ben.keyboard.type('Ben was here')
  const text = ben.getByRole('textbox', { name: 'Slide of Ben Okafor' })
  await expect(text).toHaveAttribute('contenteditable', 'false')
  await text.click()
  await ben.keyboard.type('Ben was here')
  await ben.keyboard.press('Backspace')
  await expect(title).toHaveValue('Intro')
  await expect(ana.getByRole('textbox', { name: 'Slide title' })).toHaveValue('Intro')
  await expect(ana.locator('[data-test-meet-document]')).not.toContainText('Ben was here')
  await expect(ana.locator('[data-test-meet-document]')).toContainText(
    'Two people edit this deck at the same time.',
  )
})

it('criteria 7 and 8: a second tab of the presenter keeps the stage, and "Present this document" changes it', async ({
  browser,
}) => {
  const { ana, ben } = await meeting(browser)
  await present(ana, 'Slides')
  await expect(ben.locator(shown)).toBeVisible()
  await ana.getByRole('tab', { name: 'Board' }).click()
  await expectLine(test(ana, 'meet-presenter-text'), 'Ben and Chidi see Slides')
  await expect(presenterBar(ana).getByRole('button')).toHaveText([
    'Present Board',
    'Stop presenting',
  ])
  await expectLine(test(ben, 'meet-stage-title'), 'Ana is presenting Slides.')
  await expect(test(ben, 'meet-stage-document')).toHaveAttribute('data-kind', 'slides')
  await test(ana, 'meet-present-this').click()
  await expectLine(test(ben, 'meet-stage-title'), 'Ana is presenting Board.')
  await expect(test(ben, 'meet-stage-document')).toHaveAttribute('data-kind', 'board')
  // A board on the stage is read-only with no tools, and not inert: a screen reader reads it.
  await expect(test(ben, 'meet-stage-document').locator('[inert]')).toHaveCount(0)
  await expect(
    test(ben, 'meet-stage-document').getByRole('heading', { name: 'To do' }),
  ).toBeVisible()
  await expect(ben.getByRole('button', { name: 'New card' })).toBeHidden()
})

it('criterion 9: the end puts back the mode and the open document of each person', async ({
  browser,
}) => {
  const { ana, ben, chidi } = await meeting(browser)
  // Ben is in the grid mode. Chidi is in the workspace with the Board document.
  await expect(ben.locator(layout)).toHaveAttribute('data-state', 'grid')
  await mode(chidi, 'Workspace').click()
  await chidi.getByRole('tab', { name: 'Board' }).click()
  await expect(test(chidi, 'meet-document')).toHaveAttribute('data-kind', 'board')
  await present(ana, 'Slides')
  for (const page of [ben, chidi]) {
    await expect(page.locator(shown)).toBeVisible()
    await expect(page.locator(layout)).toHaveAttribute('data-state', 'workspace')
  }
  await presenterBar(ana).getByRole('button', { name: 'Stop presenting' }).click()
  for (const page of [ben, chidi]) await expect(stage(page)).toHaveCount(0)
  await expect(ben.locator(layout)).toHaveAttribute('data-state', 'grid')
  await expectLine(test(ben, 'meet-announce'), 'Ana Lima stopped presenting.')
  await expect(chidi.locator(layout)).toHaveAttribute('data-state', 'workspace')
  await expect(test(chidi, 'meet-document')).toHaveAttribute('data-kind', 'board')
  await expect(mode(ben, 'Stage')).toBeVisible()
})

it('criteria 10 and 11: a person takes the presentation over, after the question', async ({
  browser,
}) => {
  const { ana, ben, chidi } = await meeting(browser)
  await present(ana, 'Slides')
  await expect(ben.locator(shown)).toBeVisible()
  await present(ben, 'Board')
  const question = test(ben, 'meet-take-over')
  await expectLine(test(ben, 'meet-take-over-title'), 'Ana Lima presents now')
  await expectLine(
    test(ben, 'meet-take-over-text'),
    'If you present Board, the presentation of Ana stops. Each person then sees Board.',
  )
  await question.getByRole('button', { name: 'Cancel' }).click()
  await expect(question).toHaveCount(0)
  await expect(ben.locator(shown)).toBeVisible()
  await expect(presenterBar(ana)).toBeVisible()
  // The question shows, and Ana stops: the question closes.
  await present(ben, 'Board')
  await expect(question).toBeVisible()
  await presenterBar(ana).getByRole('button', { name: 'Stop presenting' }).click()
  await expect(question).toHaveCount(0)
  await expect(stage(ben)).toHaveCount(0)
  // Ana presents again, and Ben takes over.
  await present(ana, 'Slides')
  await expect(ben.locator(shown)).toBeVisible()
  await present(ben, 'Board')
  await test(ben, 'meet-take-over-confirm').click()
  await expectLine(test(ben, 'meet-presenter-text'), 'Ana and Chidi see this')
  await expect(test(ben, 'meet-document')).toHaveAttribute('data-kind', 'board')
  for (const page of [ana, chidi]) {
    await expectLine(test(page, 'meet-stage-title'), 'Ben is presenting Board.')
    await expect(test(page, 'meet-stage-document')).toHaveAttribute('data-kind', 'board')
  }
  await expect(presenterBar(ana)).toHaveCount(0)
})

it('criterion 12: the presenter leaves the call, or the browser of the presenter closes', async ({
  browser,
}) => {
  const { ana, ben, chidi } = await meeting(browser)
  await present(ana, 'Slides')
  await expect(ben.locator(shown)).toBeVisible()
  await control(ana, 'Leave').click()
  for (const page of [ben, chidi]) await expect(stage(page)).toHaveCount(0)
  await expect(tiles(ben)).toHaveCount(2, { timeout: 20_000 })
  // No presentation is in the meeting: the Present menu of Ben has no "Stop presenting", and a
  // choice starts a presentation with no question.
  await present(ben, 'Slides')
  await expect(presenterBar(ben)).toBeVisible()
  await expect(chidi.locator(shown)).toBeVisible()
  await expectLine(test(chidi, 'meet-stage-title'), 'Ben is presenting Slides.')
  // The browser of Ben closes. The page of Chidi finds it from the people of the call.
  await ben.context().close()
  await expect(stage(chidi)).toHaveCount(0, { timeout: 20_000 })
  await expectLine(test(chidi, 'meet-announce'), 'Ben Okafor stopped presenting.')
  await control(chidi, 'Present').click()
  await expect(menuRow(chidi, 'Slides')).not.toContainText('Stop presenting')
})

it('criterion 13: a person who joins during a presentation is on the stage', async ({
  browser,
}) => {
  const { ana, ben, link } = await meeting(browser)
  await present(ana, 'Slides')
  await expect(ben.locator(shown)).toBeVisible()
  const dara = await (
    await browser.newContext({ viewport: { width: 1280, height: 800 } })
  ).newPage()
  await dara.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = () =>
      Promise.reject(new DOMException('No device in this test.', 'NotAllowedError'))
  })
  await dara.goto(link.replace(/&mode=\w+/u, ''))
  await dara.getByLabel('Your name').fill('Dara Park')
  await dara.getByRole('button', { name: /^Join/ }).click()
  await expect(dara.locator(shown)).toBeVisible()
  await expectLine(test(dara, 'meet-stage-title'), 'Ana is presenting Slides.')
  // The presentation stays: the page of a person who joins does not clear it.
  await dara.waitForTimeout(4000)
  await expect(dara.locator(shown)).toBeVisible()
  await expect(presenterBar(ana)).toBeVisible()
  await expectLine(test(ana, 'meet-presenter-text'), 'Ben, Chidi and Dara see this')
})

it('criterion 14: a screen share of the presenter stops the presentation', async ({ browser }) => {
  const { ana, ben } = await meeting(browser, { pictured: 'ana' })
  await present(ana, 'Slides')
  await expect(ben.locator(shown)).toBeVisible()
  await control(ana, 'Present').click()
  await test(ana, 'meet-present-screen').click()
  await expect(presenterBar(ana)).toHaveCount(0)
  await expect(stage(ben)).toHaveCount(0)
  await expect(ana.locator(layout)).toHaveAttribute('data-spotlight', 'true')
  await expect(control(ana, 'Present')).toHaveAttribute('aria-pressed', 'true')
})

it('criteria 18 and 19: the page has no Follow control, and the names are Invite and Present', async ({
  browser,
}) => {
  const { ana, ben } = await meeting(browser)
  await mode(ben, 'Workspace').click()
  await ben.getByRole('tab', { name: 'Slides' }).click()
  await expect(test(ben, 'meet-document')).toHaveAttribute('data-kind', 'slides')
  await expect(test(ana, 'meet-share')).toHaveText('Invite')
  await expect(control(ana, 'Present')).toHaveAttribute('aria-label', 'Present')
  // Two people have the deck open: the deck of the meet page has no "Follow <person>" button.
  for (const page of [ana, ben])
    await expect(page.getByRole('button', { name: /follow/iu })).toHaveCount(0)
  await present(ana, 'Slides')
  await expect(ben.locator(shown)).toBeVisible()
  for (const page of [ana, ben]) {
    await expect(page.getByRole('button', { name: /follow/iu })).toHaveCount(0)
    await expect(page.getByText(/follow/iu)).toHaveCount(0)
  }
})

it('decision 12: a person on the stage cannot move or delete a node of a whiteboard', async ({
  browser,
}) => {
  const { ana, ben } = await meeting(browser)
  await ana.getByRole('button', { name: 'New document' }).click()
  await ana.getByRole('button', { name: 'New whiteboard', exact: true }).click()
  await ana.getByRole('tab', { name: 'Whiteboard' }).waitFor()
  // A new whiteboard is empty, so Ana writes a note first.
  await ana.getByRole('button', { name: 'Sticky note' }).click()
  const wall = await test(ana, 'meet-document').boundingBox()
  if (!wall) throw new Error('Ana has no whiteboard.')
  await ana.mouse.click(wall.x + wall.width / 2, wall.y + wall.height / 2)
  await ana.keyboard.type('Plan')
  await ana.keyboard.press('Escape')
  await present(ana, 'Whiteboard')
  await expect(ben.locator(shown)).toBeVisible()
  const node = (page: typeof ana, where: string) =>
    page.locator(`[${where}] .spline-node`).filter({ hasText: 'Plan' })
  const mine = node(ana, 'data-test-meet-document')
  const staged = node(ben, 'data-test-meet-stage-document')
  // A screen reader reads the node on the stage: it is not in an inert part.
  await expect(staged).toBeVisible()
  await expect(ben.locator('[data-test-meet-stage-document] [inert]')).toHaveCount(0)
  await expect(staged).toContainText('Plan')
  const before = await mine.getAttribute('style')
  const box = await staged.boundingBox()
  if (!box) throw new Error('Ben has no node on the stage.')
  // Ben drags the node, double-clicks it to edit its text, and presses Delete.
  await ben.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await ben.mouse.down()
  await ben.mouse.move(box.x + box.width / 2 + 80, box.y + box.height / 2 + 60, { steps: 8 })
  await ben.mouse.up()
  await staged.dblclick()
  await ben.keyboard.type('Ben was here')
  await ben.keyboard.press('Delete')
  await ben.keyboard.press('Backspace')
  await ana.waitForTimeout(1000)
  await expect(mine).toHaveAttribute('style', before ?? '')
  await expect(mine).toContainText('Plan')
  await expect(mine).not.toContainText('Ben was here')
})

it('decision 14: the row of a document shows each person one time', async ({ browser }) => {
  const { ana, ben, chidi } = await meeting(browser)
  for (const page of [ben, chidi]) {
    await mode(page, 'Workspace').click()
    await page.getByRole('tab', { name: 'Slides' }).click()
    await expect(test(page, 'meet-document')).toHaveAttribute('data-kind', 'slides')
  }
  // Each person has a connection for the call and one for each open document. The call
  // connections are there before the documents open, so when the three names show, each
  // connection of the three people is there.
  const list = ana.getByRole('list', { name: 'People in the file' })
  for (const name of ['Ana Lima', 'Ben Okafor', 'Chidi Mensah'])
    await expect(list.getByRole('listitem').filter({ hasText: name }).first()).toBeAttached()
  // What a screen reader gets: each name one time, with no initials.
  await expect
    .poll(async () => {
      const lines = (await list.ariaSnapshot()).split('\n').slice(1)
      return lines.map(line => line.trim()).sort()
    })
    .toEqual(['- listitem: Ana Lima', '- listitem: Ben Okafor', '- listitem: Chidi Mensah'])
  await expect(test(ana, 'meet-people')).toHaveText('3 people')
})

it('decision 15: on a phone, the stage shows the rule below the slide title', async ({
  browser,
}) => {
  const { ana, ben } = await meeting(browser, { pictured: 'ben', phone: true })
  await present(ana, 'Slides')
  await expect(ben.locator(shown)).toBeVisible()
  const title = ben.locator('[data-test-meet-stage-document] .demo-slide-title')
  await expect(title).toBeVisible()
  // The picture test of the phone accepts 1% of different pixels, and the rule is less than
  // that. So this test reads the rule from the style of the title.
  await expect(title).toHaveCSS('border-bottom-style', 'solid')
  await expect(title).toHaveCSS('border-bottom-width', '2px')
  await expect(title).not.toHaveCSS('border-bottom-color', 'rgba(0, 0, 0, 0)')
})
