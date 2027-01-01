// The samples of kinds/board.md. Each region is a code block of that page, and
// tests/unit/samples-test.ts checks that the page shows the code that runs here.
import { module, test } from 'qunit'
import { setupRenderingTest } from 'ember-qunit'
import { render, settled } from '@ember/test-helpers'
import Component from '@glimmer/component'
import { tracked } from '@glimmer/tracking'
import { registerDestructor } from '@ember/destroyable'
import type Owner from '@ember/owner'
import { role } from '@harnessed-ts/core'
import { ember } from '@harnessed-ts/ember'
import { LatticeBoard } from '@ember-lattice/ember'
import { yjsEngine } from '@dovetail-ts/crdt-yjs'
import { pipe, sync } from '@inlay-ts/conformance'
import { createDoc, openDoc } from '@inlay-ts/core'
import { BoardCard, BoardLaneHeader, boardCardOf, tagField } from '@inlay-ts/ember'
import { board } from '@inlay-ts/lattice'
import type { Board, Card } from '@inlay-ts/lattice'
import { BoardHarness, BoardLaneHarness } from '@inlay-ts/test-support'

// #region component
const LANES = [
  { key: 'todo', label: 'To do', color: '#8b8b96' },
  { key: 'done', label: 'Done', color: '#059669' },
]
const PALETTE = { tags: { Docs: '#2563eb' }, people: { 'Jo Grant': '#2563eb' } }
const statusOf = (card: Card) => String(card['status'])
const titleOf = (card: Card) => String(card['title'])
const viewOf = (card: Card) => boardCardOf(card, PALETTE)

class SharedBoard extends Component<{ Args: { cards: Board; label: string } }> {
  @tracked items: Card[]

  constructor(owner: Owner, args: { cards: Board; label: string }) {
    super(owner, args)
    this.items = args.cards.items()
    registerDestructor(
      this,
      args.cards.onChange(() => (this.items = args.cards.items())),
    )
  }

