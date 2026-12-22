// One Lattice sheet on an Inlay sheet document (work item I16), and the sample budget.
import Component from '@glimmer/component'
import { tracked } from '@glimmer/tracking'
import { registerDestructor } from '@ember/destroyable'
import type Owner from '@ember/owner'
import { Alert } from '@ember-joinery/ember'
import { EditController } from '@ember-lattice/editing'
import { createWorkerEngine } from '@ember-lattice/formula-ironcalc'
import { Workbook } from '@ember-lattice/sheet'
import { LatticeSheet, sheetCellEdit } from '@ember-lattice/sheet/surface'
import { readSheet, sheetCollab } from '@inlay-ts/lattice/sheet'
// The layout of the sheet. An app loads the styles of `@ember-lattice/theme`.
import './lattice-sheet.css'
import type { InlaySheetCollab, SheetHandle, SheetWireOp } from '@inlay-ts/lattice/sheet'

const ids = (prefix: string, n: number) => Array.from({ length: n }, (_, i) => `${prefix}${i + 1}`)

const ITEMS: [string, number, number][] = [
  ['Laptops', 1450, 4],
  ['Monitors', 320, 6],
  ['Desks', 410, 4],
]

/** A small budget with formulas. A reference is `{{column,row}}` by id, so it moves with its row. */
export function budgetOps(): SheetWireOp[] {
  const cell = (row: string, col: string, value: string | number): SheetWireOp => ({
    type: 'setCell',
    sheet: 's1',
    row,
    col,
    value,
  })
  const head = { sheet: 's1', start: { row: 'r1', col: 'c1' }, end: { row: 'r1', col: 'c4' } }
  return [
    { type: 'addSheet', id: 's1', name: 'Budget', rows: ids('r', 20), cols: ids('c', 5) },
    cell('r1', 'c1', 'Item'),
    cell('r1', 'c2', 'Cost'),
    cell('r1', 'c3', 'Count'),
    cell('r1', 'c4', 'Total'),
    { type: 'setStyle', range: head, style: { bold: true } },
    ...ITEMS.flatMap(([item, cost, count], i): SheetWireOp[] => {
      const r = `r${i + 2}`
      return [
        cell(r, 'c1', item),
        cell(r, 'c2', cost),
        cell(r, 'c3', count),
        { type: 'setCell', sheet: 's1', row: r, col: 'c4', formula: `={{c2,${r}}}*{{c3,${r}}}` },
      ]
    }),
    cell('r6', 'c3', 'Sum'),
    { type: 'setCell', sheet: 's1', row: 'r6', col: 'c4', formula: '=SUM({{c4,r2:c4,r4}})' },
  ]
}

interface SheetPaneSignature {
  Args: {
    handle: SheetHandle
    label: string
    /** True: the cells show, and a person cannot edit them. The sheet has no edit controller. */
    readOnly?: boolean
  }
}

/**
 * The link of a read-only sheet: the changes of the other people come in, and no change of this
 * person goes out. The sheet has no edit controller, but its tabs can add or rename a sheet: here
 * that change does nothing.
 */
function readOnlyCollab(collab: InlaySheetCollab): InlaySheetCollab {
  return {
    get peers() {
      return collab.peers
    },
    get onPresence() {
      return collab.onPresence
    },
    set onPresence(listener) {
      collab.onPresence = listener
    },
    get onRemote() {
      return collab.onRemote
    },
    set onRemote(listener) {
      collab.onRemote = listener
    },
    apply: () => Promise.resolve(),
    undo: () => Promise.resolve([]),
    redo: () => Promise.resolve([]),
    setPresence: state => collab.setPresence(state),
    setEditing: () => {},
    settled: () => collab.settled(),
    destroy: () => collab.destroy(),
  }
}

/**
 * One Lattice sheet on the sheet document of `handle`, with IronCalc in a worker. The workbook
 * loads the document, then `sheetCollab` links the two.
 */
export class SheetPane extends Component<SheetPaneSignature> {
  readonly worker = new Worker(new URL('../../../workers/ironcalc.worker.ts', import.meta.url), {
    type: 'module',
  })
  readonly book = new Workbook(createWorkerEngine(this.worker))
  readonly editing = new EditController({ onCellEdit: sheetCellEdit })
  @tracked collab: InlaySheetCollab | null = null
  @tracked error: string | null = null

  constructor(owner: Owner, args: SheetPaneSignature['Args']) {
    super(owner, args)
    registerDestructor(this, () => {
      this.collab?.destroy()
      this.worker.terminate()
    })
    // A document that IronCalc refuses shows an error, not an empty pane.
    void Promise.resolve()
      .then(() => this.book.load(readSheet(args.handle)))
      .then(() => {
        if (this.isDestroying) return
        const collab = sheetCollab(args.handle, this.book)
        this.collab = args.readOnly ? readOnlyCollab(collab) : collab
      })
      .catch((error: unknown) => {
        if (!this.isDestroying) this.error = error instanceof Error ? error.message : String(error)
      })
  }

  <template>
    <div class='inlay-sheet-pane' data-read-only={{if @readOnly 'true'}} data-test-inlay-sheet-pane>
      {{#if this.error}}
        <Alert @variant='destructive' data-test-inlay-sheet-error as |a|>
          <a.Title>This sheet cannot open</a.Title>
          <a.Description>{{this.error}}</a.Description>
        </Alert>
      {{else if this.collab}}
        <LatticeSheet
          @workbook={{this.book}}
          @label={{@label}}
          @editing={{unless @readOnly this.editing}}
          @collab={{this.collab}}
        />
      {{/if}}
    </div>
  </template>
}
