import { module, test } from 'qunit'
import { yjsEngine } from '@dovetail-ts/crdt-yjs'
import { sync } from '@inlay-ts/conformance'
import { createDoc, openDoc } from '@inlay-ts/core'
import { board } from '@inlay-ts/lattice'
import { addCard } from 'docs-app/components/demo/board-data'

const titles = (cards: ReturnType<typeof board>) =>
  cards
    .items()
    .map(card => String(card['title']))
    .sort()

module('Unit | the add control of a board', function () {
  test('two people who add a card at the same time each keep their card', function (assert) {
    const engine = yjsEngine()
    const ana = engine.create()
    const ben = engine.create()
    createDoc(ana, 'board')
    const anaCards = board(openDoc(ana, 'board'), { lane: 'status' })
    anaCards.add({ id: 'c1', title: 'Write the PRD', status: 'todo' })
    sync(ana, ben)
    const benCards = board(openDoc(ben, 'board'), { lane: 'status' })

    // The two documents are not in sync during the two adds, as on a slow network.
    const first = addCard(anaCards, 'todo')
    const second = addCard(benCards, 'done')
    sync(ana, ben)

    assert.notStrictEqual(first, second, 'each new card has its own id')
    assert.deepEqual(titles(anaCards), ['Card 2', 'Card 2', 'Write the PRD'])
    assert.deepEqual(titles(benCards), ['Card 2', 'Card 2', 'Write the PRD'])
    ana.destroy()
    ben.destroy()
  })

  test('a new card has the title with the next number, and it is in the lane of the control', function (assert) {
    const handle = yjsEngine().create()
    createDoc(handle, 'board')
    const cards = board(openDoc(handle, 'board'), { lane: 'status' })
    cards.add({ id: 'c1', title: 'Write the PRD', status: 'todo' })
    const id = addCard(cards, 'done')
    const card = cards.items().find(item => item.id === id)
    assert.strictEqual(card?.['title'], 'Card 2')
    assert.strictEqual(card?.['status'], 'done')
    handle.destroy()
  })
})
