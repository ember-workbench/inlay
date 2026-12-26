// The Sheets app on two documents: the tools of one person, the merge of two changes, and an undo
// that takes back only the change of its person.
import { module, test } from 'qunit'
import { render, settled, waitUntil } from '@ember/test-helpers'
import { role, testId } from '@harnessed-ts/core'
import { ember } from '@harnessed-ts/ember'
import type { DocHandle } from '@dovetail-ts/crdt'
import { yjsEngine } from '@dovetail-ts/crdt-yjs'
import { sync } from '@inlay-ts/conformance'
import { createDoc, openDoc } from '@inlay-ts/core'
import { writeSheetOps } from '@inlay-ts/lattice/sheet'
import type { SheetHandle } from '@inlay-ts/lattice/sheet'
import { InlayHarness, SheetHarness, ToolRowHarness } from '@inlay-ts/test-support'
import { setupRenderingTest } from 'docs-app/tests/helpers'
import { SheetPane, budgetOps, emptySheet } from '../../app/components/demo/sheet-pane.gts'

const ANA = [role('group', { name: 'Pane of Ana' })]
const BEN = [role('group', { name: 'Pane of Ben' })]
const sheetOf = (pane: typeof ANA, name: string) =>
  SheetHarness.at(ember(), role('group', { name: `Sheet of ${name}` }), pane)
const button = (pane: typeof ANA, name: string) =>
  InlayHarness.at(ember(), role('button', { name }), pane).self
const choose = async (pane: typeof ANA, menu: string, item: string) => {
  await button(pane, menu).click()
  await InlayHarness.at(ember(), role('menuitemradio', { name: item })).self.click()
}

const seedBudget = (handle: DocHandle) => {
  createDoc(handle, 'sheet')
  writeSheetOps(openDoc(handle, 'sheet'), budgetOps())
}

async function renderOffline(seed: (handle: DocHandle) => void = seedBudget) {
  const engine = yjsEngine()
  const ana = engine.create()
  seed(ana)
  const ben = engine.load(ana.snapshot())
  const [one, two] = [ana, ben] as unknown as [SheetHandle, SheetHandle]
  await render(
    <template>
      <div role='group' aria-label='Pane of Ana'>
        <SheetPane @handle={{one}} @label='Sheet of Ana' />
      </div>
      <div role='group' aria-label='Pane of Ben'>
        <SheetPane @handle={{two}} @label='Sheet of Ben' />
      </div>
    </template>,
  )
  return async () => {
    sync(ana, ben)
    await settled()
  }
}

/** Waits for a style of a cell: the document and the worker need a moment. */
const waitForStyle = (sheet: SheetHarness, cell: string, property: string, value: string) =>
  waitUntil(async () => (await sheet.cellStyle(cell, property)) === value, { timeout: 10_000 })

module('Integration | the Sheets app', function (hooks) {
  setupRenderingTest(hooks)

  test('money has its currency, and Bold and Align of two people both stay', async function () {
    const merge = await renderOffline()
    const [ana, ben] = [sheetOf(ANA, 'Ana'), sheetOf(BEN, 'Ben')]
    await ana.waitForCell('$1,450.00')
    await ben.waitForCell('$1,450.00')
    await ana.select('Laptops')
    await button(ANA, 'Bold').click()
    await waitForStyle(ana, 'Laptops', 'font-weight', '700')
    await ToolRowHarness.at(ember(), role('toolbar'), ANA).pressed.should.deep.equal(['Bold'])
    await ben.select('Monitors')
    await choose(BEN, 'Align', 'Right')
    await merge()
    for (const sheet of [ana, ben]) {
      await waitForStyle(sheet, 'Laptops', 'font-weight', '700')
      await waitForStyle(sheet, 'Monitors', 'text-align', 'right')
    }
    // The undo of Ana takes back her Bold, and the change of Ben stays.
    await button(ANA, 'Undo').click()
    await merge()
    for (const sheet of [ana, ben]) {
      await waitForStyle(sheet, 'Laptops', 'font-weight', '400')
      await waitForStyle(sheet, 'Monitors', 'text-align', 'right')
    }
  })

  test('the format menu has Currency first, and it changes the cell for the two people', async function () {
    const merge = await renderOffline()
    const [ana, ben] = [sheetOf(ANA, 'Ana'), sheetOf(BEN, 'Ben')]
    await ana.waitForCell('$1,450.00')
    await ana.select('6')
    await button(ANA, 'Number format: General').click()
    const items = InlayHarness.at(ember(), role('menu')).text
    await items.should.match(/^\s*Currency/)
    await InlayHarness.at(ember(), role('menuitemradio', { name: 'Currency' })).self.click()
    await ana.waitForCell('$6.00')
    await merge()
    await ben.waitForCell('$6.00')
  })

  test('an empty sheet says how to start', async function () {
    await renderOffline(handle => {
      createDoc(handle, 'sheet')
      writeSheetOps(openDoc(handle, 'sheet'), [emptySheet('Sheet 1')])
    })
    const empty = InlayHarness.at(ember(), testId('doc-empty'), ANA)
    await empty.self.waitFor('visible', { timeout: 30_000 })
    await empty.text.should.contain('An empty sheet')
  })
})
