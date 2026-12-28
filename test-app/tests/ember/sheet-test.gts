import { module, test } from 'qunit'
import { setupRenderingTest } from 'ember-qunit'
import { render } from '@ember/test-helpers'
import { ember } from '@harnessed-ts/ember'
import { role, testId } from '@harnessed-ts/core'
import { yjsEngine } from '@dovetail-ts/crdt-yjs'
import { pipe, pipeAwareness, sync } from '@inlay-ts/conformance'
import { createDoc } from '@inlay-ts/core'
import { writeSheetOps } from '@inlay-ts/lattice/sheet'
import { SheetHarness } from '@inlay-ts/test-support'
import { budgetOps, SheetPane } from '../../app/stories/lattice/sheet-pane.gts'

/** Two Yjs documents of one budget sheet in one room. */
function room() {
  const engine = yjsEngine()
  const [ana, ben] = [engine.create(), engine.create()]
  createDoc(ana, 'sheet')
  writeSheetOps(ana, budgetOps())
  sync(ana, ben)
  ana.awareness.setLocalStateField('user', { id: 'ana', name: 'Ana', color: '#1d4ed8' })
  ben.awareness.setLocalStateField('user', { id: 'ben', name: 'Ben', color: '#b91c1c' })
  const stops = [pipe(ana, ben), pipeAwareness(ana.awareness, ben.awareness)]
  return { ana, ben, stop: () => stops.forEach(stop => stop()) }
}

module('Ember | Lattice sheet on Inlay (I16)', function (hooks) {
  setupRenderingTest(hooks)

  test('a cell that one person writes shows in the sheet of the other, and IronCalc computes', async function () {
    const { ana, ben, stop } = room()
    await render(
      <template>
        <SheetPane @handle={{ana}} @label="Sheet of Ana" />
        <SheetPane @handle={{ben}} @label="Sheet of Ben" />
      </template>,
    )
    const anas = SheetHarness.at(ember(), role('group', { name: 'Sheet of Ana' }))
    const bens = SheetHarness.at(ember(), role('group', { name: 'Sheet of Ben' }))
    await anas.waitForCell('Laptops')
    await bens.waitForCell('Laptops')
    // IronCalc computes the total of the laptops: 1450 × 4.
    await bens.waitForCell('5800')
    // Ana writes a cell through her document: it shows in both sheets.
    writeSheetOps(ana, [{ type: 'setCell', sheet: 's1', row: 'r5', col: 'c1', value: 'Chairs' }])
    await bens.waitForCell('Chairs')
    await anas.cells.should.contain('Chairs')
    stop()
  })

  test('the text of an open formula shows one time, with the colours of its references', async function () {
    const { ana, stop } = room()
    await render(<template><SheetPane @handle={{ana}} @label="Sheet of Ana" /></template>)
    const sheet = SheetHarness.at(ember(), role('group', { name: 'Sheet of Ana' }))
    await sheet.waitForCell('Laptops')
    await sheet.select('Sum')
    await sheet.typeFormula('=SUM(C2:C4')
    await sheet.formulaTextLayers.should.equal(1)
    stop()
  })

  test('a document that the workbook cannot load shows an error, not an empty pane', async function () {
    const { ana, stop } = room()
    const broken = Object.assign(Object.create(ana) as typeof ana, {
      map: () => {
        throw new Error('The document is broken.')
      },
    })
    await render(<template><SheetPane @handle={{broken}} @label="Broken sheet" /></template>)
    const pane = SheetHarness.at(ember(), testId('inlay-sheet-pane'))
    await pane.waitForError()
    await pane.error.should.equal('This sheet cannot open The document is broken.')
    stop()
  })
})
