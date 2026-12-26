import { module, test } from 'qunit'
import { setupApplicationTest } from 'docs-app/tests/helpers'
import { visit } from '@ember/test-helpers'
import Service from '@ember/service'
import { role, testId } from '@harnessed-ts/core'
import { ember } from '@harnessed-ts/ember'
import {
  AppWindowHarness,
  BoardLaneHarness,
  CodeFilesHarness,
  CodeHarness,
  DemoHarness,
  InlayHarness,
  MapToolsHarness,
  MeetingCallHarness,
  MeetingPanelHarness,
  MeetingPrejoinHarness,
  RichTextHarness,
} from '@inlay-ts/test-support'

/** Kolay loads the prose of a page after the route, and the room loads its engine after that. */
const TIMEOUT = 15000

/** A page with no room: the two panes sync in the page, with no network. */
class TestLocation extends Service {
  search = ''
  hash = ''
  href = 'https://ember-workbench.dev/inlay/demos/x'
  #listeners = new Set<() => void>()
  setHash(hash: string) {
    this.hash = hash
    for (const listener of this.#listeners) listener()
  }
  onHashChange(listener: () => void) {
    this.#listeners.add(listener)
    return () => this.#listeners.delete(listener)
  }
}

const ANA = [role('group', { name: 'Pane of Ana' })]
const BEN = [role('group', { name: 'Pane of Ben' })]

/** Opens the demo of `kind` and waits for its two panes. */
async function open(kind: string) {
  await visit(`/demos/${kind}`)
  await InlayHarness.at(ember(), testId('demo-panes')).self.waitFor('visible', {
    timeout: TIMEOUT,
  })
}

const windowOf = (pane: typeof ANA) => AppWindowHarness.at(ember(), testId('demo-app-window'), pane)
const partOf = (pane: typeof ANA, id: string) => InlayHarness.at(ember(), testId(id), pane)

module('Acceptance | features of the demo apps', function (hooks) {
  setupApplicationTest(hooks)

  hooks.beforeEach(function () {
    this.owner.register('service:demo-location', TestLocation)
  })

  test('meeting: the document that Ben presents shows on the stage of Ana', async function () {
    await open('meeting')
    const panel = MeetingPanelHarness.at(ember(), testId('inlay-meeting-panel'), BEN)
    await panel.open('Documents')
    await panel.present('The plan')
    await partOf(ANA, 'demo-meeting-presented').text.should.contain('The plan')
    const lane = BoardLaneHarness.at(ember(), role('listbox', { name: 'In progress' }), ANA)
    await lane.waitForCard('Plan the January release', TIMEOUT)
    await lane.cards.should.deep.equal(['Plan the January release', 'Review the budget'])
    // Only the presenter can change the presented document. The board of Ana is read-only and
    // not inert, so a screen reader reads it: a keyboard move of Ana does not move a card.
    await partOf(ANA, 'demo-meeting-presented').text.should.contain('View only')
    if ((await partOf(ANA, 'demo-meeting-stage').self.attribute('inert')) !== null)
      throw new Error('A screen reader does not read the presented document of Ana.')
    for (const key of [' ', 'ArrowDown', ' ']) await lane.press('Plan the January release', key)
    const benLane = BoardLaneHarness.at(ember(), role('listbox', { name: 'In progress' }), BEN)
    await benLane.waitForCard('Plan the January release', TIMEOUT)
    await benLane.cards.should.deep.equal(['Plan the January release', 'Review the budget'])
    if ((await partOf(BEN, 'demo-meeting-stage').self.attribute('inert')) !== null)
      throw new Error('Ben, the presenter, cannot change the presented document.')
    await partOf(BEN, 'demo-meeting-stop').self.click()
    await partOf(ANA, 'demo-meeting-presented').should.be.absent()
  })

  test('meeting: a person who leaves the call sees the camera check again', async function () {
    await open('meeting')
    await MeetingPrejoinHarness.at(ember(), testId('inlay-meeting-prejoin'), BEN).join()
    const call = MeetingCallHarness.at(ember(), testId('inlay-meeting-call'), BEN)
    await call.self.waitFor('visible', { timeout: TIMEOUT })
    await call.leave()
    await partOf(BEN, 'inlay-meeting-prejoin').self.waitFor('visible', { timeout: TIMEOUT })
    await partOf(BEN, 'inlay-meeting-prejoin').text.should.contain('Check the camera')
  })

  test('meeting: a new room ends the call of the page, and shows the camera check again', async function () {
    await open('meeting')
    await MeetingPrejoinHarness.at(ember(), testId('inlay-meeting-prejoin'), BEN).join()
    await windowOf(BEN).press('Share')
    await partOf(BEN, 'inlay-meeting-prejoin').self.waitFor('visible', { timeout: TIMEOUT })
    await partOf(BEN, 'inlay-meeting-prejoin').text.should.contain('Check the camera')
  })

  test('docs: a comment of Ana on a text shows for Ben, and Ben resolves it', async function () {
    await open('docs')
    const text = RichTextHarness.at(ember(), testId('demo-rich-text'), ANA)
    await text.content.should.contain('Plan for the quarter')
    await text.click()
    await text.press('Control+a')
    await windowOf(ANA).press('Comment')
    await windowOf(ANA).enter('New comment', 'Do we say cards or items?')
    await windowOf(BEN).press('1 comment')
    await partOf(BEN, 'demo-comments').text.should.contain('Do we say cards or items?')
    await windowOf(BEN).press('Resolve')
    await partOf(ANA, 'demo-comments').text.should.contain('No comments')
  })

  test('code: each person opens a file of the project, and the two edit the same files', async function () {
    await open('code')
    const files = (pane: typeof ANA) => CodeFilesHarness.at(ember(), role('tablist'), pane)
    await files(ANA).names.should.deep.equal(['main.js', 'math.js'])
    await files(ANA).choose('math.js')
    const ana = CodeHarness.at(ember(), testId('inlay-code'), ANA)
    const ben = CodeHarness.at(ember(), testId('inlay-code'), BEN)
    await ana.code.should.contain('export function subtract(a, b) {')
    await ben.code.should.contain("import { subtract } from './math.js'")
    // The tab of the file shows the initial of the person who is in it.
    await files(BEN).people('math.js').should.deep.equal(['A'])
    await files(BEN).choose('math.js')
    await ben.code.should.contain('export function subtract(a, b) {')
  })

  test('map: the list of features shows the features of the sample to each person', async function () {
    await open('map')
    for (const pane of [ANA, BEN]) {
      const tools = MapToolsHarness.at(ember(), testId('inlay-map-tools'), pane)
      await tools.features.should.deep.equal([
        { name: 'Venue area', detail: 'Area' },
        { name: 'Walk from the station', detail: 'Line' },
        { name: 'Lunch', detail: 'Point' },
      ])
    }
  })

  test('board: the find field marks the cards that do not match', async function () {
    await open('board')
    const lane = BoardLaneHarness.at(ember(), role('listbox', { name: 'Doing' }), ANA)
    await lane.waitForCard('Build the relay', TIMEOUT)
    // The status bar has the number of cards. The tools show a number only during a search.
    await windowOf(ANA).status.should.contain('6 cards')
    await partOf(ANA, 'demo-board-found').should.be.absent()
    await windowOf(ANA).fill('Find a card', 'relay')
    await partOf(ANA, 'demo-board-found').text.should.equal('1 of 6 cards')
    // The find field is of one person: the board of Ben does not change.
    await partOf(BEN, 'demo-board-found').should.be.absent()
  })

  test('share: the button of a window starts a room, and the room has a link', async function () {
    await open('outline')
    await windowOf(ANA).press('Share')
    const demo = DemoHarness.at(ember(), role('region', { name: 'Demo room' }))
    await demo.link.should.contain('#room=')
  })
})
