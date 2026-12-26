// The boards of the guide with the look and the motion of the design (docs/design/board): the
// Board app, the board of the landing page and the board in a meeting. Each one is a
// `<LatticeBoard @dropPlace='gap'>` with `<Inlay::BoardCard>` and the styles of
// `@inlay-ts/ember/board.css`.
import { module, test } from 'qunit'
import { setupApplicationTest } from 'docs-app/tests/helpers'
import { settled, visit } from '@ember/test-helpers'
import Service from '@ember/service'
import { role, testId } from '@harnessed-ts/core'
import { ember } from '@harnessed-ts/ember'
import {
  AppWindowHarness,
  BoardHarness,
  InlayHarness,
  MeetingPanelHarness,
} from '@inlay-ts/test-support'
import { a11yAudit } from 'ember-a11y-testing/test-support'

/** Kolay loads the prose of a page after the route, and the room loads its engine after that. */
const TIMEOUT = 30000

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

/** The location of the frame on the landing page: `guide/#hero`. */
class HeroLocation extends Service {
  search = ''
  hash = '#hero'
  href = `https://ember-workbench.dev/inlay/guide/${this.hash}`
  setHash(hash: string) {
    this.hash = hash
  }
  onHashChange() {
    return () => {}
  }
}

const ANA = [role('group', { name: 'Pane of Ana' })]
const BEN = [role('group', { name: 'Pane of Ben' })]

async function open(app: string) {
  await visit(`/demos/${app}`)
  await InlayHarness.at(ember(), testId('demo-panes')).self.waitFor('visible', {
    timeout: TIMEOUT,
  })
}

const windowOf = (pane: typeof ANA) => AppWindowHarness.at(ember(), testId('demo-app-window'), pane)
const boardOf = (name: string) => BoardHarness.at(ember(), role('region', { name }))

