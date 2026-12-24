import { describe, expect, it } from 'vitest'
import { createDoc, MemoryAwareness, MemoryMap } from '@inlay-ts/core'
import type { JsonValue, RecordMap } from '@inlay-ts/core'
import { readSheet, writeSheetOps } from '../src/sheet.ts'
import type { SheetWireOp } from '../src/sheet.ts'

/** A sheet document in memory, with one sheet of three rows and two columns. */
function sheetHandle() {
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
  ])
  return handle
}

const cell = (row: string, col: string) => ({ sheet: 's1', row, col })
const range = (from: [string, string], to: [string, string], sheet = 's1') => ({
  sheet,
  start: { row: from[0], col: from[1] },
  end: { row: to[0], col: to[1] },
})
const key = (...parts: string[]) => JSON.stringify(parts)

/** The first sheet of the document after `ops`. */
function sheetAfter(ops: SheetWireOp[], handle = sheetHandle()) {
  writeSheetOps(handle, ops)
  const doc = readSheet(handle)
  const [sheet] = doc.sheets
  if (!sheet) throw new Error('The document has no sheet.')
  return { doc, sheet, handle }
}

describe('writeSheetOps: the cells', () => {
  it('writes a value or a formula, and the formula wins', () => {
    const { sheet } = sheetAfter([
      { type: 'setCell', ...cell('r1', 'a'), value: 5 },
      { type: 'setCell', ...cell('r1', 'b'), value: 5, formula: '=1+1' },
      { type: 'setCell', ...cell('r2', 'a'), value: false },
      { type: 'setCell', ...cell('r2', 'b'), value: '' },
    ])
    expect(sheet.cells).toEqual([
      { row: 'r1', col: 'a', value: 5 },
      { row: 'r1', col: 'b', formula: '=1+1' },
      { row: 'r2', col: 'a', value: false },
      { row: 'r2', col: 'b', value: '' },
    ])
  })

  it('removes a cell with a null value, with no value, or with an empty formula and no value', () => {
    const fill: SheetWireOp[] = ['r1', 'r2', 'r3'].map(row => ({
      type: 'setCell',
      ...cell(row, 'a'),
      value: 1,
    }))
    const { sheet } = sheetAfter([
      ...fill,
      { type: 'setCell', ...cell('r1', 'a'), value: null },
      { type: 'setCell', ...cell('r2', 'a') },
      { type: 'setCell', ...cell('r3', 'a'), formula: '' },
    ])
    expect(sheet.cells).toEqual([])
  })

  it('does not write when it removes a cell, a note or a setting that is not there', () => {
    const handle = sheetHandle()
    const writes: string[] = []
    for (const name of ['sheet:cells', 'sheet:notes', 'sheet:formats', 'sheet:settings']) {
      handle.map(name).onChange(() => writes.push(name))
    }
    writeSheetOps(handle, [
      { type: 'setCell', ...cell('r1', 'a'), value: null },
      { type: 'setNote', ...cell('r1', 'a'), note: null },
      { type: 'setFormat', range: range(['r1', 'a'], ['r1', 'a']), format: null },
      { type: 'unmerge', range: range(['r1', 'a'], ['r1', 'b']) },
      { type: 'setName', name: 'Total', ref: null },
      { type: 'resizeCols', sheet: 's1', sizes: { a: null } },
    ])
    expect(writes).toEqual([])
  })

  it('writes and removes a note', () => {
    const first = sheetAfter([{ type: 'setNote', ...cell('r1', 'a'), note: 'Monthly' }])
    expect(first.sheet.cells).toEqual([{ row: 'r1', col: 'a', note: 'Monthly' }])
    const next = sheetAfter([{ type: 'setNote', ...cell('r1', 'a'), note: null }], first.handle)
    expect(next.sheet.cells).toEqual([])
  })

  it('writes a format and a style to each cell of a range, in each direction', () => {
    const { doc, sheet } = sheetAfter([
      { type: 'setFormat', range: range(['r2', 'b'], ['r1', 'a']), format: '0.00' },
      { type: 'setStyle', range: range(['r3', 'a'], ['r3', 'b']), style: { italic: true } },
    ])
    expect(sheet.cells).toEqual([
      { row: 'r1', col: 'a', format: '0.00' },
      { row: 'r1', col: 'b', format: '0.00' },
      { row: 'r2', col: 'a', format: '0.00' },
      { row: 'r2', col: 'b', format: '0.00' },
      { row: 'r3', col: 'a', style: 's1' },
      { row: 'r3', col: 'b', style: 's1' },
    ])
    expect(doc.styles).toEqual({ s1: { italic: true } })
  })

  it('removes a format and a style with null', () => {
    const all = range(['r1', 'a'], ['r1', 'b'])
    const { sheet } = sheetAfter([
      { type: 'setFormat', range: all, format: '0.00' },
      { type: 'setStyle', range: all, style: { bold: true } },
      { type: 'setFormat', range: range(['r1', 'a'], ['r1', 'a']), format: null },
      { type: 'setStyle', range: range(['r1', 'b'], ['r1', 'b']), style: null },
    ])
    expect(sheet.cells).toEqual([
      { row: 'r1', col: 'a', style: 's1' },
      { row: 'r1', col: 'b', format: '0.00' },
    ])
  })

  it('writes no format for a range of a sheet or of a line that the document does not have', () => {
    const { handle } = sheetAfter([
      { type: 'setFormat', range: range(['r1', 'a'], ['r1', 'a'], 'no'), format: '0' },
      { type: 'setFormat', range: range(['no', 'a'], ['r2', 'a']), format: '0' },
      { type: 'setFormat', range: range(['r1', 'no'], ['r2', 'a']), format: '0' },
    ])
    expect(handle.map('sheet:formats').entries()).toEqual([])
  })

  it('keeps each field of a style that has the right type, and drops the others', () => {
    const style = {
      bold: true,
      italic: false,
      underline: true,
      strike: true,
      wrap: true,
      color: '#111',
      fill: '#eee',
      align: 'right',
      valign: 'middle',
      border: { top: 'thin', right: 'thick', bottom: 2, left: 'thin', inner: 'x' },
      shadow: 'x',
    }
    const bad = {
      bold: 'yes',
      color: 5,
      align: 'justify',
      valign: 'center',
      border: 'thin',
    }
    const handle = sheetHandle()
    handle.map('sheet:styles').set(key('s1', 'r1', 'a'), style as JsonValue)
    handle.map('sheet:styles').set(key('s1', 'r1', 'b'), bad)
    handle.map('sheet:styles').set(key('s1', 'r2', 'a'), { border: null, align: 'left' })
    handle.map('sheet:styles').set(key('s1', 'r2', 'b'), { border: {}, valign: 'top' })
    const doc = readSheet(handle)
    expect(doc.styles).toStrictEqual({
      s1: {
        bold: true,
        italic: false,
        underline: true,
        strike: true,
        wrap: true,
        color: '#111',
        fill: '#eee',
        align: 'right',
        valign: 'middle',
        border: { top: 'thin', right: 'thick', left: 'thin' },
      },
      s2: {},
      s3: { align: 'left' },
      s4: { valign: 'top', border: {} },
    })
    expect(JSON.stringify(doc.styles['s1'])).toBe(
      '{"bold":true,"italic":false,"underline":true,"strike":true,"wrap":true,"color":"#111",' +
        '"fill":"#eee","align":"right","valign":"middle",' +
        '"border":{"top":"thin","right":"thick","left":"thin"}}',
    )
  })
})

