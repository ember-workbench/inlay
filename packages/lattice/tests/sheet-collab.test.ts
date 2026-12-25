import { describe, expect, it } from 'vitest'
import { Workbook } from '@ember-lattice/sheet'
import { createDoc, MemoryAwareness, MemoryMap } from '@inlay-ts/core'
import type { JsonValue, RecordMap } from '@inlay-ts/core'
import { readSheet, sheetCollab, writeSheetOps } from '../src/sheet.ts'
import type { SheetBook, SheetWireOp } from '../src/sheet.ts'

/** An engine that computes nothing: these tests read the stored values. */
const engine: ConstructorParameters<typeof Workbook>[0] = {
  load: async () => {},
  apply: async () => [],
  evaluate: async () => null,
  functions: () => [],
}

const cell = (row: string, col: string, sheet = 's1') => ({ sheet, row, col })
const range = (from: [string, string], to: [string, string], sheet = 's1') => ({
  sheet,
  start: { row: from[0], col: from[1] },
  end: { row: to[0], col: to[1] },
})
const one = (row: string, col: string, sheet = 's1') => range([row, col], [row, col], sheet)

/**
 * A sheet document with one sheet of three rows and two columns, and `first` in it. A workbook
 * with the document, and a collab. `applied` has the ops of each apply of the workbook, and
 * `remote` has the ops of each remote change.
 */
async function open(first: SheetWireOp[] = []) {
  const maps = new Map<string, RecordMap>()
  const handle = {
    engine: { name: 'memory', capabilities: {} },
    awareness: new MemoryAwareness({ id: 'ana', name: 'Ana', color: '#1d4ed8' }),
    map(name: string): RecordMap {
      const map = maps.get(name) ?? new MemoryMap()
      maps.set(name, map)
      return map
    },
  }
  createDoc(handle, 'sheet')
  writeSheetOps(handle, [
    { type: 'addSheet', id: 's1', name: 'Budget', rows: ['r1', 'r2', 'r3'], cols: ['a', 'b'] },
    ...first,
  ])
  const book = new Workbook(engine)
  await book.load(readSheet(handle))
  const applied: SheetWireOp[][] = []
  const spy: SheetBook = {
    get sheets() {
      return book.sheets
    },
    get names() {
      return book.names
    },
    get styles() {
      return book.styles
    },
    sheet: id => book.sheet(id),
    apply(ops) {
      applied.push(ops)
      return book.apply(ops)
    },
  }
  const errors: unknown[] = []
  const collab = sheetCollab(handle, spy, { onError: error => errors.push(error) })
  const remote: SheetWireOp[][] = []
  collab.onRemote = ops => remote.push(ops)
  await collab.settled()
  /** Writes `ops` as a peer, and gives the ops that the workbook got. */
  const peer = async (ops: SheetWireOp[]) => {
    remote.length = 0
    writeSheetOps(handle, ops, 'peer')
    await collab.settled()
    return remote.flat()
  }
  /** Applies `ops` as the user, and gives the ops that fit. */
  const local = async (ops: SheetWireOp[]) => {
    applied.length = 0
    await collab.apply(ops)
    return applied.flat()
  }
  return { handle, book, collab, applied, remote, errors, peer, local }
}

const SECOND: SheetWireOp = {
  type: 'addSheet',
  id: 's2',
  name: 'Notes',
  rows: ['n1'],
  cols: ['c1'],
}

