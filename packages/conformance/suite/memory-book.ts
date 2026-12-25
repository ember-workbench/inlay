// A workbook in memory for the sheet tests: the parts of the Lattice `Workbook` that
// `sheetCollab` uses, with no formula engine.
import type {
  Area,
  RangeRef,
  SheetBook,
  SheetCell,
  SheetDoc,
  SheetStyle,
  SheetWireOp,
} from '@inlay-ts/lattice/sheet'

const key = (row: string, col: string) => `${row} ${col}`

class MemorySheet {
  readonly cells = new Map<string, SheetCell>()
  frozen = { rows: 0, cols: 0 }
  merges: Area[] = []
  colSizes: Record<string, number> = {}
  rowSizes: Record<string, number> = {}

  constructor(
    readonly id: string,
    public name: string,
    public rows: string[],
    public cols: string[],
  ) {}

  cell(row: string, col: string): SheetCell | undefined {
    return this.cells.get(key(row, col))
  }

  *cellsOf(range: RangeRef): Iterable<[string, string]> {
    const rows = this.rows.slice(
      this.rows.indexOf(range.start.row),
      this.rows.indexOf(range.end.row) + 1,
    )
    const cols = this.cols.slice(
      this.cols.indexOf(range.start.col),
      this.cols.indexOf(range.end.col) + 1,
    )
    for (const row of rows) for (const col of cols) yield [row, col]
  }

  update(row: string, col: string, change: Partial<SheetCell>): void {
    const next = { ...this.cell(row, col), ...change }
    for (const [field, value] of Object.entries(next)) {
      if (value === undefined) Reflect.deleteProperty(next, field)
    }
    if (Object.keys(next).length) this.cells.set(key(row, col), next)
    else this.cells.delete(key(row, col))
  }
}

type CellOpType = 'setCell' | 'setNote' | 'setFormat' | 'setStyle'
type LineOpType =
  'insertRows' | 'insertCols' | 'deleteRows' | 'deleteCols' | 'resizeCols' | 'resizeRows'

const areaOf = ({ start, end }: RangeRef): Area => ({ start, end })

/** Puts `added` before the line `before`, or at the end for null. */
function insert(ids: string[], added: string[], before: string | null): void {
  ids.splice(before === null ? ids.length : ids.indexOf(before), 0, ...added)
}

/** Writes each size, and removes a size that is null. */
function resize(sizes: Record<string, number>, changes: Record<string, number | null>): void {
  for (const [id, size] of Object.entries(changes)) {
    if (size === null) Reflect.deleteProperty(sizes, id)
    else sizes[id] = size
  }
}

export class MemoryBook implements SheetBook {
  sheets: MemorySheet[] = []
  names: Record<string, string> = {}
  readonly styles = new Map<string, SheetStyle>()

  static async of(doc: SheetDoc): Promise<MemoryBook> {
    const book = new MemoryBook()
    for (const data of doc.sheets) {
      const sheet = new MemorySheet(data.id, data.name, [...data.rows], [...data.cols])
      for (const { row, col, ...cell } of data.cells) sheet.update(row, col, cell)
      sheet.frozen = { ...data.frozen }
      sheet.merges = [...data.merges]
      sheet.colSizes = { ...data.colSizes }
      sheet.rowSizes = { ...data.rowSizes }
      book.sheets.push(sheet)
    }
    for (const { name, ref } of doc.names) book.names[name] = ref
    for (const [id, style] of Object.entries(doc.styles)) book.styles.set(id, style)
    return Promise.resolve(book)
  }

  sheet(id: string): MemorySheet {
    const sheet = this.sheets.find(s => s.id === id)
    if (!sheet) throw new Error(`No sheet "${id}".`)
    return sheet
  }

  value(sheet: string, row: string, col: string): unknown {
    return this.sheet(sheet).cell(row, col)?.value
  }

  async apply(ops: SheetWireOp[]): Promise<void> {
    for (const op of ops) this.#apply(op)
    return Promise.resolve()
  }

  /** An op of the cells. Each other op goes to `#applyLines`. */
  #apply(op: SheetWireOp): void {
    switch (op.type) {
      case 'setCell':
        return this.sheet(op.sheet).update(op.row, op.col, {
          value: op.formula ? undefined : (op.value ?? undefined),
          formula: op.formula,
        })
      case 'setNote':
        return this.sheet(op.sheet).update(op.row, op.col, { note: op.note ?? undefined })
      case 'setFormat':
        return this.#updateRange(op.range, { format: op.format ?? undefined })
      case 'setStyle':
        return this.#updateRange(op.range, { style: this.#styleId(op.style) })
      default:
        return this.#applyLines(op)
    }
  }

  #updateRange(range: RangeRef, change: Partial<SheetCell>): void {
    const sheet = this.sheet(range.sheet)
    for (const [row, col] of sheet.cellsOf(range)) sheet.update(row, col, change)
  }

  /** The id of a style, which the workbook then keeps. */
  #styleId(style: SheetStyle | null): string | undefined {
    if (!style) return undefined
    const id = JSON.stringify(style)
    this.styles.set(id, style)
    return id
  }

  /** An op of the lines. Each other op goes to `#applyAreas`. */
  #applyLines(op: Exclude<SheetWireOp, { type: CellOpType }>): void {
    switch (op.type) {
      case 'insertRows':
        return insert(this.sheet(op.sheet).rows, op.ids, op.before)
      case 'insertCols':
        return insert(this.sheet(op.sheet).cols, op.ids, op.before)
      case 'deleteRows':
        this.sheet(op.sheet).rows = this.sheet(op.sheet).rows.filter(id => !op.ids.includes(id))
        return
      case 'deleteCols':
        this.sheet(op.sheet).cols = this.sheet(op.sheet).cols.filter(id => !op.ids.includes(id))
        return
      case 'resizeCols':
        return resize(this.sheet(op.sheet).colSizes, op.sizes)
      case 'resizeRows':
        return resize(this.sheet(op.sheet).rowSizes, op.sizes)
      default:
        return this.#applyAreas(op)
    }
  }

  /** An op of the merges, of the frozen panes or of the names. The others go to `#applySheets`. */
  #applyAreas(op: Exclude<SheetWireOp, { type: CellOpType | LineOpType }>): void {
    switch (op.type) {
      case 'merge':
        this.sheet(op.range.sheet).merges.push(areaOf(op.range))
        return
      case 'unmerge': {
        const sheet = this.sheet(op.range.sheet)
        const gone = JSON.stringify(areaOf(op.range))
        sheet.merges = sheet.merges.filter(area => JSON.stringify(area) !== gone)
        return
      }
      case 'freeze':
        this.sheet(op.sheet).frozen = { rows: op.rows, cols: op.cols }
        return
      case 'setName':
        if (op.ref === null) Reflect.deleteProperty(this.names, op.name)
        else this.names[op.name] = op.ref
        return
      default:
        return this.#applySheets(op)
    }
  }

  #applySheets(op: Extract<SheetWireOp, { type: 'addSheet' | 'removeSheet' | 'renameSheet' }>) {
    switch (op.type) {
      case 'addSheet':
        this.sheets.push(new MemorySheet(op.id, op.name, [...op.rows], [...op.cols]))
        return
      case 'removeSheet':
        this.sheets = this.sheets.filter(sheet => sheet.id !== op.id)
        return
      case 'renameSheet':
        this.sheet(op.id).name = op.name
        return
    }
  }
}