describe('readSheet: the cells', () => {
  it('gives only the cells of the rows and the columns of each sheet', () => {
    const handle = sheetHandle()
    writeSheetOps(handle, [
      { type: 'addSheet', id: 's2', name: 'Notes', rows: ['r1'], cols: ['a'] },
    ])
    const cells = handle.map('sheet:cells')
    cells.set(key('s1', 'r1', 'a'), { value: 1 })
    cells.set(key('s2', 'r1', 'a'), { value: 2 })
    cells.set(key('s1', 'no', 'a'), { value: 3 })
    cells.set(key('s1', 'r1', 'no'), { value: 4 })
    cells.set(key('s1', 'r1'), { value: 5 })
    cells.set(key('s1', 'r1', 'a', 'x'), { value: 6 })
    cells.set('not json', { value: 7 })
    expect(readSheet(handle).sheets.map(sheet => sheet.cells)).toEqual([
      [{ row: 'r1', col: 'a', value: 1 }],
      [{ row: 'r1', col: 'a', value: 2 }],
    ])
  })
})

describe('readSheet: a value of a peer', () => {
  it('drops a value that is not a cell value, and a sheet with no size has no sizes', () => {
    const handle = sheetHandle()
    const values: JsonValue[] = [{ value: [1] }, { value: { a: 1 } }, { value: { error: '#N/A' } }]
    values.forEach((value, index) =>
      handle.map('sheet:cells').set(key('s1', `r${index + 1}`, 'a'), value),
    )
    const { sheet } = sheetAfter([], handle)
    expect(sheet.cells).toStrictEqual([
      { row: 'r1', col: 'a' },
      { row: 'r2', col: 'a' },
      { row: 'r3', col: 'a', value: { error: '#N/A' } },
    ])
    expect(Object.keys(sheet)).not.toContain('colSizes')
    expect(Object.keys(sheet)).not.toContain('rowSizes')
  })
})

