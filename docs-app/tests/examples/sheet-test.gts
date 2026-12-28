// The samples of kinds/sheet.md. Each region is a code block of that page, and
// tests/unit/samples-test.ts checks that the page shows the code that runs here.
import { module, test } from 'qunit'
import { setupRenderingTest } from 'ember-qunit'
import { render } from '@ember/test-helpers'
import Component from '@glimmer/component'
import { tracked } from '@glimmer/tracking'
import { registerDestructor } from '@ember/destroyable'
import type Owner from '@ember/owner'
import { role } from '@harnessed-ts/core'
import { ember } from '@harnessed-ts/ember'
import { Alert } from '@ember-joinery/ember'
import { EditController } from '@ember-lattice/editing'
import { createWorkerEngine } from '@ember-lattice/formula-ironcalc'
import { Workbook } from '@ember-lattice/sheet'
import { LatticeSheet, sheetCellEdit } from '@ember-lattice/sheet/surface'
import { yjsEngine } from '@dovetail-ts/crdt-yjs'
import { pipe, pipeAwareness, sync } from '@inlay-ts/conformance'
import { createDoc, openDoc } from '@inlay-ts/core'
import { readSheet, sheetCollab, writeSheetOps } from '@inlay-ts/lattice/sheet'
import type { InlaySheetCollab, SheetHandle } from '@inlay-ts/lattice/sheet'
import { SheetHarness } from '@inlay-ts/test-support'
// The layout of the sheet. An app loads the styles of `@ember-lattice/theme`.
import '../../app/components/demo/lattice-sheet.css'

// #region component
class SharedSheet extends Component<{ Args: { handle: SheetHandle; label: string } }> {
  readonly worker = new Worker(new URL('../../workers/ironcalc.worker.ts', import.meta.url), {
    type: 'module',
  })
  readonly book = new Workbook(createWorkerEngine(this.worker))
  readonly editing = new EditController({ onCellEdit: sheetCellEdit })
  @tracked collab: InlaySheetCollab | null = null
  @tracked error: string | null = null

  constructor(owner: Owner, args: { handle: SheetHandle; label: string }) {
    super(owner, args)
    registerDestructor(this, () => {
      this.collab?.destroy()
      this.worker.terminate()
    })
    // A document that IronCalc refuses shows an error, not an empty pane.
    void Promise.resolve()
      .then(() => this.book.load(readSheet(args.handle)))
      .then(() => {
        if (!this.isDestroying) this.collab = sheetCollab(args.handle, this.book)
      })
      .catch((error: unknown) => {
        if (!this.isDestroying) this.error = error instanceof Error ? error.message : String(error)
      })
  }

  <template>
    <div class='inlay-sheet-pane' data-test-inlay-sheet-pane>
      {{#if this.error}}
        <Alert @variant='destructive' data-test-inlay-sheet-error as |a|>
          <a.Title>This sheet cannot open</a.Title>
          <a.Description>{{this.error}}</a.Description>
        </Alert>
      {{else if this.collab}}
        <LatticeSheet
          @workbook={{this.book}}
          @label={{@label}}
          @editing={{this.editing}}
          @collab={{this.collab}}
        />
      {{/if}}
    </div>
  </template>
}
// #endregion

module('Guide | sheet', function (hooks) {
  setupRenderingTest(hooks)

  test('two sheets on one sheet document', async function () {
    const engine = yjsEngine()
    const peer = engine.create()
    // #region create
    const handle = engine.create()
    createDoc(handle, 'sheet')
    writeSheetOps(openDoc(handle, 'sheet'), [
      { type: 'addSheet', id: 's1', name: 'Budget', rows: ['r1', 'r2'], cols: ['a', 'b'] },
      { type: 'setCell', sheet: 's1', row: 'r1', col: 'a', value: 12 },
      { type: 'setCell', sheet: 's1', row: 'r2', col: 'a', formula: '={{a,r1}}*2' },
    ])
    // #endregion
    sync(handle, peer)
    pipe(handle, peer)
    pipeAwareness(handle.awareness, peer.awareness)
    await render(
      <template>
        <SharedSheet @handle={{handle}} @label='Mine' />
        <SharedSheet @handle={{peer}} @label='Peer' />
      </template>,
    )
    // #region harness
    const peerSheet = SheetHarness.at(ember(), role('group', { name: 'Peer' }))
    await peerSheet.waitForCell('24')
    writeSheetOps(handle, [{ type: 'setCell', sheet: 's1', row: 'r1', col: 'b', value: 'Rent' }])
    await peerSheet.waitForCell('Rent')
    await peerSheet.cells.should.contain('Rent')
    // #endregion
    handle.destroy()
    peer.destroy()
  })
})
