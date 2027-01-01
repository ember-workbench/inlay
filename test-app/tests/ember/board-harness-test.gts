// `BoardLaneHarness` and `BoardHarness` of `@inlay-ts/test-support`, on a Lattice board with the
// Inlay cards and lane titles.
import { module, test } from 'qunit'
import { setupRenderingTest } from 'ember-qunit'
import { render } from '@ember/test-helpers'
import { fn } from '@ember/helper'
import { on } from '@ember/modifier'
import { tracked } from '@glimmer/tracking'
import { role, testId } from '@harnessed-ts/core'
import { ember } from '@harnessed-ts/ember'
import { LatticeBoard } from '@ember-lattice/ember'
import { BoardCard, BoardLaneHeader } from '@inlay-ts/ember'
import { BoardHarness, InlayHarness } from '@inlay-ts/test-support'
import '@inlay-ts/ember/board.css'

interface Item {
  id: string
  title: string
  status: string
  due: string
}

/** `Card 12` is first, and its title starts with the title of `Card 1`. */
const ITEMS: Item[] = [
  { id: 'c12', title: 'Card 12', status: 'todo', due: 'Feb 3' },
  { id: 'c1', title: 'Card 1', status: 'todo', due: 'Jan 8' },
]
const statusOf = (item: Item) => item.status
const titleOf = (item: Item) => item.title

/** The cards of the board. The add button of a lane adds a card to the end of that lane. */
class Cards {
  @tracked items = ITEMS
  add = (status: string) => {
    const title = `New card ${this.items.length + 1}`
    this.items = [...this.items, { id: title, title, status, due: 'Mar 9' }]
  }
  move = (item: Item, status: string) => {
    this.items = this.items.map(other => (other.id === item.id ? { ...other, status } : other))
  }
}

/** Shows the id of the card that has the focus. */
class Focus {
  @tracked id = 'none'
  read = (event: FocusEvent) => {
    const option = event.target instanceof Element ? event.target.closest('[data-item-id]') : null
    this.id = option?.getAttribute('data-item-id') ?? 'none'
  }
}

async function renderBoard(focus = new Focus(), cards = new Cards()) {
  await render(
    <template>
      <output data-test-focus>{{focus.id}}</output>
      <div class="inlay-board" {{on "focusin" focus.read}}>
        <LatticeBoard
          @items={{cards.items}}
          @label="Plan"
          @laneOf={{statusOf}}
          @onMove={{cards.move}}
          @cardLabel={{titleOf}}
          @estimateSize={{80}}
          @dropPlace="gap"
          as |b|
        >
          <b.Lane @key="todo" @label="To do">
            <:header as |title|>
              <BoardLaneHeader @label={{title.label}} @count={{title.count}} />
            </:header>
          </b.Lane>
          <b.Lane @key="done" @label="Done">
            <:header as |title|>
              <BoardLaneHeader
                @label={{title.label}}
                @count={{title.count}}
                @onAdd={{fn cards.add "done"}}
              />
            </:header>
          </b.Lane>
          <b.Card as |item|>
            <BoardCard @title={{item.title}} @due={{item.due}} />
          </b.Card>
        </LatticeBoard>
      </div>
    </template>,
  )
  const board = BoardHarness.at(ember(), role('region', { name: 'Plan' }))
  await board.lane('To do').waitForCard('Card 12')
  return board
}

module('Ember | BoardLaneHarness', function (hooks) {
  setupRenderingTest(hooks)

  test('card(title) gives the card with exactly that title', async function () {
    const lane = (await renderBoard()).lane('To do')
    await lane.cards.should.deep.equal(['Card 12', 'Card 1'])
    const card = await lane.card('Card 1')
    await card.title.should.equal('Card 1')
    await card.due.should.equal('Jan 8')
    await (await lane.card('Card 12')).due.should.equal('Feb 3')
  })

  test('select(title) clicks the card with exactly that title', async function () {
    const lane = (await renderBoard()).lane('To do')
    const focus = InlayHarness.at(ember(), testId('focus'))
    await lane.select('Card 1')
    await focus.text.should.equal('c1')
    await lane.select('Card 12')
    await focus.text.should.equal('c12')
  })
})

module('Ember | BoardHarness and the lane titles', function (hooks) {
  setupRenderingTest(hooks)

  test('header(name) gives the title of the lane with that name', async function () {
    const board = await renderBoard()
    const todo = await board.header('To do')
    await todo.label.should.equal('To do')
    await todo.cardCount.should.equal(2)
    await todo.canAdd.should.equal(false)
    const done = await board.header('Done')
    await done.label.should.equal('Done')
    await done.cardCount.should.equal(0)
    await done.canAdd.should.equal(true)
  })

  test('cardCount(name) and add(name) use the title of the lane', async function () {
    const board = await renderBoard()
    await board.cardCount('To do').should.equal(2)
    await board.cardCount('Done').should.equal(0)
    await board.add('Done')
    await board.lane('Done').waitForCard('New card 3')
    await board.cardCount('Done').should.equal(1)
    await board.lane('Done').cards.should.deep.equal(['New card 3'])
    await board.cardCount('To do').should.equal(2)
  })

  // Lattice cancels the move when the lane does not render the card at once. A lane with no card
  // and with a height of 0 renders no card.
  test('a person moves a card with the keyboard to a lane with no card', async function () {
    const board = await renderBoard()
    await board.lane('To do').press('Card 1', ' ')
    await board.lane('To do').press('Card 1', 'ArrowRight')
    await board.lane('Done').waitForCard('Card 1')
    await board.lane('Done').press('Card 1', 'Enter')
    await board.lane('Done').cards.should.deep.equal(['Card 1'])
    await board.lane('To do').cards.should.deep.equal(['Card 12'])
  })
})
