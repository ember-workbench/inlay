import { module, test } from 'qunit'
import { setupApplicationTest } from 'docs-app/tests/helpers'
import { visit } from '@ember/test-helpers'
import Service from '@ember/service'
import { role, testId } from '@harnessed-ts/core'
import { ember } from '@harnessed-ts/ember'
import {
  AppWindowHarness,
  BoardLaneHarness,
  FormatToolbarHarness,
  InlayHarness,
  RichTextHarness,
  SheetHarness,
  SlidesHarness,
} from '@inlay-ts/test-support'

/** Kolay loads the prose of a page after the route, and the room loads its engine after that. */
const TIMEOUT = 15000

/** A page with no room: the two panes sync in the page, with no network. */
class TestLocation extends Service {
  search = ''
  hash = ''
  href = 'https://ember-workbench.dev/inlay/demos/x'
  setHash(hash: string) {
    this.hash = hash
  }
  onHashChange() {
    return () => {}
  }
}

const ANA = [role('group', { name: 'Pane of Ana' })]
const BEN = [role('group', { name: 'Pane of Ben' })]

/** Opens the demo of `app` and waits for its two panes. */
async function open(app: string) {
  await visit(`/demos/${app}`)
  await InlayHarness.at(ember(), testId('demo-panes')).self.waitFor('visible', {
    timeout: TIMEOUT,
  })
}

const windowOf = (pane: typeof ANA) => AppWindowHarness.at(ember(), testId('demo-app-window'), pane)
const textOf = (pane: typeof ANA) => RichTextHarness.at(ember(), testId('demo-rich-text'), pane)
const deckOf = (pane: typeof ANA) => SlidesHarness.at(ember(), testId('inlay-slides'), pane)
const laneOf = (pane: typeof ANA, name: string) =>
  BoardLaneHarness.at(ember(), role('listbox', { name }), pane)

/** The sheet starts IronCalc in a worker before it shows its cells. */
const SHEET_TIMEOUT = 30000

module('Acceptance | office demos', function (hooks) {
  setupApplicationTest(hooks)

  hooks.beforeEach(function () {
    this.owner.register('service:demo-location', TestLocation)
  })

  test('docs: each pane is a Docs window with the file name and the two people', async function () {
    await open('docs')
    for (const pane of [ANA, BEN]) {
      await windowOf(pane).app.should.equal('Docs')
      await windowOf(pane).title.should.equal('Team plan')
    }
    await windowOf(ANA).people.should.deep.equal(['Ana', 'Ben'])
    await windowOf(BEN).people.should.deep.equal(['Ben', 'Ana'])
    await textOf(BEN).content.should.contain('Plan for the quarter')
  })

  test('docs: the text that Ana types shows in the document of Ben', async function () {
    await open('docs')
    await textOf(ANA).fill('Ana writes the plan')
    await textOf(BEN).content.should.contain('Ana writes the plan')
    await windowOf(BEN).status.should.contain('4 words')
  })

  test('docs: a new file name of Ana shows in the window of Ben', async function () {
    await open('docs')
    await windowOf(ANA).rename('Launch plan')
    await windowOf(BEN).title.should.equal('Launch plan')
  })

  test('docs: Bold changes the format of the selection', async function () {
    await open('docs')
    await textOf(ANA).fill('Make it bold')
    await textOf(ANA).press('Control+a')
    const toolbar = FormatToolbarHarness.at(ember(), testId('demo-format-toolbar'), ANA)
    await toolbar.pressed.should.deep.equal([])
    await toolbar.press('Bold')
    await toolbar.pressed.should.deep.equal(['Bold'])
  })

  test('slides: each pane is a Slides window, and the body of a slide is rich text', async function () {
    await open('slides')
    for (const pane of [ANA, BEN]) {
      await windowOf(pane).app.should.equal('Slides')
      await windowOf(pane).title.should.equal('Launch deck')
      await deckOf(pane).titles.should.deep.equal(['Intro', 'Plan', 'Ship'])
    }
    await windowOf(BEN).field('Slide title').should.equal('Intro')
    await textOf(BEN).content.should.contain('Two people edit this deck')
  })

  test('slides: the text that Ana types in a slide shows in the slide of Ben', async function () {
    await open('slides')
    await textOf(ANA).fill('Ana types on the slide')
    await textOf(BEN).content.should.contain('Ana types on the slide')
  })

  test('slides: a new slide title of Ana shows in the deck of Ben', async function () {
    await open('slides')
    await windowOf(ANA).fill('Slide title', 'Welcome')
    await deckOf(BEN).titles.should.deep.equal(['Welcome', 'Plan', 'Ship'])
  })

  test('slides: New slide adds a slide at the end of both decks', async function () {
    await open('slides')
    await windowOf(ANA).press('New slide')
    await deckOf(BEN).titles.should.deep.equal(['Intro', 'Plan', 'Ship', 'Slide 4'])
    // The new slide opens for Ana only.
    await deckOf(ANA).current.should.equal('Slide 4')
    await deckOf(BEN).current.should.equal('Intro')
    await windowOf(ANA).field('Slide title').should.equal('Slide 4')
  })

  test('board: each pane is a Board window with the cards in their lanes', async function () {
    await open('board')
    for (const pane of [ANA, BEN]) {
      await windowOf(pane).app.should.equal('Board')
      await windowOf(pane).title.should.equal('Release board')
    }
    await laneOf(BEN, 'To do').waitForCard('Ship the demos')
    await laneOf(BEN, 'To do').cards.should.deep.equal([
      'Ship the demos',
      'Record the demo video',
      'Write the release notes',
    ])
    await windowOf(BEN).status.should.contain('6 cards')
  })

  test('board: New card adds a card to the lane To do of both boards', async function () {
    await open('board')
    await windowOf(ANA).press('New card')
    await laneOf(BEN, 'To do').waitForCard('Card 7')
    await laneOf(BEN, 'To do').cards.should.deep.equal([
      'Ship the demos',
      'Record the demo video',
      'Write the release notes',
      'Card 7',
    ])
  })

  test('board: a new card title of Ana shows on the board of Ben', async function () {
    await open('board')
    await laneOf(ANA, 'To do').waitForCard('Ship the demos')
    await laneOf(ANA, 'To do').select('Ship the demos')
    await windowOf(ANA).field('Card title').should.equal('Ship the demos')
    await windowOf(ANA).fill('Card title', 'Ship the office suite')
    await laneOf(BEN, 'To do').waitForCard('Ship the office suite')
    await laneOf(BEN, 'To do').cards.should.deep.equal([
      'Ship the office suite',
      'Record the demo video',
      'Write the release notes',
    ])
  })

  test('sheets: each pane is a Sheets window with the budget', async function () {
    await open('sheet')
    for (const pane of [ANA, BEN]) {
      await windowOf(pane).app.should.equal('Sheets')
      await windowOf(pane).title.should.equal('Q3 budget')
    }
    const sheet = SheetHarness.at(ember(), role('group', { name: 'Sheet of Ben' }), BEN)
    await sheet.waitForCell('Laptops', SHEET_TIMEOUT)
    await sheet.cells.should.contain('Laptops')
  })
})
