// The Board app on a document that the test writes: the room and the panes of the board demo
// (`BoardDemo`), with a seed of the test. The demo page has no control that writes a tag out of
// the palette, so these cases cannot start from the page.
import { module, test } from 'qunit'
import { render, settled } from '@ember/test-helpers'
import Service from '@ember/service'
import { role, testId } from '@harnessed-ts/core'
import { ember } from '@harnessed-ts/ember'
import type { DocHandle } from '@dovetail-ts/crdt'
import { yjsEngine } from '@dovetail-ts/crdt-yjs'
import { sync } from '@inlay-ts/conformance'
import { createDoc, openDoc } from '@inlay-ts/core'
import { board } from '@inlay-ts/lattice'
import { AppWindowHarness, BoardHarness, InlayHarness } from '@inlay-ts/test-support'
import { setupRenderingTest } from 'docs-app/tests/helpers'
import { BoardAppPane, seedBoard } from '../../app/components/demo/rich.gts'
import DemoRoom from '../../app/components/demo/room.gts'

/** A page with no room: the two panes sync in the page, with no network. */
class TestLocation extends Service {
  search = ''
  hash = ''
  href = 'https://ember-workbench.dev/inlay/demos/x'
  setHash(hash: string) {
    this.hash = hash
  }
  onHashChange() {
    return () => {}
  }
}

/** The sample board, and a card from an old document: `Legacy` is not a tag of the palette. */
const seed = (handle: DocHandle) => {
  seedBoard(handle)
  board(openDoc(handle, 'board'), { lane: 'status' }).add({
    id: 'old',
    title: 'Move the old cards',
    status: 'doing',
    tags: ['Legacy', 'Docs'],
  })
}

const ANA = [role('group', { name: 'Pane of Ana' })]
const BEN = [role('group', { name: 'Pane of Ben' })]
const windowOfAna = () => AppWindowHarness.at(ember(), testId('demo-app-window'), ANA)
const windowOfBen = () => AppWindowHarness.at(ember(), testId('demo-app-window'), BEN)
const boardOf = (name: string) => BoardHarness.at(ember(), role('region', { name }))