describe('sheetCollab: the ops that fit the workbook', () => {
  it('skips a cell op and a note of a sheet, a row or a column that is not there', async () => {
    const { local, handle } = await open()
    const before = readSheet(handle)
    const ops: SheetWireOp[] = [
      { type: 'setCell', ...cell('r1', 'a', 'no'), value: 1 },
      { type: 'setCell', ...cell('no', 'a'), value: 1 },
      { type: 'setCell', ...cell('r1', 'no'), value: 1 },
      { type: 'setNote', ...cell('r1', 'a', 'no'), note: 'x' },
      { type: 'setNote', ...cell('no', 'a'), note: 'x' },
      { type: 'setNote', ...cell('r1', 'no'), note: 'x' },
      { type: 'freeze', sheet: 'no', rows: 1, cols: 1 },
    ]
    expect(await local(ops)).toEqual([])
    expect(readSheet(handle)).toEqual(before)
    const fit: SheetWireOp[] = [
      { type: 'setCell', ...cell('r1', 'a'), value: 1 },
      { type: 'setNote', ...cell('r1', 'a'), note: 'x' },
      { type: 'freeze', sheet: 's1', rows: 1, cols: 1 },
    ]
    expect(await local(fit)).toEqual(fit)
  })

  it('keeps only the sizes of the lines of the sheet', async () => {
    const { local } = await open()
    expect(
      await local([
        { type: 'resizeCols', sheet: 's1', sizes: { no: 200, a: 90, r1: 10 } },
        { type: 'resizeRows', sheet: 's1', sizes: { no: 200, r1: 40, a: 10 } },
        { type: 'resizeCols', sheet: 's1', sizes: { no: 200 } },
        { type: 'resizeRows', sheet: 'no', sizes: { r1: 40 } },
      ]),
    ).toEqual([
      { type: 'resizeCols', sheet: 's1', sizes: { a: 90 } },
      { type: 'resizeRows', sheet: 's1', sizes: { r1: 40 } },
    ])
  })

  it('skips an insert of a line that is there, or before a line that is not there', async () => {
    const { local } = await open()
    const fit: SheetWireOp[] = [
      { type: 'insertRows', sheet: 's1', ids: ['x1'], before: 'r2' },
      { type: 'insertRows', sheet: 's1', ids: ['a'], before: null },
      { type: 'insertCols', sheet: 's1', ids: ['y1'], before: 'b' },
      { type: 'insertCols', sheet: 's1', ids: ['r1'], before: null },
    ]
    expect(
      await local([
        { type: 'insertRows', sheet: 'no', ids: ['x1'], before: null },
        { type: 'insertRows', sheet: 's1', ids: ['x1', 'r1'], before: null },
        { type: 'insertRows', sheet: 's1', ids: ['x1'], before: 'no' },
        { type: 'insertRows', sheet: 's1', ids: ['x1'], before: 'a' },
        { type: 'insertCols', sheet: 'no', ids: ['y1'], before: null },
        { type: 'insertCols', sheet: 's1', ids: ['y1', 'a'], before: null },
        { type: 'insertCols', sheet: 's1', ids: ['y1'], before: 'no' },
        { type: 'insertCols', sheet: 's1', ids: ['y1'], before: 'r1' },
        ...fit,
      ]),
    ).toEqual(fit)
  })

  it('deletes only the lines that are there', async () => {
    const { local } = await open()
    expect(
      await local([
        { type: 'deleteRows', sheet: 'no', ids: ['r1'] },
        { type: 'deleteRows', sheet: 's1', ids: ['no', 'a'] },
        { type: 'deleteCols', sheet: 'no', ids: ['a'] },
        { type: 'deleteCols', sheet: 's1', ids: ['no', 'r1'] },
        { type: 'deleteRows', sheet: 's1', ids: ['no', 'r1', 'a'] },
        { type: 'deleteCols', sheet: 's1', ids: ['no', 'a', 'r2'] },
      ]),
    ).toEqual([
      { type: 'deleteRows', sheet: 's1', ids: ['r1'] },
      { type: 'deleteCols', sheet: 's1', ids: ['a'] },
    ])
  })

  it('skips a range op when a corner of the range is not in the sheet', async () => {
    const { local } = await open()
    const bad = [
      range(['r1', 'a'], ['r1', 'b'], 'no'),
      range(['no', 'a'], ['r1', 'b']),
      range(['r1', 'no'], ['r1', 'b']),
      range(['r1', 'a'], ['no', 'b']),
      range(['r1', 'a'], ['r1', 'no']),
    ]
    const ops = bad.flatMap((area): SheetWireOp[] => [
      { type: 'setFormat', range: area, format: '0' },
      { type: 'setStyle', range: area, style: { bold: true } },
      { type: 'merge', range: area },
      { type: 'unmerge', range: area },
    ])
    expect(await local(ops)).toEqual([])
    const area = range(['r1', 'a'], ['r1', 'b'])
    const fit: SheetWireOp[] = [
      { type: 'setFormat', range: area, format: '0' },
      { type: 'setStyle', range: area, style: { bold: true } },
      { type: 'merge', range: area },
      { type: 'unmerge', range: area },
    ]
    expect(await local(fit)).toEqual(fit)
  })

  it('takes each name, and skips a sheet op that does not fit', async () => {
    const { local } = await open()
    const name: SheetWireOp = { type: 'setName', name: 'Total', ref: 'Budget!A1' }
    expect(
      await local([
        name,
        { type: 'addSheet', id: 's1', name: 'Again', rows: ['n1'], cols: ['c1'] },
        { type: 'removeSheet', id: 'no' },
        { type: 'removeSheet', id: 's1' },
        { type: 'renameSheet', id: 'no', name: 'Lost' },
        { type: 'mystery' } as never,
      ]),
    ).toEqual([name])
    const fit: SheetWireOp[] = [
      SECOND,
      { type: 'renameSheet', id: 's2', name: 'Plan' },
      { type: 'removeSheet', id: 's2' },
    ]
    expect(await local(fit)).toEqual(fit)
  })
})