describe('writeSheetOps: the rows and the columns', () => {
  it('inserts rows and columns before a line, at the end, and at the end for an unknown line', () => {
    const { sheet } = sheetAfter([
      { type: 'insertRows', sheet: 's1', ids: ['x1', 'x2'], before: 'r2' },
      { type: 'insertRows', sheet: 's1', ids: ['x3'], before: null },
      { type: 'insertRows', sheet: 's1', ids: ['x4'], before: 'no' },
      { type: 'insertCols', sheet: 's1', ids: ['y1', 'y2'], before: 'b' },
      { type: 'insertCols', sheet: 's1', ids: ['y3'], before: null },
    ])
    expect(sheet.rows).toEqual(['r1', 'x1', 'x2', 'r2', 'r3', 'x3', 'x4'])
    expect(sheet.cols).toEqual(['a', 'y1', 'y2', 'b', 'y3'])
  })

  it('deletes rows and columns, and ignores a line that is not there', () => {
    const { sheet } = sheetAfter([
      { type: 'deleteRows', sheet: 's1', ids: ['r1', 'no', 'r3'] },
      { type: 'deleteCols', sheet: 's1', ids: ['no', 'a'] },
    ])
    expect(sheet.rows).toEqual(['r2'])
    expect(sheet.cols).toEqual(['b'])
  })
})

describe('writeSheetOps: the settings', () => {
  it('merges and unmerges an area', () => {
    const area = range(['r1', 'a'], ['r2', 'b'])
    const first = sheetAfter([
      { type: 'merge', range: area },
      { type: 'merge', range: range(['r3', 'a'], ['r3', 'b']) },
    ])
    expect(first.sheet.merges).toEqual([
      { start: { row: 'r1', col: 'a' }, end: { row: 'r2', col: 'b' } },
      { start: { row: 'r3', col: 'a' }, end: { row: 'r3', col: 'b' } },
    ])
    const next = sheetAfter([{ type: 'unmerge', range: area }], first.handle)
    expect(next.sheet.merges).toEqual([
      { start: { row: 'r3', col: 'a' }, end: { row: 'r3', col: 'b' } },
    ])
  })

  it('writes the frozen panes, the sizes and the names, and removes a size and a name with null', () => {
    // A resize does not touch a name, also not this name of a peer.
    const noName = JSON.stringify(['name', null])
    const start = sheetHandle()
    start.map('sheet:settings').set(noName, 'kept')
    const { doc, sheet, handle } = sheetAfter(
      [
        { type: 'freeze', sheet: 's1', rows: 1, cols: 2 },
        { type: 'resizeCols', sheet: 's1', sizes: { a: 180, b: 90 } },
        { type: 'resizeRows', sheet: 's1', sizes: { r1: 40, r2: 50 } },
        { type: 'resizeCols', sheet: 's1', sizes: { b: null } },
        { type: 'resizeRows', sheet: 's1', sizes: { r1: null } },
        { type: 'setName', name: 'Total', ref: 's1!a1' },
        { type: 'setName', name: 'Other', ref: 's1!a2' },
        { type: 'setName', name: 'Other', ref: null },
      ],
      start,
    )
    expect(sheet.frozen).toEqual({ rows: 1, cols: 2 })
    expect(handle.map('sheet:settings').get(noName)).toBe('kept')
    expect(sheet.colSizes).toEqual({ a: 180 })
    expect(sheet.rowSizes).toEqual({ r2: 50 })
    expect(doc.names).toEqual([{ name: 'Total', ref: 's1!a1' }])
  })
})

