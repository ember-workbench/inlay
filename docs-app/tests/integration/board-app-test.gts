// The Board app on a document that the test writes: the room and the panes of the board demo
// (`BoardDemo`), with a seed of the test. The demo page has no control that writes a tag out of
// the palette, so these cases cannot start from the page.
import { module, test } from 'qunit'
import { render } from '@ember/test-helpers'
import Service from '@ember/service'
import { role, testId } from '@harnessed-ts/core'
import { ember } from '@harnessed-ts/ember'
import type { DocHandle } from '@dovetail-ts/crdt'
import { openDoc } from '@inlay-ts/core'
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
const windowOfAna = () => AppWindowHarness.at(ember(), testId('demo-app-window'), ANA)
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
    await (await ben.card('Move the old cards')).tags.should.deep.equal(['Legacy', 'Docs'])

    // The tags of the palette come first, in the order of the palette. Then the other tags.
    await windowOfAna().toggle('Site')
    await (await ana.card('Move the old cards')).tags.should.deep.equal(['Docs', 'Site', 'Legacy'])
    await (await ben.card('Move the old cards')).tags.should.deep.equal(['Docs', 'Site', 'Legacy'])

    await windowOfAna().toggle('Docs')
    await (await ana.card('Move the old cards')).tags.should.deep.equal(['Site', 'Legacy'])
    await (await ben.card('Move the old cards')).tags.should.deep.equal(['Site', 'Legacy'])
  })
})