describe('sheetCollab: undo', () => {
  /** Applies `ops` one at a time, and gives the ops of the undo of each one, last first. */
  async function undone(ops: SheetWireOp[], first: SheetWireOp[] = []) {
    const { collab, handle } = await open(first)
    const before = readSheet(handle)
    for (const op of ops) await collab.apply([op])
    const steps: SheetWireOp[][] = []
    for (let n = 0; n < ops.length; n++) steps.push(await collab.undo())
    return { steps, before, after: readSheet(handle) }
  }

  it('puts back the note, the frozen panes and the sizes', async () => {
    const first: SheetWireOp[] = [
      { type: 'setNote', ...cell('r1', 'a'), note: 'old' },
      { type: 'freeze', sheet: 's1', rows: 1, cols: 2 },
      { type: 'resizeCols', sheet: 's1', sizes: { a: 80 } },
      { type: 'resizeRows', sheet: 's1', sizes: { r1: 30 } },
    ]
    const { steps, before, after } = await undone(
      [
        { type: 'setNote', ...cell('r1', 'a'), note: 'new' },
        { type: 'setNote', ...cell('r1', 'b'), note: 'new' },
        { type: 'freeze', sheet: 's1', rows: 2, cols: 0 },
        { type: 'resizeCols', sheet: 's1', sizes: { a: 100, b: 120 } },
        { type: 'resizeRows', sheet: 's1', sizes: { r1: 50, r2: 60 } },
      ],
      first,
    )
    expect(steps).toEqual([
      [{ type: 'resizeRows', sheet: 's1', sizes: { r1: 30, r2: null } }],
      [{ type: 'resizeCols', sheet: 's1', sizes: { a: 80, b: null } }],
      [{ type: 'freeze', sheet: 's1', rows: 1, cols: 2 }],
      [{ type: 'setNote', ...cell('r1', 'b'), note: null }],
      [{ type: 'setNote', ...cell('r1', 'a'), note: 'old' }],
    ])
    expect(after).toEqual(before)
  })

  it('puts back the value or the formula of a cell, or removes the cell', async () => {
    const first: SheetWireOp[] = [
      { type: 'setCell', ...cell('r1', 'a'), value: 1 },
      { type: 'setCell', ...cell('r1', 'b'), formula: '=1+1' },
      { type: 'setCell', ...cell('r2', 'b'), value: 0 },
    ]
    const { steps, before, after } = await undone(
      [
        { type: 'setCell', ...cell('r1', 'a'), value: 2 },
        { type: 'setCell', ...cell('r1', 'b'), value: 2 },
        { type: 'setCell', ...cell('r2', 'a'), value: 2 },
        { type: 'setCell', ...cell('r2', 'b'), value: 2 },
      ],
      first,
    )
    expect(steps).toEqual([
      [{ type: 'setCell', ...cell('r2', 'b'), value: 0 }],
      [{ type: 'setCell', ...cell('r2', 'a') }],
      [{ type: 'setCell', ...cell('r1', 'b'), formula: '=1+1' }],
      [{ type: 'setCell', ...cell('r1', 'a'), value: 1 }],
    ])
    expect(after).toEqual(before)
  })

  it('deletes the inserted lines, and does not put back deleted lines', async () => {
    const { steps, after } = await undone([
      { type: 'insertRows', sheet: 's1', ids: ['x1', 'x2'], before: 'r2' },
      { type: 'insertCols', sheet: 's1', ids: ['y1'], before: null },
      { type: 'deleteRows', sheet: 's1', ids: ['r3'] },
      { type: 'deleteCols', sheet: 's1', ids: ['b'] },
    ])
    expect(steps).toEqual([
      [{ type: 'deleteCols', sheet: 's1', ids: ['y1'] }],
      [{ type: 'deleteRows', sheet: 's1', ids: ['x1', 'x2'] }],
      [],
      [],
    ])
    expect(after.sheets[0]?.rows).toEqual(['r1', 'r2'])
    expect(after.sheets[0]?.cols).toEqual(['a'])
  })

  it('unmerges a new merge and merges again after an unmerge, and not when nothing changed', async () => {
    const merged = range(['r1', 'a'], ['r1', 'b'])
    const free = range(['r2', 'a'], ['r2', 'b'])
    const { steps } = await undone(
      [
        { type: 'merge', range: free },
        { type: 'unmerge', range: merged },
      ],
      [{ type: 'merge', range: merged }],
    )
    expect(steps).toEqual([[{ type: 'merge', range: merged }], [{ type: 'unmerge', range: free }]])
    const same = await undone(
      [
        { type: 'merge', range: merged },
        { type: 'unmerge', range: free },
      ],
      [{ type: 'merge', range: merged }],
    )
    expect(same.steps).toEqual([[], []])
  })

  it('puts back the format and the style of each cell of a range', async () => {
    const all = range(['r1', 'a'], ['r1', 'b'])
    const { steps, before, after } = await undone(
      [
        { type: 'setFormat', range: all, format: '0%' },
        { type: 'setStyle', range: all, style: { italic: true } },
      ],
      [
        { type: 'setFormat', range: one('r1', 'a'), format: '0.00' },
        { type: 'setStyle', range: one('r1', 'b'), style: { bold: true } },
      ],
    )
    expect(steps).toEqual([
      [
        { type: 'setStyle', range: one('r1', 'a'), style: null },
        { type: 'setStyle', range: one('r1', 'b'), style: { bold: true } },
      ],
      [
        { type: 'setFormat', range: one('r1', 'a'), format: '0.00' },
        { type: 'setFormat', range: one('r1', 'b'), format: null },
      ],
    ])
    expect(after).toEqual(before)
  })

  it('puts back a name and the name of a sheet, and removes a new sheet', async () => {
    const { steps, before, after } = await undone(
      [
        { type: 'setName', name: 'Total', ref: 'Budget!B1' },
        { type: 'setName', name: 'Rate', ref: 'Budget!B2' },
        { type: 'renameSheet', id: 's1', name: 'Plan' },
        SECOND,
      ],
      [{ type: 'setName', name: 'Total', ref: 'Budget!A1' }],
    )
    expect(steps).toEqual([
      [{ type: 'removeSheet', id: 's2' }],
      [{ type: 'renameSheet', id: 's1', name: 'Budget' }],
      [{ type: 'setName', name: 'Rate', ref: null }],
      [{ type: 'setName', name: 'Total', ref: 'Budget!A1' }],
    ])
    expect(after).toEqual(before)
  })

  it('does not undo the remove of a sheet, and undoes the ops of one apply last first', async () => {
    const { collab } = await open([SECOND])
    await collab.apply([{ type: 'removeSheet', id: 's2' }])
    expect(await collab.undo()).toEqual([])
    await collab.apply([
      { type: 'setCell', ...cell('r1', 'a'), value: 1 },
      { type: 'setNote', ...cell('r1', 'a'), note: 'n' },
    ])
    expect(await collab.undo()).toEqual([
      { type: 'setNote', ...cell('r1', 'a'), note: null },
      { type: 'setCell', ...cell('r1', 'a') },
    ])
  })
})