describe('writeSheetOps: the sheets', () => {
  it('adds, renames and removes a sheet, and ignores a sheet that is not there', () => {
    const { doc, handle } = sheetAfter([
      { type: 'addSheet', id: 's2', name: 'Notes', rows: ['n1', 'n2'], cols: ['c1'] },
      { type: 'addSheet', id: 's3', name: 'Gone', rows: ['n1'], cols: ['c1'] },
      { type: 'renameSheet', id: 's2', name: 'Plan' },
      { type: 'renameSheet', id: 'no', name: 'Lost' },
      { type: 'removeSheet', id: 's3' },
      { type: 'removeSheet', id: 'no' },
    ])
    expect(doc.sheets.map(sheet => [sheet.id, sheet.name, sheet.rows, sheet.cols])).toEqual([
      ['s1', 'Budget', ['r1', 'r2', 'r3'], ['a', 'b']],
      ['s2', 'Plan', ['n1', 'n2'], ['c1']],
    ])
    writeSheetOps(handle, [{ type: 'mystery' } as never])
    expect(readSheet(handle)).toEqual(doc)
  })

  it('marks each write with the origin', () => {
    const handle = sheetHandle()
    const origins = new Map<string, Set<unknown>>()
    const names = ['records:sheet', 'sheet:cells', 'sheet:notes', 'sheet:formats', 'sheet:styles']
    for (const name of [...names, 'sheet:settings']) {
      const seen = new Set<unknown>()
      origins.set(name, seen)
      handle.map(name).onChange((_keys, from) => seen.add(from))
    }
    const one = range(['r1', 'a'], ['r1', 'a'])
    const fill: SheetWireOp[] = [
      { type: 'setCell', ...cell('r1', 'a'), value: 1 },
      { type: 'setNote', ...cell('r1', 'a'), note: 'n' },
      { type: 'setFormat', range: one, format: '0' },
      { type: 'setStyle', range: one, style: { bold: true } },
      { type: 'insertRows', sheet: 's1', ids: ['x1'], before: 'r1' },
      { type: 'insertRows', sheet: 's1', ids: ['x2'], before: null },
      { type: 'merge', range: one },
      { type: 'freeze', sheet: 's1', rows: 1, cols: 1 },
      { type: 'resizeCols', sheet: 's1', sizes: { a: 50 } },
      { type: 'setName', name: 'Total', ref: 'x' },
      { type: 'addSheet', id: 's2', name: 'Notes', rows: ['n1'], cols: ['c1'] },
      { type: 'renameSheet', id: 's2', name: 'Plan' },
    ]
    const clear: SheetWireOp[] = [
      { type: 'setCell', ...cell('r1', 'a') },
      { type: 'setNote', ...cell('r1', 'a'), note: null },
      { type: 'setFormat', range: one, format: null },
      { type: 'setStyle', range: one, style: null },
      { type: 'deleteRows', sheet: 's1', ids: ['x1'] },
      { type: 'unmerge', range: one },
      { type: 'removeSheet', id: 's2' },
    ]
    for (const op of [...fill, ...clear]) {
      for (const seen of origins.values()) seen.clear()
      writeSheetOps(handle, [op], 'ana')
      const all = [...origins.values()].flatMap(seen => [...seen])
      expect([op.type, ...all]).toEqual([op.type, ...all.map(() => 'ana')])
      expect(all.length, op.type).toBeGreaterThan(0)
    }
  })
})

