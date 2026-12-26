import { module, test } from 'qunit'
import { setupApplicationTest } from 'docs-app/tests/helpers'
import { visit } from '@ember/test-helpers'
import Service from '@ember/service'
import { role, testId } from '@harnessed-ts/core'
import { ember } from '@harnessed-ts/ember'
import {
  BoardLaneHarness,
  CodeHarness,
  DemoHarness,
  FormHarness,
  InlayHarness,
  MapHarness,
  MeetingPanelHarness,
  OutlineHarness,
  PollHarness,
  RichTextHarness,
  SheetHarness,
  SlidesHarness,
  WhiteboardHarness,
} from '@inlay-ts/test-support'

/** Kolay loads the prose of a page after the route, and the room loads its engine after that. */
const TIMEOUT = 15000

/** A relay that refuses each connection: nothing listens on port 1. */
const REFUSED = 'ws://localhost:1'
const ROOM = 'acceptance-room'

/** The location of the page in the tests: a room, and the refused relay in the query. */
class TestLocation extends Service {
  search = `?relay=${REFUSED}`
  hash = `#room=${ROOM}&engine=yjs`
  href = `https://ember-workbench.dev/inlay/demos/x${this.hash}`
  setHash(hash: string) {
    this.hash = hash
  }
  onHashChange() {
    return () => {}
  }
}

/** The second pane of each page. */
const BEN = [role('group', { name: 'Pane of Ben' })]

/** The second pane of each demo shows the sample that the first pane wrote. */
const SECOND_PANE: Record<string, () => Promise<void>> = {
  docs: async () => {
    const document = RichTextHarness.at(ember(), testId('demo-rich-text'), BEN)
    await document.content.should.contain('Plan for the quarter')
  },
  outline: async () => {
    const outline = OutlineHarness.at(ember(), testId('inlay-outline'), BEN)
    await outline.titles.should.deep.equal([
      'Plan the release',
      'Write the PRD',
      'Write the ADR',
      'Build the outline',
      'Move an item with the keyboard',
      'Keep the order of the items',
      'Ship it',
      'Write the release notes',
      'Tell the team',
    ])
  },
  poll: async () => {
    const poll = PollHarness.at(ember(), testId('inlay-poll'), BEN)
    await poll.question.should.equal('Which day for lunch?')
  },
  slides: async () => {
    const slides = SlidesHarness.at(ember(), testId('inlay-slides'), BEN)
    await slides.titles.should.deep.equal(['Intro', 'Plan', 'Ship'])
  },
  board: async () => {
    const lane = BoardLaneHarness.at(ember(), role('listbox', { name: 'Doing' }), BEN)
    await lane.waitForCard('Build the relay')
    await lane.cards.should.deep.equal(['Build the relay'])
  },
  form: async () => {
    const form = FormHarness.at(ember(), role('form'), BEN)
    await form.value('Where do we eat?').should.equal('Noodle House')
  },
  whiteboard: async () => {
    const whiteboard = WhiteboardHarness.at(ember(), role('application'), BEN)
    // The sample of the artboard: notes, shapes, a text and a ring. `Plan` is a shape.
    await whiteboard.nodes.should.contain('Plan')
  },
  code: async () => {
    const code = CodeHarness.at(ember(), testId('inlay-code'), BEN)
    // The harness reads the text of the lines, without the line ends.
    await code.code.should.contain('function add(a, b) {  return a + b}')
  },
  sheet: async () => {
    const sheet = SheetHarness.at(ember(), role('group', { name: 'Sheet of Ben' }), BEN)
    await sheet.waitForCell('Laptops')
    await sheet.cells.should.contain('Laptops')
    // A range drag selects the cells, not the text of the page.
    await sheet.dragRange('Laptops', 'Desks')
    await sheet.rangeCells.should.deep.equal(['Laptops', 'Monitors', 'Desks'])
    await sheet.pageSelectionText.should.equal('')
  },
  map: async () => {
    const map = MapHarness.at(ember(), testId('inlay-map'), BEN)
    await map.people.should.deep.equal(['Ana'])
  },
  meeting: async () => {
    const panel = MeetingPanelHarness.at(ember(), testId('inlay-meeting-panel'), BEN)
    await panel.messages.should.deep.equal([
      'Ana: Welcome to the weekly meeting.',
      'Ben: I can present the plan for January.',
    ])
    await panel.open('Agenda')
    await panel.agenda.should.deep.equal(['[x] News', '[ ] Plans for January', '[ ] The budget'])
  },
}

module('Acceptance | demos', function (hooks) {
  setupApplicationTest(hooks)

  hooks.beforeEach(function () {
    this.owner.register('service:demo-location', TestLocation)
  })

  for (const [kind, secondPane] of Object.entries(SECOND_PANE)) {
    test(`${kind}: without the relay, the two panes sync in the page and the note says so`, async function () {
      await visit(`/demos/${kind}`)
      const demo = DemoHarness.at(ember(), role('region', { name: 'Demo room' }))
      const panes = InlayHarness.at(ember(), testId('demo-panes'))
      await panes.self.waitFor('visible', { timeout: TIMEOUT })
      await demo.mode.should.equal('fallback')
      await demo.note.should.equal(
        'The demo relay cannot be reached. The two panes sync in this page only.',
      )
      await demo.link.should.equal(
        `https://ember-workbench.dev/inlay/demos/x#room=${ROOM}&engine=yjs`,
      )
      await secondPane()
    })
  }
})