describe('sheetCollab: the changes of a peer', () => {
  it('gives a new sheet with its cells, also the cells that came before the sheet', async () => {
    const { peer, book } = await open()
    expect(await peer([{ type: 'setCell', ...cell('n1', 'c1', 's2'), value: 'early' }])).toEqual([])
    expect(await peer([SECOND])).toEqual([
      SECOND,
      { type: 'setCell', ...cell('n1', 'c1', 's2'), value: 'early' },
    ])
    expect(book.sheets.map(sheet => sheet.id)).toEqual(['s1', 's2'])
  })

  it('gives a new name of a sheet, and the remove of a sheet', async () => {
    const { peer } = await open([SECOND])
    expect(await peer([{ type: 'renameSheet', id: 's2', name: 'Plan' }])).toEqual([
      { type: 'renameSheet', id: 's2', name: 'Plan' },
    ])
    expect(await peer([{ type: 'removeSheet', id: 's2' }])).toEqual([
      { type: 'removeSheet', id: 's2' },
    ])
  })

  it('gives each new line in its place, and the cells that came before the line', async () => {
    const { peer, book } = await open()
    expect(
      await peer([
        { type: 'setCell', ...cell('x2', 'a'), value: 'row' },
        { type: 'setCell', ...cell('r1', 'y1'), value: 'col' },
        { type: 'setCell', ...cell('r3', 'b'), value: 'old' },
      ]),
    ).toEqual([{ type: 'setCell', ...cell('r3', 'b'), value: 'old' }])
    expect(
      await peer([
        { type: 'insertRows', sheet: 's1', ids: ['x1', 'x2'], before: 'r2' },
        { type: 'insertRows', sheet: 's1', ids: ['x3'], before: null },
      ]),
    ).toEqual([
      { type: 'insertRows', sheet: 's1', ids: ['x3'], before: null },
      { type: 'insertRows', sheet: 's1', ids: ['x2'], before: 'r2' },
      { type: 'insertRows', sheet: 's1', ids: ['x1'], before: 'x2' },
      { type: 'setCell', ...cell('x2', 'a'), value: 'row' },
    ])
    expect(await peer([{ type: 'insertCols', sheet: 's1', ids: ['y1'], before: 'b' }])).toEqual([
      { type: 'insertCols', sheet: 's1', ids: ['y1'], before: 'b' },
      { type: 'setCell', ...cell('r1', 'y1'), value: 'col' },
    ])
    expect(book.sheet('s1').rows).toEqual(['r1', 'x1', 'x2', 'r2', 'r3', 'x3'])
    expect(book.sheet('s1').cols).toEqual(['a', 'y1', 'b'])
  })

  it('does not compare the cells of the old lines when a line is new', async () => {
    const { peer, book } = await open([{ type: 'setCell', ...cell('r3', 'b'), value: 'old' }])
    // The workbook has a value that the document does not have.
    await book.apply([{ type: 'setCell', ...cell('r3', 'b'), value: 'mine' }])
    const row: SheetWireOp = { type: 'insertRows', sheet: 's1', ids: ['x1'], before: null }
    const col: SheetWireOp = { type: 'insertCols', sheet: 's1', ids: ['y1'], before: null }
    expect(await peer([row])).toEqual([row])
    expect(await peer([col])).toEqual([col])
  })

  it('gives the deleted lines after the other changes', async () => {
    const { peer } = await open()
    expect(
      await peer([
        { type: 'deleteRows', sheet: 's1', ids: ['r1', 'r3'] },
        { type: 'deleteCols', sheet: 's1', ids: ['b'] },
        { type: 'insertRows', sheet: 's1', ids: ['x1'], before: null },
        { type: 'setCell', ...cell('r2', 'a'), value: 1 },
        { type: 'freeze', sheet: 's1', rows: 1, cols: 0 },
      ]),
    ).toEqual([
      { type: 'insertRows', sheet: 's1', ids: ['x1'], before: null },
      { type: 'setCell', ...cell('r2', 'a'), value: 1 },
      { type: 'freeze', sheet: 's1', rows: 1, cols: 0 },
      { type: 'deleteRows', sheet: 's1', ids: ['r1', 'r3'] },
      { type: 'deleteCols', sheet: 's1', ids: ['b'] },
    ])
  })

  it('gives the sizes that changed, with null for a size that is gone', async () => {
    const { peer } = await open([
      { type: 'resizeCols', sheet: 's1', sizes: { a: 80, b: 90 } },
      { type: 'resizeRows', sheet: 's1', sizes: { r1: 30, r2: 40 } },
    ])
    expect(
      await peer([
        { type: 'resizeCols', sheet: 's1', sizes: { a: 100, b: null } },
        { type: 'resizeRows', sheet: 's1', sizes: { r2: null, r3: 50 } },
      ]),
    ).toEqual([
      { type: 'resizeCols', sheet: 's1', sizes: { a: 100, b: null } },
      { type: 'resizeRows', sheet: 's1', sizes: { r2: null, r3: 50 } },
    ])
    expect(await peer([{ type: 'resizeRows', sheet: 's1', sizes: { r1: 30 } }])).toEqual([])
  })

  it('gives the frozen panes, the merges and the names that changed', async () => {
    const merged = range(['r1', 'a'], ['r1', 'b'])
    const free = range(['r2', 'a'], ['r2', 'b'])
    const { peer } = await open([
      { type: 'merge', range: merged },
      { type: 'setName', name: 'Total', ref: 'Budget!A1' },
      { type: 'setName', name: 'Rate', ref: 'Budget!A2' },
    ])
    expect(
      await peer([
        { type: 'freeze', sheet: 's1', rows: 2, cols: 1 },
        { type: 'merge', range: free },
        { type: 'unmerge', range: merged },
        { type: 'setName', name: 'Total', ref: 'Budget!B1' },
        { type: 'setName', name: 'Rate', ref: null },
        { type: 'setName', name: 'Sum', ref: 'Budget!B2' },
      ]),
    ).toEqual([
      { type: 'freeze', sheet: 's1', rows: 2, cols: 1 },
      { type: 'merge', range: free },
      { type: 'unmerge', range: merged },
      { type: 'setName', name: 'Sum', ref: 'Budget!B2' },
      { type: 'setName', name: 'Total', ref: 'Budget!B1' },
      { type: 'setName', name: 'Rate', ref: null },
    ])
    expect(await peer([{ type: 'freeze', sheet: 's1', rows: 2, cols: 1 }])).toEqual([])
  })

  it('gives each field of a cell that changed, and removes a field that is gone', async () => {
    const at = cell('r1', 'a')
    const { peer } = await open()
    expect(
      await peer([
        { type: 'setCell', ...at, value: 1 },
        { type: 'setNote', ...at, note: 'n' },
        { type: 'setFormat', range: one('r1', 'a'), format: '0' },
        { type: 'setStyle', range: one('r1', 'a'), style: { bold: true } },
      ]),
    ).toEqual([
      { type: 'setCell', ...at, value: 1 },
      { type: 'setNote', ...at, note: 'n' },
      { type: 'setFormat', range: one('r1', 'a'), format: '0' },
      { type: 'setStyle', range: one('r1', 'a'), style: { bold: true } },
    ])
    expect(await peer([{ type: 'setCell', ...at, formula: '=1+1' }])).toEqual([
      { type: 'setCell', ...at, formula: '=1+1' },
    ])
    expect(await peer([{ type: 'setCell', ...at, formula: '=2+2' }])).toEqual([
      { type: 'setCell', ...at, formula: '=2+2' },
    ])
    expect(await peer([{ type: 'setCell', ...at, value: 0 }])).toEqual([
      { type: 'setCell', ...at, value: 0 },
    ])
    expect(await peer([{ type: 'setCell', ...at, value: 0 }])).toEqual([])
    expect(
      await peer([
        { type: 'setCell', ...at },
        { type: 'setNote', ...at, note: null },
        { type: 'setFormat', range: one('r1', 'a'), format: null },
        { type: 'setStyle', range: one('r1', 'a'), style: null },
      ]),
    ).toStrictEqual([
      { type: 'setCell', ...at },
      { type: 'setNote', ...at, note: null },
      { type: 'setFormat', range: one('r1', 'a'), format: null },
      { type: 'setStyle', range: one('r1', 'a'), style: null },
    ])
  })

  it('compares only the fields of a cell that the peer wrote', async () => {
    const at = cell('r1', 'a')
    const { peer, book } = await open()
    // The workbook has fields that the document does not have.
    await book.apply([
      { type: 'setCell', ...at, value: 'mine' },
      { type: 'setNote', ...at, note: 'mine' },
      { type: 'setFormat', range: one('r1', 'a'), format: '0' },
      { type: 'setStyle', range: one('r1', 'a'), style: { bold: true } },
    ])
    expect(await peer([{ type: 'setNote', ...at, note: 'n' }])).toEqual([
      { type: 'setNote', ...at, note: 'n' },
    ])
    expect(await peer([{ type: 'setFormat', range: one('r1', 'a'), format: '0%' }])).toEqual([
      { type: 'setFormat', range: one('r1', 'a'), format: '0%' },
    ])
    expect(
      await peer([{ type: 'setStyle', range: one('r1', 'a'), style: { italic: true } }]),
    ).toEqual([{ type: 'setStyle', range: one('r1', 'a'), style: { italic: true } }])
    expect(await peer([{ type: 'setCell', ...at, value: 2 }])).toEqual([
      { type: 'setCell', ...at, value: 2 },
    ])
  })

  it('ignores a cell with a key that is not a cell of the document', async () => {
    const { handle, collab, remote, errors } = await open()
    const cells = handle.map('sheet:cells')
    cells.set('not json', { value: 1 }, 'peer')
    cells.set(JSON.stringify(['s1', 'r1']), { value: 1 }, 'peer')
    cells.set(JSON.stringify(['s1', 'r1', 'a', 'x']), { value: 1 }, 'peer')
    cells.set(JSON.stringify(['s1', 'no', 'a']), { value: 1 }, 'peer')
    cells.set(JSON.stringify(['s1', 'r1', 'no']), { value: 1 }, 'peer')
    cells.set(JSON.stringify(['no', 'r1', 'a']), { value: 1 }, 'peer')
    await collab.settled()
    expect(remote).toEqual([])
    expect(errors).toEqual([])
  })

  it('does not give its own writes back to the workbook', async () => {
    const { local, remote, collab } = await open()
    await local([
      { type: 'setCell', ...cell('r1', 'a'), value: 1 },
      { type: 'insertRows', sheet: 's1', ids: ['x1'], before: null },
      { type: 'freeze', sheet: 's1', rows: 1, cols: 1 },
    ])
    await collab.settled()
    expect(remote).toEqual([])
  })

  it('does not compare the workbook with the document after its own write', async () => {
    const { local, remote, collab } = await open()
    // The document keeps these ops in a different form than the workbook.
    await local([{ type: 'freeze', sheet: 's1', rows: 99, cols: 0 }])
    await collab.settled()
    expect(remote).toEqual([])
    const style = { bold: true, shadow: 'x' }
    await local([{ type: 'setStyle', range: one('r1', 'a'), style }])
    await collab.settled()
    expect(remote).toEqual([])
  })
})

