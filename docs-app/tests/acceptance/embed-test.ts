import { module, test } from 'qunit'
import { setupApplicationTest } from 'docs-app/tests/helpers'
import { visit } from '@ember/test-helpers'
import Service from '@ember/service'
import { role, testId } from '@harnessed-ts/core'
import { ember } from '@harnessed-ts/ember'
import {
  AppWindowHarness,
  BoardHarness,
  InlayHarness,
  OutlineHarness,
} from '@inlay-ts/test-support'
import { a11yAudit } from 'ember-a11y-testing/test-support'

/** The room loads its engine after the route. */
const TIMEOUT = 15000

/** The location of a demo frame on the landing page: `guide/#demo=<kind>`. */
class EmbedLocation extends Service {
  search = ''
  hash = ''
  href = 'https://ember-workbench.dev/inlay/guide/'
  setHash(hash: string) {
    this.hash = hash
  }
  onHashChange() {
    return () => {}
  }
}

const ANA = [role('group', { name: 'Pane of Ana' })]
const BEN = [role('group', { name: 'Pane of Ben' })]

/**
 * The landing page (docs/site/index.html) shows each demo in a frame of `guide/#demo=<kind>`: the
 * demo with no guide chrome and no room, so the two panes sync in the page.
 */
module('Acceptance | embed', function (hooks) {
  setupApplicationTest(hooks)

  hooks.beforeEach(function () {
    this.owner.register('service:demo-location', EmbedLocation)
  })

  test('guide/#demo=outline shows the outline of Ana and Ben, with no guide chrome and no room', async function () {
    this.owner.lookup('service:demo-location').setHash('#demo=outline')
    await visit('/')
    const panes = InlayHarness.at(ember(), testId('demo-panes'))
    await panes.self.waitFor('visible', { timeout: TIMEOUT })
    const outline = OutlineHarness.at(ember(), testId('inlay-outline'), BEN)
    await outline.titles.should.contain('Plan the release')
    await AppWindowHarness.at(ember(), testId('demo-app-window'), ANA).app.should.equal('Outline')
    await InlayHarness.at(ember(), role('navigation', { name: 'Guide' })).should.be.absent()
    await InlayHarness.at(ember(), role('button', { name: 'Start a room' })).should.be.absent()
    await InlayHarness.at(ember(), role('button', { name: 'Share' }), ANA).should.be.absent()
    await a11yAudit()
  })

  test('guide/#demo=showcase shows a meeting in progress: Ana presents the plan, and a card that she moves stays', async function () {
    this.owner.lookup('service:demo-location').setHash('#demo=showcase')
    await visit('/')
    const panes = InlayHarness.at(ember(), testId('demo-panes'))
    await panes.self.waitFor('visible', { timeout: TIMEOUT })
    const presented = InlayHarness.at(ember(), testId('demo-meeting-presented'), ANA)
    await presented.self.waitFor('visible', { timeout: TIMEOUT })
    await presented.text.should.contain('The plan')
    const call = InlayHarness.at(ember(), testId('inlay-meeting-call'), ANA)
    await call.self.waitFor('visible', { timeout: TIMEOUT })
    await InlayHarness.at(ember(), testId('inlay-meeting-prejoin'), ANA).should.be.absent()

    // The frame shows the window of Ana only, so the visitor is Ana.
    const board = BoardHarness.at(ember(), role('region', { name: 'The plan of Ana' }))
    await board.lane('Next').waitForCard('Book the venue', TIMEOUT)
    await board.drag('Book the venue', 'Done', 0)
    await board.lane('Done').cards.should.deep.equal(['Book the venue', 'Choose the date'])
    const other = BoardHarness.at(ember(), role('region', { name: 'The plan of Ben' }))
    await other.lane('Done').cards.should.deep.equal(['Book the venue', 'Choose the date'])
  })

  test('a demo that does not exist goes to the introduction', async function () {
    this.owner.lookup('service:demo-location').setHash('#demo=nothing')
    await visit('/')
    const title = InlayHarness.at(ember(), role('heading', { level: 1 }))
    await title.self.waitFor('visible', { timeout: TIMEOUT })
    await title.text.should.equal('Introduction')
  })
})
