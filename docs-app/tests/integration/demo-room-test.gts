import { module, test } from 'qunit'
import { setupRenderingTest } from 'ember-qunit'
import { render } from '@ember/test-helpers'
import Service from '@ember/service'
import Component from '@glimmer/component'
import { role, testId } from '@harnessed-ts/core'
import { ember } from '@harnessed-ts/ember'
import type { DocHandle } from '@dovetail-ts/crdt'
import { createDoc } from '@inlay-ts/core'
import { DemoHarness, InlayHarness } from '@inlay-ts/test-support'
import DemoRoom from '../../app/components/demo/room.gts'
import type { PaneLink } from '../../app/demos/room.ts'

/** The location of the page: a room on a relay. */
class TestLocation extends Service {
  search = '?relay=ws://localhost:1'
  hash = '#room=stalled-room&engine=yjs'
  href = `https://ember-workbench.dev/inlay/demos/x${this.hash}`
  setHash(hash: string) {
    this.hash = hash
  }
  onHashChange() {
    return () => {}
  }
}

const seed = (handle: DocHandle) => createDoc(handle, 'poll')

/** A page with no room. "Start a room" sets the hash and tells the room, as the browser does. */
class StartLocation extends Service {
  search = '?relay=ws://localhost:1'
  hash = ''
  href = 'https://ember-workbench.dev/inlay/demos/x'
  #listener: (() => void) | null = null
  setHash(hash: string) {
    this.hash = hash
    this.#listener?.()
  }
  onHashChange(listener: () => void) {
    this.#listener = listener
    return () => (this.#listener = null)
  }
}

/** A pane that reads its document when it goes away, as the Formwright `Form` does. */
class ReadsOnDestroy extends Component<{ Args: { handle: DocHandle } }> {
  override willDestroy() {
    super.willDestroy()
    this.args.handle.map('inlay:meta').get('kind')
  }
}

/** A relay that accepts the connection of both panes, and never sends a document. */
const connectsButNeverSyncs = (): Promise<PaneLink> => Promise.resolve({ stop: () => {} })

module('Integration | DemoRoom', function (hooks) {
  setupRenderingTest(hooks)

  hooks.beforeEach(function () {
    this.owner.register('service:demo-location', TestLocation)
  })

  test('a relay that connects but does not sync: the panes sync in the page, and the note says why', async function () {
    await render(
      <template>
        <DemoRoom
          @kind='poll'
          @seed={{seed}}
          @connect={{connectsButNeverSyncs}}
          @syncTimeout={{50}}
        />
      </template>,
    )
    const demo = DemoHarness.at(ember(), role('region', { name: 'Demo room' }))
    // The room opens its documents after the render, so wait for the panes.
    await InlayHarness.at(ember(), testId('demo-panes')).self.waitFor('visible')
    await demo.mode.should.equal('unsynced')
    await demo.note.should.equal(
      'The demo relay did not send the room in time. The two panes sync in this page only.',
    )
  })

  test('in the page only: the panes sync in the page, with no room controls and no note', async function () {
    // The hash of TestLocation has a room. A room in the page only does not join it.
    await render(
      <template>
        <DemoRoom
          @kind='poll'
          @seed={{seed}}
          @connect={{connectsButNeverSyncs}}
          @syncTimeout={{50}}
          @inPageOnly={{true}}
        />
      </template>,
    )
    const demo = DemoHarness.at(ember(), role('region', { name: 'Demo room' }))
    await InlayHarness.at(ember(), testId('demo-panes')).self.waitFor('visible')
    await demo.mode.should.equal('page')
    await InlayHarness.at(ember(), role('button', { name: 'Start a room' })).should.be.absent()
    await InlayHarness.at(ember(), testId('demo-note')).should.be.absent()
  })

  test('a new room removes the old panes with their own documents (local relay test)', async function () {
    this.owner.register('service:demo-location', StartLocation)
    await render(
      <template>
        <DemoRoom
          @kind='poll'
          @seed={{seed}}
          @connect={{connectsButNeverSyncs}}
          @syncTimeout={{50}}
          as |handle|
        >
          <ReadsOnDestroy @handle={{handle}} />
        </DemoRoom>
      </template>,
    )
    const demo = DemoHarness.at(ember(), role('region', { name: 'Demo room' }))
    await InlayHarness.at(ember(), testId('demo-panes')).self.waitFor('visible')
    await demo.start()
    await InlayHarness.at(ember(), testId('demo-panes')).self.waitFor('visible')
    await demo.mode.should.equal('unsynced')
  })
})