describe('sheetCollab: presence', () => {
  const ben = { id: 'ben', name: 'Ben', color: '#b91c1c' }

  it('gives the cursor, the range and the edited cell of each peer that has a sheet view', async () => {
    const { handle, collab } = await open()
    const seen: number[] = []
    collab.onPresence = peers => seen.push(peers.length)
    expect(collab.peers).toEqual([])
    const at = cell('r1', 'a')
    handle.awareness.peer('ben', {
      user: ben,
      view: { sheet: { cursor: at, selection: one('r1', 'b'), editing: null } },
    })
    handle.awareness.peer('cat', { user: { ...ben, id: 'cat' }, view: { slide: 2 } })
    expect(collab.peers).toEqual([
      {
        clientId: 'ben',
        name: 'Ben',
        color: '#b91c1c',
        cursor: at,
        selection: one('r1', 'b'),
        editing: null,
        seen: expect.any(Number) as number,
      },
    ])
    expect(seen).toEqual([1, 1])
    collab.destroy()
    handle.awareness.leave('ben')
    expect(seen).toEqual([1, 1])
    expect(collab.peers).toHaveLength(1)
  })

  it('writes the cursor, the range and the edited cell of the user to the view', async () => {
    const { handle, collab } = await open()
    const view = () => handle.awareness.getStates().get(handle.awareness.clientId)?.['view']
    const at = cell('r2', 'b')
    collab.setPresence({ cursor: at, selection: range(['r1', 'a'], ['r2', 'b']) })
    expect(view()).toEqual({
      sheet: { cursor: at, selection: range(['r1', 'a'], ['r2', 'b']), editing: null },
    })
    collab.setEditing(at)
    expect(view()).toEqual({
      sheet: { cursor: at, selection: range(['r1', 'a'], ['r2', 'b']), editing: at },
    })
    collab.setPresence({ cursor: null, selection: null })
    collab.setEditing(null)
    expect(view()).toEqual({ sheet: { cursor: null, selection: null, editing: null } })
  })

  it('stops each listener of the document after destroy', async () => {
    const { handle, collab, remote } = await open()
    collab.destroy()
    writeSheetOps(
      handle,
      [
        { type: 'setCell', ...cell('r1', 'a'), value: 1 },
        { type: 'freeze', sheet: 's1', rows: 1, cols: 1 },
        { type: 'insertRows', sheet: 's1', ids: ['x1'], before: null },
      ],
      'peer',
    )
    await collab.settled()
    expect(remote).toEqual([])
  })

  it('gives a change of the records and a change of the settings of a peer, each by itself', async () => {
    const { peer } = await open()
    const row: SheetWireOp = { type: 'insertRows', sheet: 's1', ids: ['x1'], before: null }
    const freeze: SheetWireOp = { type: 'freeze', sheet: 's1', rows: 1, cols: 1 }
    expect(await peer([row])).toEqual([row])
    expect(await peer([freeze])).toEqual([freeze])
  })
})

