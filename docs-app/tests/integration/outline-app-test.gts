// The Outline app on two documents with no link: each person writes offline, and `sync` merges the
// two documents after the step, as when two people write at the same time.
import { module, test } from 'qunit'
import { render, settled } from '@ember/test-helpers'
import { role, testId } from '@harnessed-ts/core'
import { ember } from '@harnessed-ts/ember'
import type { DocHandle } from '@dovetail-ts/crdt'
import { yjsEngine } from '@dovetail-ts/crdt-yjs'
import { sync } from '@inlay-ts/conformance'
import { createDoc } from '@inlay-ts/core'
import { InlayHarness, OutlineHarness } from '@inlay-ts/test-support'
import { setupRenderingTest } from 'docs-app/tests/helpers'
import { OutlinePane } from '../../app/components/demo/outline-app.gts'

const ANA = [role('group', { name: 'Pane of Ana' })]
const BEN = [role('group', { name: 'Pane of Ben' })]
const BOTH = [ANA, BEN]
const outlineOf = (pane: typeof ANA) => OutlineHarness.at(ember(), testId('inlay-outline'), pane)
const press = (pane: typeof ANA, name: string) =>
  InlayHarness.at(ember(), role('button', { name, exact: true }), pane).self.click()

const seedPlan = (handle: DocHandle) => {
  const items = createDoc(handle, 'outline')
  items.put({ id: 'plan', title: 'Plan' })
  items.put({ id: 'prd', title: 'Write the PRD' }, { parent: 'plan' })
  items.put({ id: 'ship', title: 'Ship' })
}

/** Two panes of one outline with no link. Gives the function that merges the two documents. */
async function renderOffline(seed: (handle: DocHandle) => void = seedPlan) {
  const engine = yjsEngine()
  const ana = engine.create()
  seed(ana)
  const ben = engine.load(ana.snapshot())
  await render(
    <template>
      <div role='group' aria-label='Pane of Ana'><OutlinePane @handle={{ana}} @name='Ana' /></div>
      <div role='group' aria-label='Pane of Ben'><OutlinePane @handle={{ben}} @name='Ben' /></div>
    </template>,
  )
  return async () => {
    sync(ana, ben)
    await settled()
  }
}

module('Integration | the Outline app', function (hooks) {
  setupRenderingTest(hooks)

  test('Ana deletes an item with children while Ben writes in it, and the undo keeps the text of Ben', async function () {
    const merge = await renderOffline()
    await outlineOf(BEN).press('Write the PRD', 'Enter')
    await outlineOf(BEN).write('Write the plan')
    await outlineOf(BEN).key('Escape')
    await outlineOf(ANA).focus('Plan')
    await press(ANA, 'Delete')
    await merge()
    await outlineOf(ANA).lines.should.deep.equal(['Ship'])
    await InlayHarness.at(ember(), role('group', { name: 'Deleted' }), ANA).text.should.contain(
      '“Plan” is deleted',
    )
    await press(ANA, 'Undo')
    await merge()
    for (const pane of BOTH) {
      const lines = await outlineOf(pane).lines()
      if (!lines.includes('Plan')) throw new Error(`The item is not back: ${lines.join()}`)
    }
    await outlineOf(BEN).lines.should.deep.equal(await outlineOf(ANA).lines())
  })

  test('two people who add an item at the same time each keep their item', async function () {
    const merge = await renderOffline()
    for (const [pane, title] of [
      [ANA, 'From Ana'],
      [BEN, 'From Ben'],
    ] as const) {
      await press(pane, 'Add an item')
      await outlineOf(pane).write(title)
      await outlineOf(pane).key('Escape')
    }
    await merge()
    const [ana, ben] = [await outlineOf(ANA).titles(), await outlineOf(BEN).titles()]
    for (const title of ['From Ana', 'From Ben'])
      if (!ana.includes(title)) throw new Error(`The item "${title}" is lost.`)
    if (ana.join() !== ben.join()) throw new Error('The two outlines are different.')
  })

  test('the tools move the selected item, and a tool that cannot work is off', async function () {
    const merge = await renderOffline()
    await outlineOf(ANA).focus('Ship')
    const down = InlayHarness.at(ember(), role('button', { name: 'Move down' }), ANA)
    await down.self.attribute('disabled').should.not.equal(null)
    await press(ANA, 'Move in')
    await merge()
    for (const pane of BOTH)
      await outlineOf(pane).lines.should.deep.equal(['Plan', '  Write the PRD', '  Ship'])
    await press(ANA, 'Move up')
    await merge()
    for (const pane of BOTH)
      await outlineOf(pane).lines.should.deep.equal(['Plan', '  Ship', '  Write the PRD'])
  })

  test('an empty outline says how to start, and its button starts the first item', async function () {
    const merge = await renderOffline(handle => void createDoc(handle, 'outline'))
    const empty = InlayHarness.at(ember(), testId('doc-empty'), ANA)
    await empty.text.should.contain('No items yet')
    await InlayHarness.at(ember(), role('button', { name: 'Add item' }), [
      ...ANA,
      testId('doc-empty'),
    ]).self.click()
    await outlineOf(ANA).editing.should.equal('')
    await outlineOf(ANA).write('The first')
    await outlineOf(ANA).key('Escape')
    await merge()
    await outlineOf(BEN).titles.should.deep.equal(['The first'])
  })
})
