// `BoardLaneHarness` and `BoardHarness` of `@inlay-ts/test-support`, on a Lattice board with the
// Inlay cards and lane titles.
import { module, test } from 'qunit'
import { setupRenderingTest } from 'ember-qunit'
import { render } from '@ember/test-helpers'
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
const noMove = () => {}

/** Shows the id of the card that has the focus. */
class Focus {
  @tracked id = 'none'
  read = (event: FocusEvent) => {
    const option = event.target instanceof Element ? event.target.closest('[data-item-id]') : null
    this.id = option?.getAttribute('data-item-id') ?? 'none'
  }
}

async function renderBoard(focus = new Focus()) {
  await render(
    <template>
      <output data-test-focus>{{focus.id}}</output>
      <div class="inlay-board" {{on "focusin" focus.read}}>
        <LatticeBoard
          @items={{ITEMS}}
          @label="Plan"
          @laneOf={{statusOf}}
          @onMove={{noMove}}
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
          <b.Card as |item|>
            <BoardCard @title={{item.title}} @due={{item.due}} />
          </b.Card>
        </LatticeBoard>
      </div>
    </template>,
  )
  const lane = BoardHarness.at(ember(), role('region', { name: 'Plan' })).lane('To do')
  await lane.waitForCard('Card 12')
  return lane
}

module('Ember | BoardLaneHarness', function (hooks) {
  setupRenderingTest(hooks)

  test('card(title) gives the card with exactly that title', async function () {
    const lane = await renderBoard()
    await lane.cards.should.deep.equal(['Card 12', 'Card 1'])
    const card = await lane.card('Card 1')
    await card.title.should.equal('Card 1')
    await card.due.should.equal('Jan 8')
    await (await lane.card('Card 12')).due.should.equal('Feb 3')
  })

  test('select(title) clicks the card with exactly that title', async function () {
    const lane = await renderBoard()
    const focus = InlayHarness.at(ember(), testId('focus'))
    await lane.select('Card 1')
    await focus.text.should.equal('c1')
    await lane.select('Card 12')
    await focus.text.should.equal('c12')
  })
})