describe('sheetCollab: the steps of the undo', () => {
  const size = (width: number): SheetWireOp => ({
    type: 'resizeCols',
    sheet: 's1',
    sizes: { a: width },
  })
  const width = (sheet: Awaited<ReturnType<typeof open>>) => sheet.book.sheet('s1').colSizes['a']

  it('takes the applies of one group in a row as one step', async () => {
    const sheet = await open()
    for (const value of [100, 110, 120]) await sheet.collab.apply([size(value)], { group: 'drag' })
    await sheet.collab.apply([size(130)], { group: 'next' })
    await sheet.collab.undo()
    expect(width(sheet)).toBe(120)
    await sheet.collab.undo()
    expect(width(sheet)).toBeUndefined()
  })

  it('removes a new name that is also the name of a property of each object', async () => {
    const { collab, handle } = await open()
    await collab.apply([{ type: 'setName', name: 'constructor', ref: 's1!a1' }])
    expect(await collab.undo()).toEqual([{ type: 'setName', name: 'constructor', ref: null }])
    expect(readSheet(handle).names).toEqual([])
  })

  it('has a step for the ops before an op that fails, and a new step ends the redo', async () => {
    const sheet = await open()
    await sheet.collab.apply([size(100)])
    await sheet.collab.undo()
    const broken = {
      ...size(120),
      get sizes(): Record<string, number> {
        throw new Error('no sizes')
      },
    }
    const note: SheetWireOp = { type: 'setNote', ...cell('r1', 'a'), note: 'x' }
    await expect(sheet.collab.apply([note, broken])).rejects.toThrow('no sizes')
    expect(readSheet(sheet.handle).sheets[0]!.cells).toHaveLength(1)
    expect(await sheet.collab.redo()).toEqual([])
    await sheet.collab.undo()
    expect(readSheet(sheet.handle).sheets[0]!.cells).toEqual([])
  })

  it('takes two applies with no group as two steps, also after a group', async () => {
    const sheet = await open()
    await sheet.collab.apply([size(100)], { group: 'drag' })
    await sheet.collab.apply([size(110)])
    await sheet.collab.apply([size(120)])
    await sheet.collab.undo()
    expect(width(sheet)).toBe(110)
    await sheet.collab.undo()
    expect(width(sheet)).toBe(100)
  })

  it('keeps the redo and the undo when an apply has no op that fits', async () => {
    const sheet = await open()
    await sheet.collab.apply([size(100)])
    await sheet.collab.undo()
    await sheet.collab.apply([{ type: 'setNote', ...cell('no', 'a'), note: 'x' }])
    expect(await sheet.collab.undo()).toEqual([])
    await sheet.collab.redo()
    expect(width(sheet)).toBe(100)
    await sheet.collab.undo()
    await sheet.collab.apply([size(90)])
    expect(await sheet.collab.redo()).toEqual([])
  })
})