  <template>
    <div class='inlay-board'>
      <LatticeBoard
        @items={{this.items}}
        @label={{@label}}
        @laneOf={{statusOf}}
        @onMove={{@cards.move}}
        @cardLabel={{titleOf}}
        @estimateSize={{118}}
        @dropPlace='gap'
        as |b|
      >
        {{#each LANES key='key' as |lane|}}
          <b.Lane @key={{lane.key}} @label={{lane.label}}>
            <:header as |title|>
              <BoardLaneHeader
                @label={{title.label}}
                @count={{title.count}}
                @color={{lane.color}}
              />
            </:header>
          </b.Lane>
        {{/each}}
        <b.Card as |card|>
          {{#let (viewOf card) as |view|}}
            <BoardCard
              @title={{view.title}}
              @tags={{view.tags}}
              @assignee={{view.assignee}}
              @due={{view.due}}
            />
          {{/let}}
        </b.Card>
      </LatticeBoard>
    </div>
  </template>
}
// #endregion

const buildingIcon = 'data:image/gif;base64,R0lGODlhAQABAAAAACwAAAAAAQABAAA='
const liveIcon = buildingIcon

// #region steps
const STEPS = [
  { key: 'building', label: 'Building', from: 'Pull requests', icon: buildingIcon },
  { key: 'live', label: 'Live', from: 'Back to the customer', icon: liveIcon },
]
const WORK = [
  {
    id: 'w1',
    step: 'building',
    title: 'Quote to invoice',
    customer: 'Harbor Pantry',
    parts: { done: 3, total: 5 },
    status: '3 of 5 parts merged',
  },
]
const stepOf = (work: (typeof WORK)[number]) => work.step

const StepsBoard = <template>
  <div class='inlay-board inlay-board-steps'>
    <LatticeBoard @items={{WORK}} @label='Steps' @laneOf={{stepOf}} @dropPlace='gap' as |b|>
      {{#each STEPS key='key' as |step|}}
        <b.Lane @key={{step.key}} @label={{step.label}}>
          <:header as |title|>
            <BoardLaneHeader
              @label={{title.label}}
              @count={{title.count}}
              @icon={{step.icon}}
              @description={{step.from}}
            />
          </:header>
        </b.Lane>
      {{/each}}
      <b.Card as |work|>
        <BoardCard
          @title={{work.title}}
          @subtitle={{work.customer}}
          @progress={{work.parts}}
          @status={{work.status}}
        />
      </b.Card>
    </LatticeBoard>
  </div>
</template>
// #endregion

module('Guide | board', function (hooks) {
  setupRenderingTest(hooks)

  test('two boards on one board document', async function () {
    const engine = yjsEngine()
    const peer = engine.create()
    // #region create
    const handle = engine.create()
    createDoc(handle, 'board')
    const cards = board(openDoc(handle, 'board'), { lane: 'status' })
    cards.add({ id: 'c1', title: 'Write the PRD', status: 'todo' })
    // #endregion
    // #region fields
    cards.add({
      id: 'c2',
      title: 'Build the relay',
      status: 'todo',
      'tag:Docs': true,
      assignee: 'Jo Grant',
      due: '2027-01-08',
    })
    // #endregion
    cards.add({ id: 'c3', title: 'Choose the engines', status: 'done' })
    sync(handle, peer)
    pipe(handle, peer)
    const peerCards = board(openDoc(peer, 'board'), { lane: 'status' })
    await render(
      <template>
        <SharedBoard @cards={{cards}} @label='Mine' />
        <SharedBoard @cards={{peerCards}} @label='Peer' />
      </template>,
    )
    // #region card
    const peerBoard = BoardHarness.at(ember(), role('region', { name: 'Peer' }))
    const card = await peerBoard.lane('To do').card('Build the relay')
    await card.tags.should.deep.equal(['Docs'])
    await card.assignee.should.equal('Jo Grant')
    await card.due.should.equal('Jan 8')
    // #endregion

    // #region set-field
    cards.setField('c2', 'assignee', 'Mara Kim')
    cards.setField('c2', tagField('Relay'), true)
    // #endregion
    await settled()
    await card.assignee.should.equal('Mara Kim')
    await card.tags.should.deep.equal(['Docs', 'Relay'])

    // #region drag
    const mine = BoardHarness.at(ember(), role('region', { name: 'Mine' }))
    await mine.startDrag('Write the PRD')
    await mine.state.should.equal('dragging')
    await mine.moveDrag('Done', 0)
    await mine.dropTarget.should.equal('Done')
    await mine.slot.should.deep.equal({ lane: 'Done', index: 0 })
    await mine.endDrag()
    await settled()
    await mine.landed.should.equal('Write the PRD')
    await peerBoard.lane('Done').cards.should.deep.equal(['Write the PRD', 'Choose the engines'])
    // #endregion

    // #region harness
    await cards.move({ id: 'c2' }, 'done', 0, 'todo')
    await settled()
    const done = BoardLaneHarness.at(ember(), role('listbox', { name: 'Done' }), [
      role('region', { name: 'Peer' }),
    ])
    await done.cards.should.deep.equal(['Build the relay', 'Write the PRD', 'Choose the engines'])
    // #endregion
    handle.destroy()
    peer.destroy()
  })

  test('a board of steps', async function () {
    await render(<template><StepsBoard /></template>)
    await BoardHarness.at(ember(), role('region', { name: 'Steps' }))
      .lane('Building')
      .waitForCard('Quote to invoice')
    // #region steps-harness
    const steps = BoardHarness.at(ember(), role('region', { name: 'Steps' }))
    await (await steps.header('Building')).description.should.equal('Pull requests')
    const work = await steps.lane('Building').card('Quote to invoice')
    await work.subtitle.should.equal('Harbor Pantry')
    await work.progress.should.deep.equal({ done: 3, total: 5 })
    await work.status.should.equal('3 of 5 parts merged')
    // #endregion
  })
})
