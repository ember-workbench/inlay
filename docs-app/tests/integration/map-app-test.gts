// The Map app on two documents with no link: each person works offline, and `sync` merges the two
// documents after the step, as when two people work at the same time.
import { module, test } from 'qunit'
import { render, settled, waitUntil } from '@ember/test-helpers'
import { role, testId } from '@harnessed-ts/core'
import { ember } from '@harnessed-ts/ember'
import type { DocHandle } from '@dovetail-ts/crdt'
import { yjsEngine } from '@dovetail-ts/crdt-yjs'
import { sync } from '@inlay-ts/conformance'
import { createDoc } from '@inlay-ts/core'
import { AppWindowHarness, InlayHarness, MapHarness, MapToolsHarness } from '@inlay-ts/test-support'
import { setupRenderingTest } from 'docs-app/tests/helpers'
import MapPane, { seedMap } from '../../app/components/demo/map-app.gts'

const ANA = [role('group', { name: 'Pane of Ana' })]
const BEN = [role('group', { name: 'Pane of Ben' })]
const BOTH = [ANA, BEN]
const windowOf = (pane: typeof ANA) => AppWindowHarness.at(ember(), testId('demo-app-window'), pane)
const mapOf = (pane: typeof ANA) => MapHarness.at(ember(), testId('inlay-map'), pane)
const listOf = (pane: typeof ANA) => MapToolsHarness.at(ember(), testId('inlay-map-tools'), pane)

/** Two panes of one map with no link. Gives the function that merges the two documents. */
async function renderOffline(seed: (handle: DocHandle) => void = seedMap) {
  const engine = yjsEngine()
  const ana = engine.create()
  seed(ana)
  const ben = engine.load(ana.snapshot())
  await render(
    <template>
      <div role='group' aria-label='Pane of Ana'><MapPane @handle={{ana}} @label='Map A' /></div>
      <div role='group' aria-label='Pane of Ben'><MapPane @handle={{ben}} @label='Map B' /></div>
    </template>,
  )
  return async () => {
    sync(ana, ben)
    await settled()
  }
}

module('Integration | the Map app', function (hooks) {
  setupRenderingTest(hooks)

  test('a row of the list selects its feature and moves the map to it', async function () {
    await renderOffline()
    await listOf(ANA).selected.should.deep.equal([])
    await listOf(ANA).deletes.should.equal(null)
    await listOf(ANA).select('Lunch')
    await listOf(ANA).selected.should.deep.equal(['Lunch'])
    await listOf(ANA).deletes.should.equal('Delete Lunch')
    await mapOf(ANA).centre.should.equal('-123.12, 49.29')
    // The map of Ben does not move, and Ben has no selection.
    await listOf(BEN).selected.should.deep.equal([])
  })

  test('Ana deletes a feature with its button, and the undo gives it back to the two people', async function () {
    const merge = await renderOffline()
    await listOf(ANA).select('Venue area')
    await listOf(ANA).remove()
    await merge()
    for (const pane of BOTH)
      await listOf(pane).names.should.deep.equal(['Walk from the station', 'Lunch'])
    const message = role('group', { name: 'Deleted' })
    await InlayHarness.at(ember(), message, ANA).text.should.contain('“Venue area” is deleted')
    await InlayHarness.at(ember(), role('button', { name: 'Undo' }), [...ANA, message]).self.click()
    await merge()
    for (const pane of BOTH) await listOf(pane).names.should.contain('Venue area')
  })

  test('the undo of Ana keeps the delete of Ben', async function () {
    const merge = await renderOffline()
    await listOf(ANA).select('Venue area')
    await listOf(ANA).remove()
    await listOf(BEN).select('Lunch')
    await listOf(BEN).remove()
    await merge()
    for (const pane of BOTH) await listOf(pane).names.should.deep.equal(['Walk from the station'])
    await windowOf(ANA).press('Undo')
    await merge()
    for (const pane of BOTH) {
      await listOf(pane).names.should.contain('Venue area')
      await listOf(pane).names.should.not.contain('Lunch')
    }
  })

  test('an empty map says how to start, and its button takes the Point tool', async function () {
    await renderOffline(handle => void createDoc(handle, 'map'))
    const empty = InlayHarness.at(ember(), testId('doc-empty'), ANA)
    await empty.text.should.contain('Nothing on the map yet')
    await windowOf(ANA).press('Add a point')
    await listOf(ANA).pressed.should.deep.equal(['Point'])
    await empty.should.be.absent()
  })

  test('a map that does not load says so, and the list keeps the features', async function () {
    const handle = yjsEngine().create()
    seedMap(handle)
    // A style that is not there: the map asks this page for it, and not a service.
    await render(
      <template>
        <div role='group' aria-label='Pane of Ana'>
          <MapPane @handle={{handle}} @label='Map A' @mapStyle='/no-such-style.json' />
        </div>
      </template>,
    )
    await waitUntil(async () => (await mapOf(ANA).fault()) !== '', { timeout: 10_000 })
    await mapOf(ANA).fault.should.equal('The map did not load')
    await listOf(ANA).total.should.equal('3')
    await listOf(ANA).select('Lunch')
    await listOf(ANA).selected.should.deep.equal(['Lunch'])
  })

  test('the streets have the scheme of the page, and a new scheme keeps the camera', async function () {
    const page = document.documentElement
    const wasDark = page.classList.contains('dark')
    const handle = yjsEngine().create()
    seedMap(handle)
    const asked: string[] = []
    const service = (scheme: string) => {
      asked.push(scheme)
      return `data:application/json,{"version":8,"name":"${scheme}","sources":{},"layers":[]}`
    }
    try {
      page.classList.remove('dark')
      await render(
        <template>
          <div role='group' aria-label='Pane of Ana'>
            <MapPane @handle={{handle}} @label='Map A' @service={{service}} />
          </div>
        </template>,
      )
      await listOf(ANA).select('Lunch')
      await mapOf(ANA).centre.should.equal('-123.12, 49.29')
      await waitUntil(() => asked.length > 0 && asked.every(scheme => scheme === 'light'))
      page.classList.add('dark')
      await waitUntil(() => asked.includes('dark'))
      await settled()
      await mapOf(ANA).centre.should.equal('-123.12, 49.29')
      await listOf(ANA).total.should.equal('3')
      await mapOf(ANA).fault.should.equal('')
    } finally {
      page.classList.toggle('dark', wasDark)
    }
  })
})