module('Acceptance | boards', function (hooks) {
  setupApplicationTest(hooks)

  hooks.beforeEach(function () {
    this.owner.register('service:demo-location', TestLocation)
  })

  test('board app: a card shows its tags, its assignee and its due date', async function () {
    await open('board')
    const board = boardOf('Lanes of Ben')
    await board.lane('To do').waitForCard('Ship the demos', TIMEOUT)
    await board.lanes.should.deep.equal(['To do', 'Doing', 'Done'])
    await board.cardCount('To do').should.equal(3)
    const card = await board.lane('To do').card('Ship the demos')
    await card.title.should.equal('Ship the demos')
    await card.tags.should.deep.equal(['Site', 'Q/A'])
    await card.assignee.should.equal('Ali Ono')
    await card.initials.should.equal('AO')
    await card.due.should.equal('Jan 8')
    const plain = await board.lane('Done').card('Choose the engines')
    await plain.tags.should.deep.equal([])
    await plain.due.should.equal(null)
  })

  test('board app: the editor of a card changes the tags, the owner and the due date, and the other pane sees each change', async function () {
    await open('board')
    const ana = boardOf('Lanes of Ana')
    const ben = boardOf('Lanes of Ben')
    await ana.lane('To do').waitForCard('Record the demo video', TIMEOUT)
    await ana.lane('To do').select('Record the demo video')
    await windowOf(ANA).field('Owner').should.equal('Rui Tan')
    await windowOf(ANA).field('Due').should.equal('')

    await windowOf(ANA).choose('Owner', 'Mara Kim')
    await windowOf(ANA).fill('Due', '2027-02-03')
    await windowOf(ANA).enter('Add a tag', 'Docs')
    await windowOf(ANA).press('Remove the tag Site')
    const card = await ben.lane('To do').card('Record the demo video')
    await card.assignee.should.equal('Mara Kim')
    await card.initials.should.equal('MK')
    await card.due.should.equal('Feb 3')
    await card.tags.should.deep.equal(['Docs'])

    await windowOf(ANA).choose('Owner', 'Nobody')
    await windowOf(ANA).fill('Due', '')
    await card.assignee.should.equal(null)
    await card.due.should.equal(null)
  })

  test('board app: a person makes a tag of their own, and a tag that the board has keeps its name', async function () {
    await open('board')
    const ana = boardOf('Lanes of Ana')
    await ana.lane('To do').waitForCard('Record the demo video', TIMEOUT)
    await ana.lane('To do').select('Record the demo video')
    await windowOf(ANA).enter('Add a tag', '  Studio   time ')
    await windowOf(ANA).enter('Add a tag', 'relay')
    await windowOf(ANA).field('Add a tag').should.equal('')
    const card = await boardOf('Lanes of Ben').lane('To do').card('Record the demo video')
    // The tags of the demo come first, in their order, then the other tags.
    await card.tags.should.deep.equal(['Site', 'Relay', 'Studio time'])
  })

  test('board app: Delete card removes the card for the two people, and Undo gives it back', async function () {
    await open('board')
    const ana = boardOf('Lanes of Ana')
    const ben = boardOf('Lanes of Ben')
    await ana.lane('To do').waitForCard('Ship the demos', TIMEOUT)
    await ana.lane('To do').select('Ship the demos')
    await windowOf(ANA).press('Delete card')
    for (const board of [ana, ben])
      await board
        .lane('To do')
        .cards.should.deep.equal(['Record the demo video', 'Write the release notes'])
    await InlayHarness.at(ember(), role('group', { name: 'Deleted' }), ANA).text.should.contain(
      '“Ship the demos” is deleted',
    )
    await a11yAudit()
    await windowOf(ANA).press('Undo')
    for (const board of [ana, ben])
      await board
        .lane('To do')
        .cards.should.deep.equal([
          'Ship the demos',
          'Record the demo video',
          'Write the release notes',
        ])
    const card = await ben.lane('To do').card('Ship the demos')
    await card.tags.should.deep.equal(['Site', 'Q/A'])
    await card.due.should.equal('Jan 8')
    await InlayHarness.at(ember(), role('group', { name: 'Deleted' }), ANA).should.be.absent()
  })

  test('board app: the add button of a lane adds a card to that lane on both boards', async function () {
    await open('board')
    const ana = boardOf('Lanes of Ana')
    const ben = boardOf('Lanes of Ben')
    await ana.lane('Doing').waitForCard('Build the relay', TIMEOUT)
    await ana.add('Doing')
    await ben.lane('Doing').waitForCard('Card 7')
    await ben.lane('Doing').cards.should.deep.equal(['Build the relay', 'Card 7'])
    await ben.cardCount('Doing').should.equal(2)
    await windowOf(ANA).field('Card title').should.equal('Card 7')
  })

  test('board app: a card that Ana selects has the ring and the name tag of Ana on the board of Ben', async function () {
    await open('board')
    const ana = boardOf('Lanes of Ana')
    const ben = boardOf('Lanes of Ben')
    await ana.lane('Doing').waitForCard('Build the relay', TIMEOUT)
    const card = await ben.lane('Doing').card('Build the relay')
    await card.state.should.equal('idle')
    await ana.lane('Doing').select('Build the relay')
    await card.state.should.equal('selected')
    await card.ringLabel.should.equal('Ana')
    // The colour of Ana in the room of the demo (`PEOPLE` of demo/room.gts), not the gray fallback.
    await card.ring.should.equal('#1d4ed8')
    await (await ana.lane('Doing').card('Build the relay')).state.should.equal('idle')
  })

  test('board app: a drag opens a gap, the card lands, and the other pane sees the move', async function () {
    await open('board')
    const ana = boardOf('Lanes of Ana')
    const ben = boardOf('Lanes of Ben')
    await ana.lane('To do').waitForCard('Ship the demos', TIMEOUT)
    await ana.dropPlace.should.equal('gap')
    await ana.state.should.equal('idle')
    await ana.slot.should.equal(null)

    await ana.startDrag('Ship the demos')
    await ana.state.should.equal('dragging')
    await ana.preview.should.equal('lifted')
    await ana.previewTitle.should.equal('Ship the demos')
    await ana.dragSource.should.equal('Ship the demos')
    await ana.dropTarget.should.equal('To do')
    await ana.slot.should.deep.equal({ lane: 'To do', index: 0 })

    await ana.moveDrag('Doing', 0)
    await ana.dropTarget.should.equal('Doing')
    await ana.slot.should.deep.equal({ lane: 'Doing', index: 0 })
    await ana.shift('Build the relay').should.be.above(0)
    await ana.shift('Record the demo video').should.be.below(0)

    await ana.endDrag()
    await settled()
    await ana.state.should.equal('idle')
    await ana.preview.should.equal(null)
    await ana.slot.should.equal(null)
    await ana.landed.should.equal('Ship the demos')
    await ana.lane('Doing').cards.should.deep.equal(['Ship the demos', 'Build the relay'])
    await ben.lane('Doing').cards.should.deep.equal(['Ship the demos', 'Build the relay'])
    await ben
      .lane('To do')
      .cards.should.deep.equal(['Record the demo video', 'Write the release notes'])
    await ben.cardCount('Doing').should.equal(2)
    await a11yAudit()
  })

  test('meeting: the presented board has the cards and the gap of the design', async function () {
    await open('meeting')
    const panel = MeetingPanelHarness.at(ember(), testId('inlay-meeting-panel'), BEN)
    await panel.open('Documents')
    await panel.present('The plan')
    const board = boardOf('The plan of Ana')
    await board.lane('In progress').waitForCard('Plan the January release', TIMEOUT)
    await board.dropPlace.should.equal('gap')
    const card = await board.lane('In progress').card('Plan the January release')
    await card.tags.should.deep.equal(['Relay'])
    await card.assignee.should.equal('Mara Kim')
    // Only Ben, the presenter, can move a card (docs/design/meet-present, decision 2).
    await boardOf('The plan of Ben').drag('Book the venue', 'Done', 0)
    await settled()
    await board.lane('Done').cards.should.deep.equal(['Book the venue', 'Choose the date'])
  })
})

module('Acceptance | boards | the landing page', function (hooks) {
  setupApplicationTest(hooks)

  hooks.beforeEach(function () {
    this.owner.register('service:demo-location', HeroLocation)
  })

  test('guide/#hero: the board has the cards and the gap of the design', async function () {
    await visit('/')
    await InlayHarness.at(ember(), testId('demo-panes')).self.waitFor('visible', {
      timeout: TIMEOUT,
    })
    const ana = boardOf('Board of Ana')
    await ana.lane('Doing').waitForCard('Build the relay', TIMEOUT)
    await ana.dropPlace.should.equal('gap')
    const card = await ana.lane('Doing').card('Build the relay')
    await card.tags.should.deep.equal(['Relay'])
    await card.assignee.should.equal('Mara Kim')
    await card.due.should.equal('Dec 29')
    await ana.drag('Build the relay', 'Done', 1)
    await settled()
    await boardOf('Board of Ben')
      .lane('Done')
      .cards.should.deep.equal(['Write the PRD', 'Build the relay', 'Choose the engines'])
  })
})
