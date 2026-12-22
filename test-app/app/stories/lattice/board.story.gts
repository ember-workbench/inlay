// Two Lattice boards on one board document: Ana and Ben each have a Yjs document, and the two
// documents send each update to the other, as a room does. A card that moves on one board moves
// on the other (FR-5). The boards have the look and the motion of the design
// (docs/design/board), with the sample of the design: the cards open a gap at the drop place.
import Component from '@glimmer/component'
import { tracked } from '@glimmer/tracking'
import { registerDestructor } from '@ember/destroyable'
import { fn } from '@ember/helper'
import type Owner from '@ember/owner'
import { LatticeBoard } from '@ember-lattice/ember'
import { yjsEngine } from '@dovetail-ts/crdt-yjs'
import { pipe, sync } from '@inlay-ts/conformance'
import { createDoc, openDoc } from '@inlay-ts/core'
import { BoardCard, BoardLaneHeader, boardCardOf } from '@inlay-ts/ember'
import { board } from '@inlay-ts/lattice'
import type { Board, Card } from '@inlay-ts/lattice'
import Surface from '../ember/surface.gts'

const LANES = [
  { key: 'backlog', label: 'Backlog', color: '#8b8b96' },
  { key: 'doing', label: 'In progress', color: '#2563eb' },
  { key: 'review', label: 'In review', color: '#d97706' },
  { key: 'done', label: 'Done', color: '#059669' },
]
const PALETTE = {
  tags: { Docs: '#2563eb', Site: '#d97706', Relay: '#7c3aed', 'Q/A': '#059669' },
  people: {
    'Mara Kim': '#7c3aed',
    'Jo Grant': '#2563eb',
    'Ali Ono': '#b45309',
    'Rui Tan': '#be185d',
  },
}
/** Mara selects this card: it has her ring and her name tag. */
const SELECTED = 'c6'
const MARA = '#7c3aed'

const statusOf = (card: Card) => String(card['status'])
const titleOf = (card: Card) => String(card['title'])
const viewOf = (card: Card) => boardCardOf(card, PALETTE)
const ringOf = (card: Card) => (card.id === SELECTED ? MARA : undefined)

const engine = yjsEngine()
const ana = engine.create()
const ben = engine.create()
createDoc(ana, 'board')
const anaCards = board(openDoc(ana, 'board'), { lane: 'status' })
const SAMPLE: Array<[string, string, string, string[], string, string?]> = [
  ['c1', 'backlog', 'Write the guide page for the board kind', ['Docs'], 'Jo Grant', '2027-01-08'],
  ['c2', 'backlog', 'Record the co-edit demo with two cursors', ['Site'], 'Ali Ono'],
  ['c3', 'backlog', 'Decide the limit of cards in one lane', [], 'Mara Kim'],
  ['c4', 'backlog', 'Keyboard moves for cards and lanes', ['Q/A'], 'Rui Tan', '2027-01-12'],
  [
    'c5',
    'doing',
    'Pickup and put-down motion for cards',
    ['Site', 'Q/A'],
    'Jo Grant',
    '2026-12-23',
  ],
  ['c6', 'doing', 'Show the cursor of each peer on the board', ['Relay'], 'Mara Kim', '2026-12-29'],
  ['c7', 'doing', 'Keep the rank of a card after a reload', ['Relay'], 'Ali Ono'],
  ['c8', 'review', 'Dark mode colors for lanes and cards', ['Site'], 'Rui Tan', '2026-12-22'],
  ['c9', 'review', 'Harness test for a move between lanes', ['Q/A'], 'Jo Grant'],
  ['c10', 'done', 'String rank for each card record', ['Relay'], 'Mara Kim'],
  ['c11', 'done', 'Lane titles that people can edit', [], 'Ali Ono'],
]
for (const [id, status, title, tags, assignee, due] of SAMPLE)
  anaCards.add({ id, title, status, tags, assignee, ...(due === undefined ? {} : { due }) })
sync(ana, ben)
pipe(ana, ben)
const benCards = board(openDoc(ben, 'board'), { lane: 'status' })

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

  add = (lane: string) => {
    let number = this.items.length + 1
    while (this.items.some(card => card.id === `c${number}`)) number++
    this.args.cards.add({ id: `c${number}`, title: `Card ${number}`, status: lane })
  }

  <template>
    <div class="inlay-board" data-test-board-story={{@label}}>
      <LatticeBoard
        @items={{this.items}}
        @label={{@label}}
        @laneOf={{statusOf}}
        @onMove={{@cards.move}}
        @cardLabel={{titleOf}}
        @estimateSize={{118}}
        @dropPlace="gap"
        as |b|
      >
        {{#each LANES key="key" as |lane|}}
          <b.Lane @key={{lane.key}} @label={{lane.label}}>
            <:header as |title|>
              <BoardLaneHeader
                @label={{title.label}}
                @count={{title.count}}
                @color={{lane.color}}
                @onAdd={{fn this.add lane.key}}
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
              @ring={{ringOf card}}
              @ringLabel="Mara"
            />
          {{/let}}
        </b.Card>
      </LatticeBoard>
    </div>
  </template>
}

export const story = { name: 'Inlay/Board/Two boards' }

export const template = <template>
  <Surface @title="Drag a card on one board: it moves on the other.">
    <SharedBoard @cards={{anaCards}} @label="Board of Ana" />
    <SharedBoard @cards={{benCards}} @label="Board of Ben" />
  </Surface>
</template>
