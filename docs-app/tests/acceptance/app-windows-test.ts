import { module, test } from 'qunit'
import { setupApplicationTest } from 'docs-app/tests/helpers'
import { visit } from '@ember/test-helpers'
import Service from '@ember/service'
import { role, testId } from '@harnessed-ts/core'
import { ember } from '@harnessed-ts/ember'
import { AppWindowHarness, InlayHarness } from '@inlay-ts/test-support'

/** Kolay loads the prose of a page after the route, and the room loads its engine after that. */
const TIMEOUT = 15000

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

const ANA = [role('group', { name: 'Pane of Ana' })]
const BEN = [role('group', { name: 'Pane of Ben' })]

const windowOf = (pane: typeof ANA) => AppWindowHarness.at(ember(), testId('demo-app-window'), pane)

/** The demo page of each kind that is not an office app: its app, and the name of its file. */
const WINDOWS: Record<string, [app: string, file: string]> = {
  outline: ['Outline', 'Release plan'],
  poll: ['Poll', 'Team lunch'],
  form: ['Form', 'Team lunch'],
  whiteboard: ['Whiteboard', 'Release ideas'],
  code: ['Code', 'inlay-demo'],
  map: ['Map', 'Offsite plan'],
  meeting: ['Meeting', 'Weekly'],
}

module('Acceptance | app windows of the demos', function (hooks) {
  setupApplicationTest(hooks)

  hooks.beforeEach(function () {
    this.owner.register('service:demo-location', TestLocation)
  })

  for (const [kind, [app, file]] of Object.entries(WINDOWS)) {
    test(`${kind}: each pane is a ${app} window with the file name and the two people`, async function () {
      await visit(`/demos/${kind}`)
      await InlayHarness.at(ember(), testId('demo-panes')).self.waitFor('visible', {
        timeout: TIMEOUT,
      })
      for (const pane of [ANA, BEN]) {
        await windowOf(pane).app.should.equal(app)
        await windowOf(pane).title.should.equal(file)
      }
      await windowOf(ANA).people.should.deep.equal(['Ana', 'Ben'])
      await windowOf(BEN).people.should.deep.equal(['Ben', 'Ana'])
    })
  }
})
