import { module, test } from 'qunit'
import { setupRenderingTest } from 'ember-qunit'
import { render } from '@ember/test-helpers'
import { ember } from '@harnessed-ts/ember'
import { tracked } from '@glimmer/tracking'
import { BoardCard, BoardLaneHeader } from '@inlay-ts/ember'
import { BoardCardHarness, BoardLaneHeaderHarness, InlayHarness } from '@inlay-ts/test-support'
import { testId } from '@harnessed-ts/core'
import '@inlay-ts/ember/board.css'

const TAGS = [
  { name: 'Docs', color: '#2563eb' },
  { name: 'Q/A', color: '#059669' },
]
const JO = { name: 'Jo Grant', color: '#2563eb' }

module('Ember | <Inlay::BoardCard>', function (hooks) {
  setupRenderingTest(hooks)

  test('shows the tags, the title, the assignee and the due date', async function () {
    await render(
      <template>
        <BoardCard @title="Write the guide page" @tags={{TAGS}} @assignee={{JO}} @due="Jan 8" />
      </template>,
    )
    const card = new BoardCardHarness(ember())
    await card.title.should.equal('Write the guide page')
    await card.tags.should.deep.equal(['Docs', 'Q/A'])
    await card.assignee.should.equal('Jo Grant')
    await card.initials.should.equal('JG')
    await card.due.should.equal('Jan 8')
    await card.state.should.equal('idle')
    await card.ring.should.equal(null)
    await card.ringLabel.should.equal(null)
    await card.isDim.should.equal(false)
  })

  test('a card with only a title has no tag row, no avatar and no date', async function () {
    await render(<template><BoardCard @title="Decide the limit" /></template>)
    const card = new BoardCardHarness(ember())
    await card.title.should.equal('Decide the limit')
    await card.tags.should.deep.equal([])
    await card.assignee.should.equal(null)
    await card.due.should.equal(null)
    await InlayHarness.at(ember(), testId('inlay-board-card-tags')).should.be.absent()
  })

  test('a card that a person selects has the ring and the name tag of the person', async function () {
    await render(
      <template>
        <BoardCard @title="Show the cursors" @ring="#7c3aed" @ringLabel="Mara" @dim={{true}} />
      </template>,
    )
    const card = new BoardCardHarness(ember())
    await card.state.should.equal('selected')
    await card.ring.should.equal('#7c3aed')
    await card.ringLabel.should.equal('Mara')
    await card.isDim.should.equal(true)
  })

  test('a colour that is not a hex colour does not go into a style', async function () {
    const bad = { name: 'Eve', color: 'red; background: url(x)' }
    await render(
      <template>
        <BoardCard @title="Card" @assignee={{bad}} @ring="url(x)" @ringLabel="Eve" />
      </template>,
    )
    const card = new BoardCardHarness(ember())
    await card.ring.should.equal('#6b7280')
    await card.assignee.should.equal('Eve')
  })
})

module('Ember | <Inlay::BoardLaneHeader>', function (hooks) {
  setupRenderingTest(hooks)

  test('shows the name and the count, and the add button calls @onAdd', async function () {
    class Lane {
      @tracked count = 2
      add = () => this.count++
    }
    const lane = new Lane()
    await render(
      <template>
        <BoardLaneHeader
          @label="In review"
          @count={{lane.count}}
          @color="#d97706"
          @onAdd={{lane.add}}
        />
      </template>,
    )
    const header = new BoardLaneHeaderHarness(ember())
    await header.label.should.equal('In review')
    await header.cardCount.should.equal(2)
    await header.canAdd.should.equal(true)
    await header.add()
    await header.cardCount.should.equal(3)
  })

  test('with no @onAdd, the header has no button', async function () {
    await render(<template><BoardLaneHeader @label="Done" @count={{0}} /></template>)
    const header = new BoardLaneHeaderHarness(ember())
    await header.label.should.equal('Done')
    await header.cardCount.should.equal(0)
    await header.canAdd.should.equal(false)
  })
})
