// The board of the demos: a Lattice board with the look and the motion of the design
// (docs/design/board). The lane titles are `<Inlay::BoardLaneHeader>`, the cards are
// `<Inlay::BoardCard>`, and the styles are `@inlay-ts/ember/board.css`. The cards open a gap at
// the drop place (`@dropPlace='gap'`).
import Component from '@glimmer/component'
import { fn } from '@ember/helper'
import { LatticeBoard } from '@ember-lattice/ember'
import { BoardCard, BoardLaneHeader, boardCardOf } from '@inlay-ts/ember'
import type { Board, Card } from '@inlay-ts/lattice'
import { BOARD_PALETTE } from './board-data.ts'
import type { BoardLane } from './board-data.ts'

interface BoardLanesSignature {
  Args: {
    /** The cards of the document: `board(map, { lane: 'status' })`. */
    cards: Board
    /** `cards.items()`, read again after each change. */
    items: Card[]
    /** The accessible name of the board. */
    label: string
    lanes: ReadonlyArray<BoardLane>
    /** True: the cards show, and a person cannot move them. */
    readOnly?: boolean
    /** Called with the key of a lane when the person clicks its add button. */
    onAdd?: (lane: string) => unknown
    /** The colour of the ring of a card: a different person selects it. */
    ringOf?: (id: string) => string | undefined
    /** The text of the name tag of the ring. */
    ringLabelOf?: (id: string) => string
    /** True for a card that does not match the find text. */
    dimOf?: (card: Card) => boolean
  }
  Element: HTMLDivElement
}

const statusOf = (card: Card) => String(card['status'])
const titleOf = (card: Card) => String(card['title'])
const viewOf = (card: Card) => boardCardOf(card, BOARD_PALETTE)

/** A card with its tags is 110px high, and each card has 8px below it. */
const CARD_SIZE = 118

export default class BoardLanes extends Component<BoardLanesSignature> {
  ring = (id: string) => this.args.ringOf?.(id)
  ringLabel = (id: string) => this.args.ringLabelOf?.(id)
  dim = (card: Card) => this.args.dimOf?.(card) ?? false

  <template>
    <div class='inlay-board' ...attributes>
      <LatticeBoard
        @items={{@items}}
        @label={{@label}}
        @laneOf={{statusOf}}
        @onMove={{unless @readOnly @cards.move}}
        @cardLabel={{titleOf}}
        @estimateSize={{CARD_SIZE}}
        @dropPlace='gap'
        as |b|
      >
        {{#each @lanes key='key' as |lane|}}
          <b.Lane @key={{lane.key}} @label={{lane.label}}>
            <:header as |title|>
              <BoardLaneHeader
                @label={{title.label}}
                @count={{title.count}}
                @color={{lane.color}}
                @onAdd={{if @onAdd (fn @onAdd lane.key)}}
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
              @ring={{this.ring card.id}}
              @ringLabel={{this.ringLabel card.id}}
              @dim={{this.dim card}}
            />
          {{/let}}
        </b.Card>
      </LatticeBoard>
    </div>
  </template>
}