module('Integration | the Board app', function (hooks) {
  setupRenderingTest(hooks)

  hooks.beforeEach(function () {
    this.owner.register('service:demo-location', TestLocation)
  })

  test('a tag that is not in the palette stays on the card after a change of a different tag', async function () {
    await render(
      <template>
        <DemoRoom @kind='board' @seed={{seed}} as |handle name|>
          <BoardAppPane @handle={{handle}} @name={{name}} />
        </DemoRoom>
      </template>,
    )
    await InlayHarness.at(ember(), testId('demo-panes')).self.waitFor('visible')
    const ana = boardOf('Lanes of Ana').lane('Doing')
    const ben = boardOf('Lanes of Ben').lane('Doing')
    await ana.waitForCard('Move the old cards')
    await ana.select('Move the old cards')
    // The tags of the palette come first, in the order of the palette. Then the other tags.
    await (await ben.card('Move the old cards')).tags.should.deep.equal(['Docs', 'Legacy'])

    // A change writes only the field of its tag. The tags list of the old card stays.
    await windowOfAna().enter('Add a tag', 'Site')
    await (await ana.card('Move the old cards')).tags.should.deep.equal(['Docs', 'Site', 'Legacy'])
    await (await ben.card('Move the old cards')).tags.should.deep.equal(['Docs', 'Site', 'Legacy'])

    await windowOfAna().press('Remove the tag Docs')
    await (await ana.card('Move the old cards')).tags.should.deep.equal(['Site', 'Legacy'])
    await (await ben.card('Move the old cards')).tags.should.deep.equal(['Site', 'Legacy'])
  })

  /**
   * Two panes of one document with no link: each person writes offline, and `sync` merges the two
   * documents after the step. This is the same as two people who write at the same time.
   */
  async function renderOffline(seedOf = seedBoard): Promise<() => Promise<void>> {
    const engine = yjsEngine()
    const anaDoc = engine.create()
    seedOf(anaDoc)
    const benDoc = engine.load(anaDoc.snapshot())
    await render(
      <template>
        <div role='group' aria-label='Pane of Ana'>
          <BoardAppPane @handle={{anaDoc}} @name='Ana' />
        </div>
        <div role='group' aria-label='Pane of Ben'>
          <BoardAppPane @handle={{benDoc}} @name='Ben' />
        </div>
      </template>,
    )
    return async () => {
      sync(anaDoc, benDoc)
      await settled()
    }
  }

  test('a move and a change of the title at the same time: the two panes keep the two changes', async function () {
    const merge = await renderOffline()
    await boardOf('Lanes of Ana').lane('To do').select('Ship the demos')
    await boardOf('Lanes of Ben').lane('To do').select('Ship the demos')

    await windowOfAna().choose('Lane', 'doing')
    await windowOfBen().fill('Card title', 'Ship all the demos')
    await merge()

    for (const name of ['Lanes of Ana', 'Lanes of Ben']) {
      await boardOf(name).lane('Doing').waitForCard('Ship all the demos')
      await boardOf(name).lane('To do').cards.should.not.contain('Ship the demos')
    }
  })

  test('a move and a change of a tag at the same time: the two panes keep the two changes', async function () {
    const merge = await renderOffline()
    await boardOf('Lanes of Ana').lane('To do').select('Ship the demos')
    await boardOf('Lanes of Ben').lane('To do').select('Ship the demos')

    await windowOfAna().choose('Lane', 'done')
    await windowOfBen().enter('Add a tag', 'Docs')
    await merge()

    for (const name of ['Lanes of Ana', 'Lanes of Ben']) {
      const done = boardOf(name).lane('Done')
      await done.waitForCard('Ship the demos')
      await (await done.card('Ship the demos')).tags.should.deep.equal(['Docs', 'Site', 'Q/A'])
    }
  })

  test('two changes of two different tags of one card at the same time: the two panes keep the two changes', async function () {
    const merge = await renderOffline()
    await boardOf('Lanes of Ana').lane('To do').select('Ship the demos')
    await boardOf('Lanes of Ben').lane('To do').select('Ship the demos')

    await windowOfAna().enter('Add a tag', 'Docs')
    await windowOfBen().press('Remove the tag Q/A')
    await merge()

    for (const name of ['Lanes of Ana', 'Lanes of Ben']) {
      const todo = boardOf(name).lane('To do')
      await (await todo.card('Ship the demos')).tags.should.deep.equal(['Docs', 'Site'])
    }

    // A second pair of changes, now on the tag fields of the card.
    await windowOfAna().enter('Add a tag', 'Relay')
    await windowOfBen().press('Remove the tag Site')
    await merge()

    for (const name of ['Lanes of Ana', 'Lanes of Ben']) {
      const todo = boardOf(name).lane('To do')
      await (await todo.card('Ship the demos')).tags.should.deep.equal(['Docs', 'Relay'])
    }
  })

  test('two changes of two different tags of an old card at the same time: no change is lost', async function () {
    const merge = await renderOffline(seed)
    await boardOf('Lanes of Ana').lane('Doing').select('Move the old cards')
    await boardOf('Lanes of Ben').lane('Doing').select('Move the old cards')

    // Each person writes only the field of one tag, so no change is lost.
    await windowOfAna().enter('Add a tag', 'Site')
    await windowOfBen().press('Remove the tag Docs')
    await merge()

    for (const name of ['Lanes of Ana', 'Lanes of Ben']) {
      const doing = boardOf(name).lane('Doing')
      await (await doing.card('Move the old cards')).tags.should.deep.equal(['Site', 'Legacy'])
    }
  })

  test('a change of the assignee and a move at the same time: the two panes keep the two changes', async function () {
    const merge = await renderOffline()
    await boardOf('Lanes of Ana').lane('To do').select('Ship the demos')
    await boardOf('Lanes of Ben').lane('To do').select('Ship the demos')

    await windowOfAna().choose('Owner', 'Mara Kim')
    await windowOfBen().choose('Lane', 'done')
    await merge()

    for (const name of ['Lanes of Ana', 'Lanes of Ben']) {
      const done = boardOf(name).lane('Done')
      await done.waitForCard('Ship the demos')
      await (await done.card('Ship the demos')).assignee.should.equal('Mara Kim')
    }
  })

  test('a delete and a change of the title at the same time: the undo gives the card back with the new title', async function () {
    const merge = await renderOffline()
    await boardOf('Lanes of Ana').lane('To do').select('Ship the demos')
    await boardOf('Lanes of Ben').lane('To do').select('Ship the demos')
    await windowOfAna().press('Delete card')
    await windowOfBen().fill('Card title', 'Ship all the demos')
    await merge()
    for (const name of ['Lanes of Ana', 'Lanes of Ben'])
      await boardOf(name)
        .lane('To do')
        .cards.should.deep.equal(['Record the demo video', 'Write the release notes'])

    await windowOfAna().press('Undo')
    await merge()
    for (const name of ['Lanes of Ana', 'Lanes of Ben'])
      await boardOf(name)
        .lane('To do')
        .cards.should.deep.equal([
          'Ship all the demos',
          'Record the demo video',
          'Write the release notes',
        ])
  })

  test('the undo of Ana does not take back what Ben does after it', async function () {
    const merge = await renderOffline()
    await boardOf('Lanes of Ana').lane('To do').select('Ship the demos')
    await windowOfAna().press('Delete card')
    await merge()
    await boardOf('Lanes of Ben').lane('To do').select('Record the demo video')
    await windowOfBen().press('Delete card')
    await merge()
    await windowOfAna().press('Undo')
    await merge()
    for (const name of ['Lanes of Ana', 'Lanes of Ben'])
      await boardOf(name)
        .lane('To do')
        .cards.should.deep.equal(['Ship the demos', 'Write the release notes'])
  })

  test('an empty board says how to start, and New card opens the editor of the card', async function () {
    await renderOffline(handle => void createDoc(handle, 'board'))
    const empty = InlayHarness.at(ember(), testId('doc-empty'), ANA)
    await empty.text.should.contain('No cards yet')
    await InlayHarness.at(ember(), role('button', { name: 'New card' }), [
      ...ANA,
      testId('doc-empty'),
    ]).self.click()
    await boardOf('Lanes of Ana').lane('To do').waitForCard('Card 1')
    await windowOfAna().field('Card title').should.equal('Card 1')
    await empty.should.be.absent()
  })

  test('a move and a change of the due date at the same time: the two panes keep the two changes', async function () {
    const merge = await renderOffline()
    await boardOf('Lanes of Ana').lane('To do').select('Ship the demos')
    await boardOf('Lanes of Ben').lane('To do').select('Ship the demos')

    await windowOfAna().choose('Lane', 'doing')
    await windowOfBen().fill('Due', '2027-02-01')
    await merge()

    for (const name of ['Lanes of Ana', 'Lanes of Ben']) {
      const doing = boardOf(name).lane('Doing')
      await doing.waitForCard('Ship the demos')
      await (await doing.card('Ship the demos')).due.should.equal('Feb 1')
    }
  })
})
