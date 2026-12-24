// The workbook in memory of the sheet suite: each op of the wire changes it as a workbook does.
import { describe, expect, it } from 'vitest'
import type { SheetDoc, SheetWireOp } from '@inlay-ts/lattice/sheet'
import { MemoryBook } from '../suite/memory-book.ts'

const DOC: SheetDoc = {
  sheets: [
    {
      id: 's1',
      name: 'Budget',
      rows: ['r1', 'r2', 'r3'],
      cols: ['a', 'b'],
      cells: [{ row: 'r1', col: 'a', value: 1, note: 'n', format: '0', style: 's' }],
      frozen: { rows: 1, cols: 0 },
      merges: [{ start: { row: 'r1', col: 'a' }, end: { row: 'r1', col: 'b' } }],
      colSizes: { a: 90 },
      rowSizes: { r1: 30 },
    },
  ],
  names: [{ name: 'TOTAL', ref: 'x' }],
  styles: { s: { bold: true } },
}

/** The workbook after `ops`, and its first sheet. */
async function after(...ops: SheetWireOp[]) {
  const book = await MemoryBook.of(DOC)
  await book.apply(ops)
  return { book, sheet: book.sheets[0]! }
}
const at = { sheet: 's1', row: 'r1', col: 'a' }
const area = (rows: [string, string], cols: [string, string]) => ({
  sheet: 's1',
  start: { row: rows[0], col: cols[0] },
  end: { row: rows[1], col: cols[1] },
})

describe('MemoryBook', () => {
  it('loads a document', async () => {
    const { book, sheet } = await after()
    expect(sheet.cell('r1', 'a')).toEqual({ value: 1, note: 'n', format: '0', style: 's' })
    expect([sheet.id, sheet.name, sheet.rows, sheet.cols]).toEqual([
      's1',
      'Budget',
      ['r1', 'r2', 'r3'],
      ['a', 'b'],
    ])
    expect(sheet).toMatchObject({ frozen: { rows: 1, cols: 0 }, colSizes: { a: 90 } })
    expect(sheet.rowSizes).toEqual({ r1: 30 })
    expect(sheet.merges).toHaveLength(1)
    expect(book.names).toEqual({ TOTAL: 'x' })
    expect(book.styles.get('s')).toEqual({ bold: true })
    expect(() => book.sheet('no')).toThrow('No sheet "no".')
  })

  it('writes a value, a formula and a note, and removes an empty cell', async () => {
    const rest = { format: '0', style: 's' }
    const value = await after({ type: 'setCell', ...at, value: 'x' })
    expect(value.sheet.cell('r1', 'a')).toEqual({ value: 'x', note: 'n', ...rest })
    expect(value.book.value('s1', 'r1', 'a')).toBe('x')
    const formula = await after({ type: 'setCell', ...at, value: 5, formula: '=1' })
    expect(formula.sheet.cell('r1', 'a')).toEqual({ formula: '=1', note: 'n', ...rest })
    const empty = await after({ type: 'setCell', ...at, value: null })
    expect(empty.sheet.cell('r1', 'a')).toEqual({ note: 'n', ...rest })
    const note = await after({ type: 'setNote', ...at, note: 'm' })
    expect(note.sheet.cell('r1', 'a')?.note).toBe('m')
    const gone = await after(
      { type: 'setNote', ...at, col: 'b', note: 'm' },
      { type: 'setNote', ...at, col: 'b', note: null },
    )
    expect([...gone.sheet.cells.keys()]).toHaveLength(1)
  })

  it('writes a format and a style to each cell of a range', async () => {
    const range = area(['r1', 'r2'], ['a', 'b'])
    const { sheet } = await after({ type: 'setFormat', range, format: '%' })
    expect([...sheet.cells.values()].map(({ format }) => format)).toEqual(['%', '%', '%', '%'])
    const plain = await after({ type: 'setFormat', range, format: null })
    expect(plain.sheet.cell('r1', 'a')).toEqual({ value: 1, note: 'n', style: 's' })
    const styled = await after({ type: 'setStyle', range, style: { italic: true } })
    const id = styled.sheet.cell('r2', 'b')?.style
    expect(styled.book.styles.get(id!)).toEqual({ italic: true })
    expect(styled.sheet.cell('r1', 'a')).toEqual({ value: 1, note: 'n', format: '0', style: id })
    const bare = await after({ type: 'setStyle', range, style: null })
    expect(bare.sheet.cell('r1', 'a')).toEqual({ value: 1, note: 'n', format: '0' })
    expect(bare.book.styles.size).toBe(1)
  })

  it('inserts and deletes lines', async () => {
    const { sheet } = await after(
      { type: 'insertRows', sheet: 's1', ids: ['x', 'y'], before: 'r2' },
      { type: 'insertRows', sheet: 's1', ids: ['z'], before: null },
      { type: 'insertCols', sheet: 's1', ids: ['c'], before: 'a' },
    )
    expect(sheet.rows).toEqual(['r1', 'x', 'y', 'r2', 'r3', 'z'])
    expect(sheet.cols).toEqual(['c', 'a', 'b'])
    const less = await after(
      { type: 'deleteRows', sheet: 's1', ids: ['r1', 'r3'] },
      { type: 'deleteCols', sheet: 's1', ids: ['b'] },
    )
    expect([less.sheet.rows, less.sheet.cols]).toEqual([['r2'], ['a']])
    // The document that it loaded has all its lines.
    expect(DOC.sheets[0]!.rows).toHaveLength(3)
  })

  it('merges, unmerges and freezes', async () => {
    const range = area(['r2', 'r3'], ['a', 'a'])
    const { sheet } = await after({ type: 'merge', range })
    expect(sheet.merges.at(-1)).toEqual({ start: range.start, end: range.end })
    const one = await after({ type: 'merge', range }, { type: 'unmerge', range })
    expect(one.sheet.merges).toEqual(DOC.sheets[0]!.merges)
    const frozen = await after({ type: 'freeze', sheet: 's1', rows: 2, cols: 1 })
    expect(frozen.sheet.frozen).toEqual({ rows: 2, cols: 1 })
  })

  it('writes and removes a size and a name', async () => {
    const { sheet, book } = await after(
      { type: 'resizeCols', sheet: 's1', sizes: { a: null, b: 70 } },
      { type: 'resizeRows', sheet: 's1', sizes: { r2: 40 } },
      { type: 'setName', name: 'RATE', ref: 'y' },
      { type: 'setName', name: 'TOTAL', ref: null },
    )
    expect([sheet.colSizes, sheet.rowSizes]).toEqual([{ b: 70 }, { r1: 30, r2: 40 }])
    expect(book.names).toEqual({ RATE: 'y' })
  })

  it('adds, renames and removes a sheet', async () => {
    const add: SheetWireOp = { type: 'addSheet', id: 's2', name: 'Notes', rows: ['n'], cols: ['c'] }
    const { book } = await after(
      add,
      { type: 'renameSheet', id: 's2', name: 'Plan' },
      { type: 'removeSheet', id: 's1' },
    )
    expect(book.sheets.map(({ id, name, rows, cols }) => [id, name, rows, cols])).toEqual([
      ['s2', 'Plan', ['n'], ['c']],
    ])
  })
})
