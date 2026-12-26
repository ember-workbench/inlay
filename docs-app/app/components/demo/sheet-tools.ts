// What the tools of the sheet do: the cells that this person selects, the number formats, the
// colours of a cell, and the ops that write them. Each action is one `apply` of the session, so it
// is one undo step of this person.
import { tracked } from '@glimmer/tracking'
import type { Workbook } from '@ember-lattice/sheet'
import type {
  CellRef,
  InlaySheetCollab,
  RangeRef,
  SheetStyle,
  SheetWireOp,
} from '@inlay-ts/lattice/sheet'

/** A number format of the menu: its name and its Excel code. No code is the general format. */
export interface SheetFormat {
  id: string
  label: string
  code: string | null
}

/** Money is the first choice: it is what most sheets of a meeting are about. */
export const SHEET_FORMATS: readonly SheetFormat[] = [
  { id: 'currency', label: 'Currency', code: '$#,##0.00' },
  { id: 'number', label: 'Number', code: '#,##0.00' },
  { id: 'percent', label: 'Percent', code: '0.0%' },
  { id: 'date', label: 'Date', code: 'yyyy-mm-dd' },
  { id: 'text', label: 'Text', code: '@' },
  { id: 'general', label: 'General', code: null },
]

/**
 * A fill of the menu. The document gets the name of a CSS variable and the light colour, so each
 * scheme shows its own colour (sheet-app.css), and a different app shows the light one.
 */
export interface SheetFill {
  id: string
  label: string
  value: string | undefined
}

export const SHEET_FILLS: readonly SheetFill[] = [
  { id: 'none', label: 'No fill', value: undefined },
  { id: 'grey', label: 'Grey', value: 'var(--inlay-grey-fill, #e4eaed)' },
  { id: 'green', label: 'Green', value: 'var(--inlay-green-fill, #dcf0e7)' },
  { id: 'amber', label: 'Amber', value: 'var(--inlay-amber-fill, #f8eedb)' },
  { id: 'red', label: 'Red', value: 'var(--inlay-red-fill, #f8e3e3)' },
]

export const SHEET_ALIGNS = [
  { id: 'left', label: 'Left' },
  { id: 'center', label: 'Centre' },
  { id: 'right', label: 'Right' },
] as const

type Align = (typeof SHEET_ALIGNS)[number]['id']

/** The cell and the range of this person on the sheet. */
interface Place {
  cursor: CellRef | null
  selection: RangeRef | null
}

/** The tools of one sheet. It reads the workbook, so a change of a different person shows too. */
export class SheetTools {
  readonly #book: Workbook
  readonly #collab: InlaySheetCollab
  @tracked private place: Place = { cursor: null, selection: null }

  constructor(book: Workbook, collab: InlaySheetCollab) {
    this.#book = book
    this.#collab = collab
  }

  /** The session for the sheet: it also tells the tools where this person is. */
  get session(): InlaySheetCollab {
    const collab = this.#collab
    return new Proxy(collab, {
      get: (target, key) => {
        if (key === 'setPresence')
          return (place: Place) => {
            this.place = place
            target.setPresence(place)
          }
        const value: unknown = Reflect.get(target, key, target)
        return typeof value === 'function' ? value.bind(target) : value
      },
      set: (target, key, value) => Reflect.set(target, key, value, target),
    })
  }

  /** The range that the tools change: the selection, or the cell with the cursor. */
  get range(): RangeRef | null {
    const { cursor, selection } = this.place
    if (selection) return selection
    if (!cursor) return null
    const { sheet, row, col } = cursor
    return { sheet, start: { row, col }, end: { row, col } }
  }

  /** The id of the column with the cursor of this person, or null. */
  get column(): string | null {
    return this.place.cursor?.col ?? null
  }

  get canFormat(): boolean {
    return this.range !== null
  }

  /** The cell that the tools show: the cell with the cursor. */
  get #cell() {
    const { cursor } = this.place
    const sheet = cursor && this.#book.sheets.find(({ id }) => id === cursor.sheet)
    return sheet ? sheet.cell(cursor.row, cursor.col) : undefined
  }

  get #style(): SheetStyle {
    const id = this.#cell?.style
    return (id === undefined ? undefined : this.#book.styles.get(id)) ?? {}
  }

  get bold(): boolean {
    return this.#style.bold === true
  }

  get italic(): boolean {
    return this.#style.italic === true
  }

  /** The id of the fill, or `none`. A fill of a different app is not in the menu. */
  get fill(): string {
    const { fill } = this.#style
    if (fill === undefined) return 'none'
    return SHEET_FILLS.find(({ value }) => value === fill)?.id ?? ''
  }

  /** The side of the text, or empty: a number is at the right, and a text at the left. */
  get align(): string {
    return this.#style.align ?? ''
  }

  /** The id of the number format. A format of a different app is not in the menu. */
  get format(): string {
    const code = this.#cell?.format ?? null
    return SHEET_FORMATS.find(format => format.code === code)?.id ?? ''
  }

  get formatLabel(): string {
    return SHEET_FORMATS.find(({ id }) => id === this.format)?.label ?? 'Custom'
  }

  setFormat = (id: string): void => {
    const [format, range] = [SHEET_FORMATS.find(one => one.id === id), this.range]
    if (format && range) this.#apply([{ type: 'setFormat', range, format: format.code }])
  }

  toggleBold = (): void => this.#restyle({ bold: !this.bold })
  toggleItalic = (): void => this.#restyle({ italic: !this.italic })

  setFill = (id: string): void => {
    const fill = SHEET_FILLS.find(one => one.id === id)
    if (fill) this.#restyle({ fill: fill.value })
  }

  setAlign = (id: string): void => {
    const align = SHEET_ALIGNS.find(one => one.id === id)
    if (align) this.#restyle({ align: align.id })
  }

  undo = (): void => void this.#collab.undo()
  redo = (): void => void this.#collab.redo()

  /**
   * Changes some fields of the style of each cell of the range. An op replaces the style of a cell,
   * and the cells of a range can have different styles, so each cell gets its own op.
   */
  #restyle(change: { bold?: boolean; italic?: boolean; fill?: string | undefined; align?: Align }) {
    const range = this.range
    const sheet = range && this.#book.sheets.find(({ id }) => id === range.sheet)
    if (!sheet) return
    const ops = [...sheet.cellsOf(range)].map(([row, col]): SheetWireOp => {
      const id = sheet.cell(row, col)?.style
      const style: SheetStyle = { ...(id === undefined ? {} : this.#book.styles.get(id)) }
      for (const [field, value] of Object.entries(change))
        if (value === undefined || value === false) Reflect.deleteProperty(style, field)
        else Reflect.set(style, field, value)
      const cell = { sheet: sheet.id, start: { row, col }, end: { row, col } }
      return {
        type: 'setStyle',
        range: cell,
        style: Object.keys(style).length > 0 ? style : null,
      }
    })
    this.#apply(ops)
  }

  #apply(ops: SheetWireOp[]): void {
    void this.#collab.apply(ops)
  }
}
