import { module, test } from 'qunit'
import { setupRenderingTest } from 'ember-qunit'
import { find, render } from '@ember/test-helpers'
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

  test('shows a second line, a status with its tone, and the progress', async function () {
    const three = { done: 3, total: 5 }
    await render(
      <template>
        <BoardCard
          @title="Quote to invoice"
          @subtitle="Harbor Pantry"
          @progress={{three}}
          @status="3 of 5 parts merged"
          @statusTone="good"
          @assignee={{JO}}
        />
      </template>,
    )
    const card = new BoardCardHarness(ember())
    await card.subtitle.should.equal('Harbor Pantry')
    await card.status.should.equal('3 of 5 parts merged')
    await card.statusTone.should.equal('good')
    await card.progress.should.deep.equal({ done: 3, total: 5 })
    await card.assignee.should.equal('Jo Grant')
  })

  test('a card with no second line, status and progress does not show them', async function () {
    const none = { done: 0, total: 0 }
    await render(
      <template><BoardCard @title="Decide the limit" @subtitle="" @progress={{none}} /></template>,
    )
    const card = new BoardCardHarness(ember())
    await card.subtitle.should.equal(null)
    await card.status.should.equal(null)
    await card.statusTone.should.equal(null)
    await card.progress.should.equal(null)
  })

  test('progress shows no more parts done than there are', async function () {
    const more = { done: 9, total: 2 }
    await render(<template><BoardCard @title="Card" @progress={{more}} /></template>)
    await new BoardCardHarness(ember()).progress.should.deep.equal({ done: 2, total: 2 })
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

  test('the name of a person in the ring does not change the direction of the card', async function (assert) {
    const title = 'تصدير الطلب'
    await render(
      <template>
        <BoardCard @title={{title}} @subtitle="Harbor" @ring="#1f5fd0" @ringLabel="Bob" />
      </template>,
    )
    const card = new BoardCardHarness(ember())
    await card.title.should.equal(title)
    const directionOf = (part: string) =>
      getComputedStyle(find(`[data-test-inlay-board-card-${part}]`)!).direction
    assert.strictEqual(directionOf('title'), 'rtl')
    assert.strictEqual(directionOf('subtitle'), 'ltr')
  })

  test('shows the icon and the description of a step', async function () {
    const icon = 'data:image/gif;base64,R0lGODlhAQABAAAAACwAAAAAAQABAAA='
    await render(
      <template>
        <BoardLaneHeader
          @label="Building"
          @count={{3}}
          @icon={{icon}}
          @description="Pull requests"
        />
      </template>,
    )
    const header = new BoardLaneHeaderHarness(ember())
    await header.label.should.equal('Building')
    await header.cardCount.should.equal(3)
    await header.description.should.equal('Pull requests')
    await header.icon.should.equal(icon)
  })

  test('with no @onAdd, the header has no button', async function () {
    await render(<template><BoardLaneHeader @label="Done" @count={{0}} /></template>)
    const header = new BoardLaneHeaderHarness(ember())
    await header.label.should.equal('Done')
    await header.cardCount.should.equal(0)
    await header.canAdd.should.equal(false)
    await header.description.should.equal(null)
    await header.icon.should.equal(null)
  })
})