describe('readSheet: the settings of a peer', () => {
  /** The first sheet of a document with the settings `entries`. */
  const withSettings = (entries: [string, JsonValue][]) => {
    const handle = sheetHandle()
    for (const [name, value] of entries) handle.map('sheet:settings').set(name, value)
    return sheetAfter([], handle)
  }

  it('ignores a key that this code did not write', () => {
    const { doc, sheet } = withSettings([
      ['not json', true],
      [JSON.stringify({ frozen: 's1' }), { rows: 1, cols: 1 }],
      [JSON.stringify(['frozen', 5]), { rows: 1, cols: 1 }],
      [key('frozen'), { rows: 1, cols: 1 }],
      [key('size'), 50],
      [key('name'), 'ref'],
      [key('merge'), true],
      [key('other', 's1'), true],
      [key('other', 's1', 'x'), { rows: 1, cols: 1 }],
      [key('frozen'), null],
    ])
    expect(sheet).toEqual({
      id: 's1',
      name: 'Budget',
      rows: ['r1', 'r2', 'r3'],
      cols: ['a', 'b'],
      cells: [],
      frozen: { rows: 0, cols: 0 },
      merges: [],
    })
    expect(doc.names).toEqual([])
  })

  it('ignores frozen panes that are not two numbers', () => {
    expect(withSettings([[key('frozen', 's1'), 'x']]).sheet.frozen).toEqual({ rows: 0, cols: 0 })
    expect(withSettings([[key('frozen', 's1'), { rows: 1 }]]).sheet.frozen).toEqual({
      rows: 0,
      cols: 0,
    })
    expect(withSettings([[key('frozen', 's1'), { rows: '1', cols: 1 }]]).sheet.frozen).toEqual({
      rows: 0,
      cols: 0,
    })
    expect(withSettings([[key('frozen', 's1'), { rows: 1.7, cols: 1 }]]).sheet.frozen).toEqual({
      rows: 1,
      cols: 1,
    })
  })

  it('puts each size in the limits of Lattice for its axis', () => {
    const { sheet } = withSettings([
      [key('size', 's1', 'cols', 'a'), 5000],
      [key('size', 's1', 'cols', 'b'), 99.5],
      [key('size', 's1', 'rows', 'r1'), 3],
      [key('size', 's1', 'rows', 'r2'), 5000],
    ])
    expect(sheet.colSizes).toEqual({ a: 2000, b: 100 })
    expect(sheet.rowSizes).toEqual({ r1: 16, r2: 400 })
  })

  it('ignores a size with a bad key or a bad value', () => {
    const { sheet } = withSettings([
      [key('size', 's1', 'cols'), 50],
      [key('size', 's1', 'cols', 'a', 'x'), 50],
      [key('size', 's1', 'depth', 'a'), 50],
      [key('size', 's1', 'cols', 'b'), 0],
      [key('size', 's1', 'rows', 'r1'), '50'],
      [key('size', 's1', 'rows', 'r2'), -4],
      [key('size', 's1', 'rows', 'r3'), 44],
      [key('size', 's2', 'rows', 'r1'), 44],
      [key('size', 's1', 'rows', 'no'), 44],
    ])
    expect(sheet.colSizes).toBeUndefined()
    expect(sheet.rowSizes).toEqual({ r3: 44 })
  })

  it('ignores a name that is not a string, and keeps one name for each spelling without case', () => {
    const { doc } = withSettings([
      [key('name', 'Total'), 5],
      [key('name', 'rate'), 's1!a2'],
      [key('name', 'Rate'), 's1!a1'],
      [key('name', 'RATE'), 's1!a3'],
      [key('name', 'A1'), 's1!a1'],
      [key('name', '_ok.1'), 's1!b1'],
    ])
    expect(doc.names).toEqual([
      { name: 'RATE', ref: 's1!a3' },
      { name: '_ok.1', ref: 's1!b1' },
    ])
  })

  it('ignores a merge with a bad key or a value that is not true', () => {
    const { sheet } = withSettings([
      [key('merge', 's1', 'r1', 'a', 'r1'), true],
      [key('merge', 's1', 'r1', 'a', 'r1', 'b', 'x'), true],
      [key('merge', 's1', 'r2', 'a', 'r2', 'b'), 1],
      [key('merge', 's1', 'r3', 'a', 'r3', 'b'), true],
      [key('merge', 's1', 'r3', 'a', 'no', 'b'), true],
      [key('merge', 's1', 'r3', 'no', 'r3', 'b'), true],
      [key('merge', 's2', 'r1', 'a', 'r1', 'b'), true],
    ])
    expect(sheet.merges).toEqual([{ start: { row: 'r3', col: 'a' }, end: { row: 'r3', col: 'b' } }])
  })
})
