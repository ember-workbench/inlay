// The board of the demos: a Lattice board with the look and the motion of the design
// (docs/design/board). The lane titles are `<Inlay::BoardLaneHeader>`, the cards are
// `<Inlay::BoardCard>`, and the styles are `@inlay-ts/ember/board.css`. The cards open a gap at
// the drop place (`@dropPlace='gap'`).
import Component from '@glimmer/component'
import { fn } from '@ember/helper'
import { LatticeBoard } from '@ember-lattice/ember'
import { BoardCard, BoardLaneHeader, boardCardOf } from '@inlay-ts/ember'
import type { BoardPalette } from '@inlay-ts/ember'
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
    /** The colours of the tags and of the people. The default is the palette of the demos. */
    palette?: BoardPalette
    /** The id of the card that this person selects. */
    selected?: string | null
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

/** A card with its foot row is 78px high, and each card has 10px below it. */
const CARD_SIZE = 88

export default class BoardLanes extends Component<BoardLanesSignature> {
  ring = (id: string) => this.args.ringOf?.(id)
  ringLabel = (id: string) => this.args.ringLabelOf?.(id)
  view = (card: Card) => boardCardOf(card, this.args.palette ?? BOARD_PALETTE)
  isSelected = (id: string) => this.args.selected === id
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
                @onAdd={{if @onAdd (fn @onAdd lane.key)}}
              />
            </:header>
          </b.Lane>
        {{/each}}
        <b.Card as |card|>
          {{#let (this.view card) as |view|}}
            <BoardCard
              @title={{view.title}}
              @tags={{view.tags}}
              @assignee={{view.assignee}}
              @due={{view.due}}
              @ring={{this.ring card.id}}
              @ringLabel={{this.ringLabel card.id}}
              @dim={{this.dim card}}
              @selected={{this.isSelected card.id}}
            />
          {{/let}}
        </b.Card>
      </LatticeBoard>
    </div>
  </template>
}
