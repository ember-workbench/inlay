// One Lattice sheet on an Inlay sheet document (work item I16), and the sample budget.
import Component from '@glimmer/component'
import { tracked } from '@glimmer/tracking'
import { registerDestructor } from '@ember/destroyable'
import { on } from '@ember/modifier'
import type Owner from '@ember/owner'
import { Alert } from '@ember-joinery/ember'
import { modifier } from 'ember-modifier'
import { initialsOf } from '@inlay-ts/ember'
import { EditController } from '@ember-lattice/editing'
import { createWorkerEngine } from '@ember-lattice/formula-ironcalc'
import { Workbook } from '@ember-lattice/sheet'
import { LatticeSheet, sheetCellEdit } from '@ember-lattice/sheet/surface'
import { readSheet, sheetCollab } from '@inlay-ts/lattice/sheet'
// The layout of the sheet. An app loads the styles of `@ember-lattice/theme`.
import './lattice-sheet.css'
import EmptyState from './empty-state.gts'
import { SHEETS } from './icons.ts'
import SheetToolbar from './sheet-toolbar.gts'
import { SheetTools } from './sheet-tools.ts'
import './sheet-app.css'
import type { InlaySheetCollab, SheetHandle, SheetWireOp } from '@inlay-ts/lattice/sheet'

/** The rows and the columns of a new sheet: more than a pane shows, so the sheet fills it. */
const ROWS = 100
const COLS = 26

const CURRENCY = '$#,##0.00'

const ids = (prefix: string, n: number) => Array.from({ length: n }, (_, i) => `${prefix}${i + 1}`)

const ITEMS: [string, number, number][] = [
  ['Laptops', 1450, 4],
  ['Monitors', 320, 6],
  ['Desks', 410, 4],
]

/** The op of a sheet with no value. */
export const emptySheet = (name: string): SheetWireOp => ({
  type: 'addSheet',
  id: 's1',
  name,
  rows: ids('r', ROWS),
  cols: ids('c', COLS),
})

/** A small budget with formulas. A reference is `{{column,row}}` by id, so it moves with its row. */
export function budgetOps(): SheetWireOp[] {
  const cell = (row: string, col: string, value: string | number): SheetWireOp => ({
    type: 'setCell',
    sheet: 's1',
    row,
    col,
    value,
  })
  const range = (from: string, to: string, col: string) => ({
    sheet: 's1',
    start: { row: from, col },
    end: { row: to, col },
  })
  const head = { sheet: 's1', start: { row: 'r1', col: 'c1' }, end: { row: 'r1', col: 'c4' } }
  return [
    emptySheet('Budget'),
    { type: 'resizeCols', sheet: 's1', sizes: { c1: 216 } },
    cell('r1', 'c1', 'Item'),
    cell('r1', 'c2', 'Cost'),
    cell('r1', 'c3', 'Count'),
    cell('r1', 'c4', 'Total'),
    { type: 'setStyle', range: head, style: { bold: true, align: 'right' } },
    { type: 'setStyle', range: range('r1', 'r1', 'c1'), style: { bold: true } },
    { type: 'setFormat', range: range('r2', 'r4', 'c2'), format: CURRENCY },
    { type: 'setFormat', range: range('r2', 'r6', 'c4'), format: CURRENCY },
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

/** True for a sheet whose cells have no value. A cell can have only a style. */
function isBlank(sheet: Workbook['sheets'][number]): boolean {
  for (const [, , cell] of sheet.entries())
    if (cell.formula || (cell.value ?? '') !== '') return false
  return true
}

/**
 * Lattice writes the name of a person on the cell of the cursor, over its value. This gives the
 * initials of the name to the styles, which show them at the start of the cell (sheet-app.css). The
 * full name is in the foot of the sheet. It also marks the letter of the column with the cursor.
 */
const markPlaces = modifier((pane: HTMLElement, [column]: [string | null | undefined]) => {
  const mark = () => {
    for (const header of pane.querySelectorAll<HTMLElement>('.lt-header-cell'))
      header.toggleAttribute('data-active', header.dataset['columnId'] === column)
    for (const label of pane.querySelectorAll<HTMLElement>('.lt-sheet-peer-label')) {
      const initials = initialsOf(label.textContent ?? '')
      if (label.dataset['initials'] !== initials) label.dataset['initials'] = initials
    }
  }
  mark()
  const seen = new MutationObserver(mark)
  seen.observe(pane, { childList: true, characterData: true, subtree: true })
  return () => seen.disconnect()
})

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
  /** The tools of the person. A read-only sheet has none. */
  @tracked tools: SheetTools | null = null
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
        this.tools = args.readOnly ? null : new SheetTools(this.book, collab)
        this.collab = this.tools?.session ?? readOnlyCollab(collab)
      })
      .catch((error: unknown) => {
        if (!this.isDestroying) this.error = error instanceof Error ? error.message : String(error)
      })
  }

  /** True for a sheet with no value, so the pane says how to start. */
  get blank(): boolean {
    return this.tools !== null && this.book.sheets.every(isBlank)
  }

  /** Control or Command with B or I, in the cells. The formula bar is a text field. */
  keydown = (event: KeyboardEvent) => {
    if (!(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey) return
    if (event.target instanceof HTMLInputElement || !this.tools?.canFormat) return
    const key = event.key.toLowerCase()
    if (key !== 'b' && key !== 'i') return
    event.preventDefault()
    if (key === 'b') this.tools.toggleBold()
    else this.tools.toggleItalic()
  }

  <template>
    <div
      class='inlay-sheet-pane sheet-app'
      data-read-only={{if @readOnly 'true'}}
      data-test-inlay-sheet-pane
      {{markPlaces this.tools.column}}
      {{on 'keydown' this.keydown}}
    >
      {{#if this.tools}}
        <SheetToolbar @tools={{this.tools}} @label='Tools of the {{@label}}' />
      {{/if}}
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
        {{#if this.blank}}
          <EmptyState
            class='sheet-app-blank'
            @icon={{SHEETS}}
            @title='An empty sheet'
            @hint='Type in A1, or paste a table from anywhere'
          />
        {{/if}}
      {{/if}}
    </div>
  </template>
}