describe('sheetCollab: a document with no sheet', () => {
  it('gets one new sheet, and the workbook has it', async () => {
    const { book, peer, errors } = await open()
    await peer([{ type: 'removeSheet', id: 's1' }])
    expect(errors).toEqual([])
    expect(book.sheets.map(({ id, name }) => [id, name])).toEqual([['sheet', 'Sheet1']])
    expect(book.sheets[0]!.rows).toHaveLength(20)
    expect(book.sheets[0]!.cols).toHaveLength(8)
  })

  it('gets a new empty sheet also when the peers remove the new sheet', async () => {
    const { book, handle, peer, errors } = await open()
    await peer([{ type: 'removeSheet', id: 's1' }])
    await peer([{ type: 'setCell', ...cell('r1', 'c1', 'sheet'), value: 5 }])
    await peer([{ type: 'removeSheet', id: 'sheet' }])
    await peer([{ type: 'removeSheet', id: 'sheet2' }])
    expect(errors).toEqual([])
    expect(book.sheets.map(({ id, name }) => [id, name])).toEqual([['sheet3', 'Sheet1']])
    expect(book.sheets[0]!.rows).toHaveLength(20)
    expect(readSheet(handle).sheets[0]!.cells).toEqual([])
  })
})

describe('sheetCollab: the presence of a peer that is not correct', () => {
  it('has no range when a corner has no row or no column', async () => {
    const { handle, collab } = await open()
    const show = (selection: JsonValue) => {
      const user = { id: 'ben', name: 'Ben', color: '#b91c1c' }
      handle.awareness.peer('ben', { user, view: { sheet: { selection } } })
      return collab.peers[0]!.selection
    }
    const whole = range(['r1', 'a'], ['r2', 'b'])
    expect(show(whole)).toEqual(whole)
    expect(show(null)).toBeNull()
    expect(show('s1')).toBeNull()
    expect(show({ ...whole, sheet: 5 })).toBeNull()
    expect(show({ ...whole, start: null })).toBeNull()
    expect(show({ ...whole, start: { row: 'r1' } })).toBeNull()
    expect(show({ ...whole, end: 'r2' })).toBeNull()
    expect(show({ ...whole, end: { col: 'b' } })).toBeNull()
  })
})
