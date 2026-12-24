// The sheet kind on Inlay (work item I16, ADR 0005): a Lattice sheet on a Dovetail document.
//
// The sheets, the rows and the columns are records of `records:sheet`, so two rows that two
// people insert at the same place both stay, in one order. Each field of each cell is its own key
// (the last write wins), so a value and a note of one cell merge. The other settings (the frozen
// panes, the names and the merges) are keys of `sheet:settings`.
//
// `sheetCollab` implements the `SheetCollab` of `@ember-lattice/sheet` 1.2.0. The types here are
// structural, so this entry has no runtime dependency on Lattice.
import { fitSize } from '@ember-lattice/sheet'
import { Records, views } from '@inlay-ts/core'
import type {
  JsonObject,
  JsonValue,
  KindHandle,
  PresenceAwareness,
  RecordMap,
} from '@inlay-ts/core'

/** A cell value of Lattice. */
export type CellValue = number | string | boolean | null | { error: string }

/** A cell position by ids. */
export interface CellRef {
  sheet: string
  row: string
  col: string
}

/** A rectangle by the ids of its top-left and bottom-right cells. */
export interface RangeRef {
  sheet: string
  start: { row: string; col: string }
  end: { row: string; col: string }
}

/** A merged area of one sheet. */
export interface Area {
  start: { row: string; col: string }
  end: { row: string; col: string }
}

type Border = { top?: string; right?: string; bottom?: string; left?: string }

/** The style of a cell: the fields of the Lattice `CellStyle`, typed structurally. */
export interface SheetStyle {
  bold?: boolean
  italic?: boolean
  underline?: boolean
  strike?: boolean
  color?: string
  fill?: string
  align?: 'left' | 'center' | 'right'
  valign?: 'top' | 'middle' | 'bottom'
  wrap?: boolean
  border?: Border
}

const FLAGS = ['bold', 'italic', 'underline', 'strike', 'wrap'] as const
const COLORS = ['color', 'fill'] as const
const SIDES = ['top', 'right', 'bottom', 'left'] as const
const ALIGNS = ['left', 'center', 'right'] as const
const VALIGNS = ['top', 'middle', 'bottom'] as const

const oneOf = <T extends string>(options: readonly T[], value: unknown): T | undefined =>
  options.find(option => option === value)

type StyleSource = { readonly [key: string]: unknown }

/** Puts the flags and the colors of `source` that have the right type into `style`. */
function copyFlags(source: StyleSource, style: SheetStyle): void {
  for (const flag of FLAGS) if (typeof source[flag] === 'boolean') style[flag] = source[flag]
  for (const color of COLORS) if (typeof source[color] === 'string') style[color] = source[color]
}

/** The sides of a stored border that are strings. */
function cleanBorder(border: object): Border {
  const sides: Border = {}
  for (const side of SIDES) {
    const value: unknown = Reflect.get(border, side)
    if (typeof value === 'string') sides[side] = value
  }
  return sides
}

/**
 * The style as it goes into the document, or as it comes out. Only the `CellStyle` fields with
 * the right type stay, so a stored style that a different client wrote cannot break the sheet.
 */
function cleanStyle(source: StyleSource): SheetStyle {
  const style: SheetStyle = {}
  copyFlags(source, style)
  const align = oneOf(ALIGNS, source['align'])
  if (align) style.align = align
  const valign = oneOf(VALIGNS, source['valign'])
  if (valign) style.valign = valign
  const border = source['border']
  if (typeof border === 'object' && border !== null) style.border = cleanBorder(border)
  return style
}

/** The style as a JSON object for the document. */
function styleJson(style: SheetStyle): JsonObject {
  const json: JsonObject = {}
  for (const [key, value] of Object.entries(cleanStyle({ ...style }))) json[key] = value
  return json
}

/** The ops that go over the wire (`SheetWireOp` of `@ember-lattice/sheet`). */
export type SheetWireOp =
  | {
      type: 'setCell'
      sheet: string
      row: string
      col: string
      value?: CellValue
      formula?: string
    }
  | { type: 'insertRows'; sheet: string; ids: string[]; before: string | null }
  | { type: 'deleteRows'; sheet: string; ids: string[] }
  | { type: 'insertCols'; sheet: string; ids: string[]; before: string | null }
  | { type: 'deleteCols'; sheet: string; ids: string[] }
  | { type: 'setFormat'; range: RangeRef; format: string | null }
  | { type: 'setStyle'; range: RangeRef; style: SheetStyle | null }
  | { type: 'merge'; range: RangeRef }
  | { type: 'unmerge'; range: RangeRef }
  | { type: 'setName'; name: string; ref: string | null }
  | { type: 'addSheet'; id: string; name: string; rows: string[]; cols: string[] }
  | { type: 'removeSheet'; id: string }
  | { type: 'renameSheet'; id: string; name: string }
  | { type: 'setNote'; sheet: string; row: string; col: string; note: string | null }
  | { type: 'freeze'; sheet: string; rows: number; cols: number }
  | { type: 'resizeCols'; sheet: string; sizes: Record<string, number | null> }
  | { type: 'resizeRows'; sheet: string; sizes: Record<string, number | null> }

/** The stored fields of one cell. `style` is the id of a style of the workbook. */
export interface SheetCell {
  value?: CellValue
  formula?: string
  note?: string
  format?: string
  style?: string
}

/** A sheet as `Workbook.load` of Lattice reads it. */
export interface SheetData {
  id: string
  name: string
  rows: string[]
  cols: string[]
  cells: (SheetCell & { row: string; col: string })[]
  frozen: { rows: number; cols: number }
  merges: Area[]
  /** The width of each column that does not have the default width, in px. */
  colSizes?: Record<string, number>
  /** The height of each row that does not have the default height, in px. */
  rowSizes?: Record<string, number>
}

/** A workbook as `Workbook.load` of Lattice reads it (`WorkbookDoc`). */
export interface SheetDoc {
  sheets: SheetData[]
  names: { name: string; ref: string }[]
  styles: Record<string, SheetStyle>
}

/** The parts of a Lattice `Sheet` that the collab reads. */
export interface SheetModel {
  readonly id: string
  readonly name: string
  readonly rows: readonly string[]
  readonly cols: readonly string[]
  readonly frozen: { rows: number; cols: number }
  readonly merges: readonly Area[]
  readonly colSizes: Readonly<Record<string, number>>
  readonly rowSizes: Readonly<Record<string, number>>
  cell(row: string, col: string): SheetCell | undefined
  cellsOf(range: RangeRef): Iterable<[string, string]>
}

/** The parts of a Lattice `Workbook` that the collab reads and changes. */
export interface SheetBook {
  readonly sheets: readonly SheetModel[]
  readonly names: Record<string, string>
  readonly styles: ReadonlyMap<string, SheetStyle>
  sheet(id: string): SheetModel
  apply(ops: SheetWireOp[]): Promise<unknown>
}

/** Another user on the sheet (`SheetPeer` of `@ember-lattice/sheet`). */
export interface SheetPeer {
  clientId: string
  name: string
  color: string
  cursor: CellRef | null
  selection: RangeRef | null
  editing: CellRef | null
  seen: number
}

/** `SheetCollab` of `@ember-lattice/sheet` 1.2.0. */
export interface SheetCollab {
  readonly peers: SheetPeer[]
  onPresence: ((peers: SheetPeer[]) => void) | undefined
  onRemote: ((ops: SheetWireOp[]) => void) | undefined
  /** Applies in a row with the same `group` are one undo step (one resize drag of Lattice). */
  apply(ops: SheetWireOp[], options?: { group?: string }): Promise<void>
  undo(): Promise<SheetWireOp[]>
  redo(): Promise<SheetWireOp[]>
  setPresence(state: { cursor: CellRef | null; selection: RangeRef | null }): void
  setEditing(cell: CellRef | null): void
}

/** The collab of `sheetCollab`: a `SheetCollab` that a page can wait for and stop. */
export interface InlaySheetCollab extends SheetCollab {
  /** Resolves when the workbook has each change that arrived. */
  settled(): Promise<void>
  /** Stops the listeners. */
  destroy(): void
}

/** The parts of a Dovetail `DocHandle` that the sheet uses. */
export interface SheetHandle extends KindHandle {
  readonly awareness: PresenceAwareness
}

const RECORDS = 'records:sheet'
const CELLS = 'sheet:cells'
const NOTES = 'sheet:notes'
const FORMATS = 'sheet:formats'
const STYLES = 'sheet:styles'
const SETTINGS = 'sheet:settings'
const CELL_MAPS = [CELLS, NOTES, FORMATS, STYLES] as const

type CellMap = (typeof CELL_MAPS)[number]

const sheetId = (sheet: string) => JSON.stringify(['sheet', sheet])
const axisId = (sheet: string, axis: Axis) => JSON.stringify([axis, sheet])
const lineId = (sheet: string, axis: Axis, id: string) => JSON.stringify([axis, sheet, id])
const cellKey = (sheet: string, row: string, col: string) => JSON.stringify([sheet, row, col])
const frozenKey = (sheet: string) => JSON.stringify(['frozen', sheet])
const sizeKey = (sheet: string, axis: Axis, id: string) => JSON.stringify(['size', sheet, axis, id])
/** The axis of a resize op. */
const sizeAxis = (type: 'resizeCols' | 'resizeRows'): Axis =>
  type === 'resizeCols' ? 'cols' : 'rows'
const nameKey = (name: string) => JSON.stringify(['name', name])
const mergeKey = (sheet: string, area: Area) =>
  JSON.stringify(['merge', sheet, area.start.row, area.start.col, area.end.row, area.end.col])

type Axis = 'rows' | 'cols'

const isObject = (value: JsonValue | undefined): value is JsonObject =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const isStrings = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every(item => typeof item === 'string')

/** The parts of a stored key, or null for a key that this code did not write. */
function parseKey(key: string): string[] | null {
  try {
    const parts: unknown = JSON.parse(key)
    return isStrings(parts) ? parts : null
  } catch {
    return null
  }
}

/** The cell of a key of a cell map, or null for a key that this code did not write. */
function parseCellKey(key: string): CellRef | null {
  const parts = parseKey(key)
  if (!parts || parts.length !== 3) return null
  const [sheet = '', row = '', col = ''] = parts
  return { sheet, row, col }
}

function isCellValue(value: JsonValue | undefined): value is CellValue {
  if (value === null || ['number', 'string', 'boolean'].includes(typeof value)) return true
  return isObject(value) && typeof value['error'] === 'string'
}

/** The sheets of the document, in order, with their rows and columns. */
interface Axes {
  sheets: { id: string; name: string; rows: string[]; cols: string[] }[]
  find(sheet: string): { rows: string[]; cols: string[] } | undefined
}

/** The characters that a sheet name of IronCalc and Excel cannot have. */
const BAD_NAME = /[[\]:*?/\\]/g
const MAX_NAME = 31

/**
 * Valid sheet names that are unique without case, in document order, so that each client gives
 * the same names. IronCalc refuses a workbook with a duplicate or a bad name.
 */
function sheetNames(names: readonly string[]): string[] {
  const used = new Set<string>()
  return names.map((raw, index) => {
    const base =
      raw
        .replace(BAD_NAME, '')
        .trim()
        .replace(/^'+|'+$/g, '')
        .slice(0, MAX_NAME)
        .trim() || `Sheet${index + 1}`
    let name = base
    for (let n = 2; used.has(name.toLowerCase()); n++) {
      const tail = ` (${n})`
      name = base.slice(0, MAX_NAME - tail.length) + tail
    }
    used.add(name.toLowerCase())
    return name
  })
}

function readAxes(records: Records): Axes {
  const tree = records.tree()
  const lines = (sheet: string, axis: Axis) =>
    (tree.get(axisId(sheet, axis)) ?? []).flatMap(line =>
      typeof line['key'] === 'string' ? [line['key']] : [],
    )
  const sheets = (tree.get(null) ?? []).flatMap(record => {
    const id = record['sheet']
    const name = record['name']
    if (record['element'] !== 'sheet' || typeof id !== 'string' || typeof name !== 'string')
      return []
    return [{ id, name, rows: lines(id, 'rows'), cols: lines(id, 'cols') }]
  })
  const names = sheetNames(sheets.map(sheet => sheet.name))
  sheets.forEach((sheet, index) => (sheet.name = names[index] ?? sheet.name))
  return { sheets, find: id => sheets.find(sheet => sheet.id === id) }
}

/** The cells of the rectangle `range`, as row and column ids. */
function cellsIn(axes: Axes, range: RangeRef): [string, string][] {
  const sheet = axes.find(range.sheet)
  if (!sheet) return []
  const span = (ids: string[], a: string, b: string) => {
    const [from, to] = [ids.indexOf(a), ids.indexOf(b)].sort((x, y) => x - y)
    return from === undefined || to === undefined || from < 0 ? [] : ids.slice(from, to + 1)
  }
  const rows = span(sheet.rows, range.start.row, range.end.row)
  const cols = span(sheet.cols, range.start.col, range.end.col)
  return rows.flatMap(row => cols.map((col): [string, string] => [row, col]))
}

/** Writes `value` at `key`, or deletes the key for undefined or null. */
function put(map: RecordMap, key: string, value: JsonValue | undefined, origin: unknown) {
  if (value === undefined || value === null) {
    if (map.get(key) !== undefined) map.delete(key, origin)
  } else map.set(key, value, origin)
}

/** The op of `SheetWireOp` that has the type `T`. */
type Op<T extends SheetWireOp['type']> = Extract<SheetWireOp, { type: T }>
type CellOp = Op<'setCell' | 'setNote' | 'setFormat' | 'setStyle'>
type LineOp = Op<'insertRows' | 'insertCols' | 'deleteRows' | 'deleteCols'>
type SheetOp = Op<'addSheet' | 'removeSheet' | 'renameSheet'>

/** The records and the maps of a document for one call of `writeSheetOps`, with its origin. */
interface Writer {
  records: Records
  map(name: CellMap | typeof SETTINGS): RecordMap
  origin: unknown
}

function writeCell(writer: Writer, op: Op<'setCell'>): void {
  const value: JsonValue | undefined = op.formula
    ? { formula: op.formula }
    : op.value === undefined || op.value === null
      ? undefined
      : { value: op.value }
  put(writer.map(CELLS), cellKey(op.sheet, op.row, op.col), value, writer.origin)
}

function writeFormats(writer: Writer, op: Op<'setFormat' | 'setStyle'>): void {
  for (const [row, col] of cellsIn(readAxes(writer.records), op.range)) {
    const key = cellKey(op.range.sheet, row, col)
    if (op.type === 'setFormat') put(writer.map(FORMATS), key, op.format, writer.origin)
    else put(writer.map(STYLES), key, op.style && styleJson(op.style), writer.origin)
  }
}

function insertLines({ records, origin }: Writer, op: Op<'insertRows' | 'insertCols'>): void {
  const axis: Axis = op.type === 'insertRows' ? 'rows' : 'cols'
  const parent = axisId(op.sheet, axis)
  const before = op.before === null ? undefined : lineId(op.sheet, axis, op.before)
  for (const id of op.ids) {
    const place = before && records.get(before) ? { parent, before } : { parent }
    records.put({ id: lineId(op.sheet, axis, id), key: id }, place, origin)
  }
}

function deleteLines({ records, origin }: Writer, op: Op<'deleteRows' | 'deleteCols'>): void {
  const axis: Axis = op.type === 'deleteRows' ? 'rows' : 'cols'
  for (const id of op.ids) {
    if (records.get(lineId(op.sheet, axis, id))) records.remove(lineId(op.sheet, axis, id), origin)
  }
}

function addSheet({ records, origin }: Writer, op: Op<'addSheet'>): void {
  records.put({ id: sheetId(op.id), element: 'sheet', sheet: op.id, name: op.name }, {}, origin)
  for (const axis of ['rows', 'cols'] as const) {
    const parent = axisId(op.id, axis)
    records.put({ id: parent, element: axis }, { parent: sheetId(op.id) }, origin)
    for (const id of op[axis]) {
      records.put({ id: lineId(op.id, axis, id), key: id }, { parent }, origin)
    }
  }
}

/** Writes an op of the sheets: a new sheet, a remove or a new name. */
function writeSheetOp(writer: Writer, op: SheetOp): void {
  const { records, origin } = writer
  switch (op.type) {
    case 'addSheet':
      addSheet(writer, op)
      break
    case 'removeSheet':
      if (records.get(sheetId(op.id))) records.remove(sheetId(op.id), origin)
      break
    case 'renameSheet':
      if (records.get(sheetId(op.id))) records.patch(sheetId(op.id), { name: op.name }, origin)
      break
  }
}

function writeMerge({ map, origin }: Writer, op: Op<'merge' | 'unmerge'>): void {
  const key = mergeKey(op.range.sheet, op.range)
  put(map(SETTINGS), key, op.type === 'merge' ? true : undefined, origin)
}

/** Each line has its own key: two people that resize two lines both keep their size. */
function writeSizes({ map, origin }: Writer, op: Op<'resizeCols' | 'resizeRows'>): void {
  for (const [id, size] of Object.entries(op.sizes))
    put(map(SETTINGS), sizeKey(op.sheet, sizeAxis(op.type), id), size, origin)
}

/** Writes an op of the settings. An op of the sheets goes to `writeSheetOp`. */
function writeSettingOp(writer: Writer, op: Exclude<SheetWireOp, CellOp | LineOp>): void {
  const { map, origin } = writer
  switch (op.type) {
    case 'merge':
    case 'unmerge':
      writeMerge(writer, op)
      break
    case 'freeze':
      put(map(SETTINGS), frozenKey(op.sheet), { rows: op.rows, cols: op.cols }, origin)
      break
    case 'resizeCols':
    case 'resizeRows':
      writeSizes(writer, op)
      break
    case 'setName':
      put(map(SETTINGS), nameKey(op.name), op.ref, origin)
      break
    default:
      writeSheetOp(writer, op)
  }
}

/** Writes an op of the rows or of the columns. Each other op goes to `writeSettingOp`. */
function writeLineOp(writer: Writer, op: Exclude<SheetWireOp, CellOp>): void {
  switch (op.type) {
    case 'insertRows':
    case 'insertCols':
      insertLines(writer, op)
      break
    case 'deleteRows':
    case 'deleteCols':
      deleteLines(writer, op)
      break
    default:
      writeSettingOp(writer, op)
  }
}

/** Writes one op. An op of the cells is written here, and each other op goes to `writeLineOp`. */
function writeOp(writer: Writer, op: SheetWireOp): void {
  switch (op.type) {
    case 'setCell':
      writeCell(writer, op)
      break
    case 'setNote':
      put(writer.map(NOTES), cellKey(op.sheet, op.row, op.col), op.note, writer.origin)
      break
    case 'setFormat':
    case 'setStyle':
      writeFormats(writer, op)
      break
    default:
      writeLineOp(writer, op)
  }
}

/** Writes the ops into the document of `handle`. `origin` marks the writes. */
export function writeSheetOps(
  handle: KindHandle,
  ops: readonly SheetWireOp[],
  origin?: unknown,
): void {
  const records = new Records(handle.map(RECORDS))
  const map = (name: CellMap | typeof SETTINGS) => handle.map(name)
  const writer: Writer = { records, map, origin }
  for (const op of ops) writeOp(writer, op)
}

/** Puts the formula or the value of a stored cell into `cell`. The formula wins. */
function readContent(cell: Pick<SheetCell, 'value' | 'formula'>, stored: JsonValue | undefined) {
  if (!isObject(stored)) return
  if (typeof stored['formula'] === 'string') cell.formula = stored['formula']
  else if (isCellValue(stored['value'])) cell.value = stored['value']
}

/** The fields of the cell at `key` from the four cell maps, with the style as JSON. */
function readCell(
  handle: KindHandle,
  key: string,
): Omit<SheetCell, 'style'> & { style?: SheetStyle } {
  const cell: Omit<SheetCell, 'style'> & { style?: SheetStyle } = {}
  readContent(cell, handle.map(CELLS).get(key))
  const note = handle.map(NOTES).get(key)
  if (typeof note === 'string') cell.note = note
  const format = handle.map(FORMATS).get(key)
  if (typeof format === 'string') cell.format = format
  const style = handle.map(STYLES).get(key)
  if (isObject(style)) cell.style = cleanStyle(style)
  return cell
}

/** A defined name that IronCalc takes: not a cell reference such as `A1` or `R1C1`. */
const NAME = /^[A-Za-z_\\][A-Za-z0-9_.\\]*$/
const REFERENCE = /^(?:[A-Za-z]{1,3}\d+|[Rr]\d*[Cc]?\d*)$/
const validName = (name: string) => NAME.test(name) && !REFERENCE.test(name)

const clamp = (value: number, max: number) => Math.max(0, Math.min(max, Math.trunc(value)))

/** A size that a peer can store. `fitSize` of Lattice puts it in the limits of its grid. */
const isSize = (value: JsonValue | undefined): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value > 0

/** The sizes of the lines in `ids`, or undefined when there is none. */
function sizesOf(
  sizes: Record<string, number> | undefined,
  ids: ReadonlySet<string>,
): Record<string, number> | undefined {
  const kept = Object.entries(sizes ?? {}).filter(([id]) => ids.has(id))
  return kept.length ? Object.fromEntries(kept) : undefined
}

/** The settings of `sheet:settings`, each by the id of its sheet or by its name. */
interface Settings {
  frozen: Map<string, { rows: number; cols: number }>
  names: Map<string, string>
  merges: Map<string, Area[]>
  sizes: Map<string, Record<Axis, Record<string, number>>>
}

function readFrozen(frozen: Settings['frozen'], sheet: string, value: JsonValue): void {
  if (!isObject(value)) return
  const { rows, cols } = value
  if (typeof rows === 'number' && typeof cols === 'number') frozen.set(sheet, { rows, cols })
}

/** Reads the size of one line. `parts` is the key: `size`, the sheet, the axis and the line. */
function readSize(sizes: Settings['sizes'], parts: string[], value: JsonValue): void {
  if (parts.length !== 4 || !isSize(value)) return
  const [, a, axis, id] = parts as [string, string, string, string]
  if (axis !== 'rows' && axis !== 'cols') return
  const sheet = sizes.get(a) ?? { rows: {}, cols: {} }
  // The limits of Lattice: the workbook keeps the same size, so no diff sends it again.
  sheet[axis][id] = fitSize(axis === 'cols' ? 'col' : 'row', value)
  sizes.set(a, sheet)
}

/** Reads one merge. `parts` is the key: `merge`, the sheet and the four lines of the area. */
function readMerge(merges: Settings['merges'], parts: string[], value: JsonValue): void {
  if (value !== true || parts.length !== 6) return
  const [, a, r1, c1, r2, c2] = parts as [string, string, string, string, string, string]
  merges.set(a, [
    ...(merges.get(a) ?? []),
    { start: { row: r1, col: c1 }, end: { row: r2, col: c2 } },
  ])
}

/** Reads one setting into `settings`. `parts` are the parts of its key. */
function readSetting(settings: Settings, parts: string[], value: JsonValue): void {
  const [what, a] = parts
  if (a === undefined) return
  switch (what) {
    case 'frozen':
      readFrozen(settings.frozen, a, value)
      break
    case 'size':
      readSize(settings.sizes, parts, value)
      break
    case 'name':
      if (typeof value === 'string') settings.names.set(a, value)
      break
    case 'merge':
      readMerge(settings.merges, parts, value)
      break
  }
}

/** Sorted, then one name for each spelling without case, so each client keeps the same one. */
function uniqueNames(names: Settings['names']): Settings['names'] {
  const unique = new Map<string, [string, string]>()
  for (const name of [...names.keys()].sort()) {
    const ref = names.get(name)
    if (ref !== undefined && validName(name) && !unique.has(name.toLowerCase()))
      unique.set(name.toLowerCase(), [name, ref])
  }
  return new Map(unique.values())
}

/** The frozen panes, the names and the merges in `sheet:settings`. */
function readSettings(handle: KindHandle): Settings {
  const settings: Settings = {
    frozen: new Map(),
    names: new Map(),
    merges: new Map(),
    sizes: new Map(),
  }
  for (const [key, value] of handle.map(SETTINGS).entries()) {
    const parts = parseKey(key)
    if (parts) readSetting(settings, parts, value)
  }
  return { ...settings, names: uniqueNames(settings.names) }
}

/** Gives each different style of the document an id, and keeps the styles by id. */
function styleSheet() {
  const styles: Record<string, SheetStyle> = {}
  const ids = new Map<string, string>()
  return {
    styles,
    idOf(style: SheetStyle): string {
      const json = JSON.stringify(style)
      const id = ids.get(json) ?? `s${ids.size + 1}`
      ids.set(json, id)
      styles[id] = style
      return id
    },
  }
}

/** The keys of the cells of each sheet, with the row and the column of each key. */
function cellKeys(handle: KindHandle): Map<string, { key: string; row: string; col: string }[]> {
  const keys = new Set(
    CELL_MAPS.flatMap(name =>
      handle
        .map(name)
        .entries()
        .map(([key]) => key),
    ),
  )
  const sheets = new Map<string, { key: string; row: string; col: string }[]>()
  for (const key of keys) {
    const ref = parseCellKey(key)
    if (!ref) continue
    const cells = sheets.get(ref.sheet) ?? []
    cells.push({ key, row: ref.row, col: ref.col })
    sheets.set(ref.sheet, cells)
  }
  return sheets
}

/** The place of each id of an axis. */
const places = (ids: readonly string[]) => new Map(ids.map((id, index) => [id, index]))

/** The frozen panes, the sizes and the merges of a sheet, for the lines that the sheet has. */
function areasOf(settings: Settings, { id, rows, cols }: Axes['sheets'][number]) {
  const live = { rows: new Set(rows), cols: new Set(cols) }
  const inSheet = ({ start, end }: Area) =>
    [start.row, end.row].every(row => live.rows.has(row)) &&
    [start.col, end.col].every(col => live.cols.has(col))
  const frozen = settings.frozen.get(id) ?? { rows: 0, cols: 0 }
  const sizes = settings.sizes.get(id)
  const colSizes = sizesOf(sizes?.cols, live.cols)
  const rowSizes = sizesOf(sizes?.rows, live.rows)
  return {
    sizes: { ...(colSizes && { colSizes }), ...(rowSizes && { rowSizes }) },
    frozen: { rows: clamp(frozen.rows, rows.length), cols: clamp(frozen.cols, cols.length) },
    merges: (settings.merges.get(id) ?? []).filter(inSheet),
  }
}

/**
 * The document as a Lattice `WorkbookDoc`. A cell, a merge or a frozen pane of a row, a column or
 * a sheet that is not there is not in it.
 */
export function readSheet(handle: KindHandle): SheetDoc {
  const axes = readAxes(new Records(handle.map(RECORDS)))
  const settings = readSettings(handle)
  const { styles, idOf } = styleSheet()
  const keys = cellKeys(handle)
  const sheets = axes.sheets.map((sheet): SheetData => {
    const rows = places(sheet.rows)
    const cols = places(sheet.cols)
    const cells: { place: [row: number, col: number]; cell: SheetData['cells'][number] }[] = []
    for (const { key, row, col } of keys.get(sheet.id) ?? []) {
      const place = [rows.get(row), cols.get(col)] as const
      if (place[0] === undefined || place[1] === undefined) continue
      const { style, ...fields } = readCell(handle, key)
      const cell: SheetData['cells'][number] = { row, col, ...fields }
      if (style) cell.style = idOf(style)
      cells.push({ place: [place[0], place[1]], cell })
    }
    cells.sort((a, b) => a.place[0] - b.place[0] || a.place[1] - b.place[1])
    const { sizes, frozen, merges } = areasOf(settings, sheet)
    return { ...sheet, ...sizes, cells: cells.map(({ cell }) => cell), frozen, merges }
  })
  const names = [...settings.names].map(([name, ref]) => ({ name, ref }))
  return { sheets, names, styles }
}

const sameJson = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null)
const sameArea = (a: Area, b: Area) =>
  a.start.row === b.start.row &&
  a.start.col === b.start.col &&
  a.end.row === b.end.row &&
  a.end.col === b.end.col

/** The ref of a name. A name can be `constructor`, which each object has. */
const nameOf = (book: SheetBook, name: string): string | undefined =>
  Object.hasOwn(book.names, name) ? book.names[name] : undefined

const findSheet = (book: SheetBook, id: string) => book.sheets.find(s => s.id === id)
const hasCell = (s: SheetModel | undefined, row: string, col: string) =>
  !!s && s.rows.includes(row) && s.cols.includes(col)

function fitsSizes(book: SheetBook, op: Op<'resizeCols' | 'resizeRows'>): SheetWireOp | null {
  const ids = findSheet(book, op.sheet)?.[sizeAxis(op.type)]
  const live = Object.entries(op.sizes).filter(([id]) => ids?.includes(id))
  return live.length ? { ...op, sizes: Object.fromEntries(live) } : null
}

function fitsInsert(book: SheetBook, op: Op<'insertRows' | 'insertCols'>): SheetWireOp | null {
  const s = findSheet(book, op.sheet)
  const ids = op.type === 'insertRows' ? s?.rows : s?.cols
  if (!ids || op.ids.some(id => ids.includes(id))) return null
  return op.before === null || ids.includes(op.before) ? op : null
}

function fitsDelete(book: SheetBook, op: Op<'deleteRows' | 'deleteCols'>): SheetWireOp | null {
  const s = findSheet(book, op.sheet)
  const ids = op.type === 'deleteRows' ? s?.rows : s?.cols
  const live = op.ids.filter(id => ids?.includes(id))
  return live.length ? { ...op, ids: live } : null
}

type RangeOp = Op<'setFormat' | 'setStyle' | 'merge' | 'unmerge'>

/** A sheet op if it fits the workbook now, else null. */
function fitsSheetOp(book: SheetBook, op: SheetOp): SheetWireOp | null {
  switch (op.type) {
    case 'addSheet':
      return findSheet(book, op.id) ? null : op
    case 'removeSheet':
      return findSheet(book, op.id) && book.sheets.length > 1 ? op : null
    case 'renameSheet':
      return findSheet(book, op.id) ? op : null
  }
}

/** A range op if the two corners of the range are in the sheet. A sheet op: see `fitsSheetOp`. */
function fitsRangeOp(book: SheetBook, op: RangeOp | SheetOp): SheetWireOp | null {
  switch (op.type) {
    case 'setFormat':
    case 'setStyle':
    case 'merge':
    case 'unmerge': {
      const s = findSheet(book, op.range.sheet)
      return hasCell(s, op.range.start.row, op.range.start.col) &&
        hasCell(s, op.range.end.row, op.range.end.col)
        ? op
        : null
    }
    default:
      return fitsSheetOp(book, op)
  }
}

/** A size op or a line op if it fits the workbook now, else null. */
function fitsLineOp(
  book: SheetBook,
  op: Op<'resizeCols' | 'resizeRows'> | LineOp | RangeOp | SheetOp,
): SheetWireOp | null {
  switch (op.type) {
    case 'resizeCols':
    case 'resizeRows':
      return fitsSizes(book, op)
    case 'insertRows':
    case 'insertCols':
      return fitsInsert(book, op)
    case 'deleteRows':
    case 'deleteCols':
      return fitsDelete(book, op)
    default:
      return fitsRangeOp(book, op)
  }
}

/** The op if it fits the workbook now, else null (the rules of `CollabSession` of Lattice). */
function fits(book: SheetBook, op: SheetWireOp): SheetWireOp | null {
  switch (op.type) {
    case 'setCell':
    case 'setNote':
      return hasCell(findSheet(book, op.sheet), op.row, op.col) ? op : null
    case 'freeze':
      return findSheet(book, op.sheet) ? op : null
    case 'setName':
      return op
    default:
      return fitsLineOp(book, op)
  }
}

function inverseOfSizes(book: SheetBook, op: Op<'resizeCols' | 'resizeRows'>): SheetWireOp[] {
  const model = book.sheet(op.sheet)
  const now = op.type === 'resizeCols' ? model.colSizes : model.rowSizes
  const sizes = Object.fromEntries(Object.keys(op.sizes).map(id => [id, now[id] ?? null]))
  return [{ type: op.type, sheet: op.sheet, sizes }]
}

function inverseOfCell(book: SheetBook, op: Op<'setCell'>): SheetWireOp[] {
  const cell = book.sheet(op.sheet).cell(op.row, op.col)
  const back: SheetWireOp = { type: 'setCell', sheet: op.sheet, row: op.row, col: op.col }
  if (cell?.formula) back.formula = cell.formula
  else if (cell?.value !== undefined) back.value = cell.value
  return [back]
}

function inverseOfMerge(book: SheetBook, op: Op<'merge' | 'unmerge'>): SheetWireOp[] {
  const merged = book.sheet(op.range.sheet).merges.some(m => sameArea(m, op.range))
  if (op.type === 'merge') return merged ? [] : [{ type: 'unmerge', range: op.range }]
  return merged ? [{ type: 'merge', range: op.range }] : []
}

function inverseOfFormats(book: SheetBook, op: Op<'setFormat' | 'setStyle'>): SheetWireOp[] {
  const sheet = book.sheet(op.range.sheet)
  return [...sheet.cellsOf(op.range)].map(([row, col]): SheetWireOp => {
    const range = { sheet: sheet.id, start: { row, col }, end: { row, col } }
    const cell = sheet.cell(row, col)
    if (op.type === 'setFormat') return { type: 'setFormat', range, format: cell?.format ?? null }
    return {
      type: 'setStyle',
      range,
      style: (cell?.style && book.styles.get(cell.style)) || null,
    }
  })
}

/** The ops that undo an op of the lines or of the sheets on the workbook before the op. */
function inverseOfLineOp(book: SheetBook, op: LineOp | SheetOp): SheetWireOp[] {
  switch (op.type) {
    case 'insertRows':
      return [{ type: 'deleteRows', sheet: op.sheet, ids: op.ids }]
    case 'insertCols':
      return [{ type: 'deleteCols', sheet: op.sheet, ids: op.ids }]
    case 'addSheet':
      return [{ type: 'removeSheet', id: op.id }]
    case 'renameSheet':
      return [{ type: 'renameSheet', id: op.id, name: book.sheet(op.id).name }]
    case 'deleteRows':
    case 'deleteCols':
    case 'removeSheet':
      // shortcut: a delete cannot be undone, as in `CollabSession` of Lattice.
      return []
  }
}

/** The ops that undo an op of the settings on the workbook before the op. */
function inverseOfSettingOp(book: SheetBook, op: Exclude<SheetWireOp, CellOp>): SheetWireOp[] {
  switch (op.type) {
    case 'freeze':
      return [{ type: 'freeze', sheet: op.sheet, ...book.sheet(op.sheet).frozen }]
    case 'resizeCols':
    case 'resizeRows':
      return inverseOfSizes(book, op)
    case 'merge':
    case 'unmerge':
      return inverseOfMerge(book, op)
    case 'setName':
      return [{ type: 'setName', name: op.name, ref: nameOf(book, op.name) ?? null }]
    default:
      return inverseOfLineOp(book, op)
  }
}

/** The ops that undo `op` on the workbook before `op` (the rules of `CollabSession`). */
function inverseOf(book: SheetBook, op: SheetWireOp): SheetWireOp[] {
  switch (op.type) {
    case 'setNote':
      return [{ ...op, note: book.sheet(op.sheet).cell(op.row, op.col)?.note ?? null }]
    case 'setCell':
      return inverseOfCell(book, op)
    case 'setFormat':
    case 'setStyle':
      return inverseOfFormats(book, op)
    default:
      return inverseOfSettingOp(book, op)
  }
}

/** The ops that insert the lines of `next` that `current` does not have, each in its place. */
function inserts(
  { sheet, axis }: { sheet: string; axis: Axis },
  current: readonly string[],
  next: string[],
): SheetWireOp[] {
  const have = new Set(current)
  const ops: SheetWireOp[] = []
  // From the end: the line after each new line is already in the workbook, or is inserted first.
  for (let i = next.length - 1; i >= 0; i--) {
    const id = next[i]
    if (id === undefined || have.has(id)) continue
    const before = next.slice(i + 1).find(line => have.has(line)) ?? null
    ops.push({ type: axis === 'rows' ? 'insertRows' : 'insertCols', sheet, ids: [id], before })
    have.add(id)
  }
  return ops
}

/** The op that deletes the lines of `current` that `next` does not have, or no op. */
function deletes(
  { sheet, axis }: { sheet: string; axis: Axis },
  current: readonly string[],
  next: readonly string[],
): SheetWireOp[] {
  const stay = new Set(next)
  const ids = current.filter(id => !stay.has(id))
  return ids.length ? [{ type: axis === 'rows' ? 'deleteRows' : 'deleteCols', sheet, ids }] : []
}

/** The document and the workbook of one `sheetCollab`. */
interface Sync {
  handle: KindHandle
  book: SheetBook
}

/** A cell of the document and of the workbook, and the maps of the cell that changed. */
interface CellDiff {
  ref: CellRef
  maps: ReadonlySet<CellMap>
  stored: ReturnType<typeof readCell>
  cell: SheetCell | undefined
}

const orNull = <T>(value: T | undefined): T | null => value ?? null

/** True when the value or the formula of the cell in the document is not as in the workbook. */
const valueDiffers = ({ stored, cell }: CellDiff): boolean =>
  stored.formula !== cell?.formula || (!stored.formula && !sameJson(stored.value, cell?.value))

/** The op that gives the workbook the value or the formula of a cell of the document. */
function setCellOp({ sheet, row, col }: CellRef, stored: CellDiff['stored']): SheetWireOp {
  const op: SheetWireOp = { type: 'setCell', sheet, row, col }
  if (stored.formula) op.formula = stored.formula
  else if (stored.value !== undefined) op.value = stored.value
  return op
}

/** The ops that make the value, the formula and the note of one cell equal to the document. */
function contentOps(diff: CellDiff): SheetWireOp[] {
  const { ref, maps, stored, cell } = diff
  const ops: SheetWireOp[] = []
  if (maps.has(CELLS) && valueDiffers(diff)) ops.push(setCellOp(ref, stored))
  if (maps.has(NOTES) && orNull(stored.note) !== orNull(cell?.note)) {
    ops.push({ type: 'setNote', ...ref, note: orNull(stored.note) })
  }
  return ops
}

/** The ops that make the format and the style of one cell equal to the document. */
function lookOps({ ref, maps, stored, cell }: CellDiff, book: SheetBook): SheetWireOp[] {
  const { sheet, row, col } = ref
  const range = { sheet, start: { row, col }, end: { row, col } }
  const ops: SheetWireOp[] = []
  if (maps.has(FORMATS) && orNull(stored.format) !== orNull(cell?.format)) {
    ops.push({ type: 'setFormat', range, format: orNull(stored.format) })
  }
  const style = cell?.style ? book.styles.get(cell.style) : undefined
  if (maps.has(STYLES) && !sameJson(stored.style, style)) {
    ops.push({ type: 'setStyle', range, style: orNull(stored.style) })
  }
  return ops
}

/** The ops that make one cell of the workbook equal to the document. */
function cellOps({ handle, book }: Sync, ref: CellRef, maps: ReadonlySet<CellMap>): SheetWireOp[] {
  const stored = readCell(handle, cellKey(ref.sheet, ref.row, ref.col))
  const cell = book.sheets.find(s => s.id === ref.sheet)?.cell(ref.row, ref.col)
  const diff: CellDiff = { ref, maps, stored, cell }
  return [...contentOps(diff), ...lookOps(diff, book)]
}

const ALL_CELL_MAPS: ReadonlySet<CellMap> = new Set(CELL_MAPS)

/** The ops of one diff, by their place in the result, and the cells that the diff compares. */
interface Diff {
  adds: SheetWireOp[]
  settings: SheetWireOp[]
  deletes: SheetWireOp[]
  touched: Map<string, Set<CellMap>>
}

const touch = (diff: Diff, sheet: string, cell: { row: string; col: string }) =>
  diff.touched.set(cellKey(sheet, cell.row, cell.col), new Set(ALL_CELL_MAPS))

/** The op that adds a sheet of the document. Each cell of the sheet is compared. */
function addSheetOps(diff: Diff, sheet: SheetData): void {
  diff.adds.push({
    type: 'addSheet',
    id: sheet.id,
    name: sheet.name,
    rows: sheet.rows,
    cols: sheet.cols,
  })
  for (const cell of sheet.cells) touch(diff, sheet.id, cell)
}

/** The cells of a new line can arrive before the line: each cell of the new lines is compared. */
function touchLines(diff: Diff, sheet: SheetData, lines: { axis: Axis; added: SheetWireOp[] }) {
  const { axis, added } = lines
  const fresh = new Set(added.flatMap(op => ('ids' in op ? op.ids : [])))
  for (const cell of sheet.cells) {
    if (fresh.has(axis === 'rows' ? cell.row : cell.col)) touch(diff, sheet.id, cell)
  }
}

/** The ops for the name, the rows and the columns of a sheet that the workbook has. */
function lineOps(diff: Diff, model: SheetModel, sheet: SheetData): void {
  if (model.name !== sheet.name)
    diff.adds.push({ type: 'renameSheet', id: sheet.id, name: sheet.name })
  for (const axis of ['rows', 'cols'] as const) {
    const added = inserts({ sheet: sheet.id, axis }, model[axis], sheet[axis])
    diff.adds.push(...added)
    diff.deletes.push(...deletes({ sheet: sheet.id, axis }, model[axis], sheet[axis]))
    if (added.length) touchLines(diff, sheet, { axis, added })
  }
}

/** The sizes of `next` that differ from `now`, with null for a size that is gone. */
function changedSizes(
  now: Readonly<Record<string, number>>,
  next: Readonly<Record<string, number>>,
): Record<string, number | null> {
  const sizes: Record<string, number | null> = {}
  for (const id of new Set([...Object.keys(now), ...Object.keys(next)])) {
    if (now[id] !== next[id]) sizes[id] = next[id] ?? null
  }
  return sizes
}

/** The ops for the sizes of the columns and of the rows that differ. */
function sizeOps(settings: SheetWireOp[], model: SheetModel | undefined, sheet: SheetData): void {
  for (const type of ['resizeCols', 'resizeRows'] as const) {
    const now = (type === 'resizeCols' ? model?.colSizes : model?.rowSizes) ?? {}
    const next = (type === 'resizeCols' ? sheet.colSizes : sheet.rowSizes) ?? {}
    const sizes = changedSizes(now, next)
    if (Object.keys(sizes).length) settings.push({ type, sheet: sheet.id, sizes })
  }
}

/** The ops for the frozen panes and the merges that differ. */
function areaOps(settings: SheetWireOp[], model: SheetModel | undefined, sheet: SheetData): void {
  const frozen = model?.frozen ?? { rows: 0, cols: 0 }
  if (!sameJson(frozen, sheet.frozen))
    settings.push({ type: 'freeze', sheet: sheet.id, ...sheet.frozen })
  mergeOps(settings, model?.merges ?? [], sheet)
}

/** The ops for the merges that differ. */
function mergeOps(settings: SheetWireOp[], merges: readonly Area[], sheet: SheetData): void {
  for (const area of sheet.merges) {
    if (!merges.some(m => sameArea(m, area)))
      settings.push({ type: 'merge', range: { sheet: sheet.id, ...area } })
  }
  for (const area of merges) {
    if (!sheet.merges.some(m => sameArea(m, area))) {
      settings.push({
        type: 'unmerge',
        range: { sheet: sheet.id, start: area.start, end: area.end },
      })
    }
  }
}

/** The ops that bring one sheet of the document into the workbook, but not its cells. */
function sheetOps(diff: Diff, book: SheetBook, sheet: SheetData): void {
  const model = book.sheets.find(s => s.id === sheet.id)
  if (!model) addSheetOps(diff, sheet)
  else lineOps(diff, model, sheet)
  sizeOps(diff.settings, model, sheet)
  areaOps(diff.settings, model, sheet)
}

/** The ops for the names that differ. */
function nameOps(settings: SheetWireOp[], book: SheetBook, doc: SheetDoc): void {
  const names = new Map(doc.names.map(({ name, ref }) => [name, ref]))
  for (const [name, ref] of names) {
    if (nameOf(book, name) !== ref) settings.push({ type: 'setName', name, ref })
  }
  for (const name of Object.keys(book.names)) {
    if (!names.has(name)) settings.push({ type: 'setName', name, ref: null })
  }
}

type Lines = Map<string, { rows: Set<string>; cols: Set<string> }>

/** The ops for the cells of `touched` that are in the lines of the document. */
function touchedOps(sync: Sync, lines: Lines, touched: Diff['touched']): SheetWireOp[] {
  const cells: SheetWireOp[] = []
  for (const [key, maps] of touched) {
    const ref = parseCellKey(key)
    const sheet = ref && lines.get(ref.sheet)
    if (!ref || !sheet?.rows.has(ref.row) || !sheet.cols.has(ref.col)) continue
    cells.push(...cellOps(sync, ref, maps))
  }
  return cells
}

/**
 * The ops that bring the document into the workbook: the sheets, the lines and the settings that
 * differ, and the cells of the keys in `changed`. The other cells are not compared, because
 * `Workbook.apply` changes them itself (a deleted row changes the formulas that refer to it).
 */
function remoteOps(
  handle: KindHandle,
  book: SheetBook,
  changed: Map<string, Set<CellMap>>,
): SheetWireOp[] {
  const doc = readSheet(handle)
  const diff: Diff = { adds: [], settings: [], deletes: [], touched: new Map(changed) }
  for (const sheet of doc.sheets) sheetOps(diff, book, sheet)
  const lines: Lines = new Map(
    doc.sheets.map(sheet => [sheet.id, { rows: new Set(sheet.rows), cols: new Set(sheet.cols) }]),
  )
  for (const model of book.sheets) {
    if (!lines.has(model.id)) diff.deletes.push({ type: 'removeSheet', id: model.id })
  }
  nameOps(diff.settings, book, doc)
  const cells = touchedOps({ handle, book }, lines, diff.touched)
  return [...diff.adds, ...cells, ...diff.settings, ...diff.deletes]
}

/** A cell position from JSON, or null. */
function readCellRef(value: JsonValue | undefined): CellRef | null {
  if (!isObject(value)) return null
  const { sheet, row, col } = value
  return typeof sheet === 'string' && typeof row === 'string' && typeof col === 'string'
    ? { sheet, row, col }
    : null
}

/** A corner of a range from JSON, or null. */
function readCorner(value: JsonValue | undefined): Area['start'] | null {
  if (!isObject(value)) return null
  const { row, col } = value
  return typeof row === 'string' && typeof col === 'string' ? { row, col } : null
}

/** A range from JSON, or null. */
function readRange(value: JsonValue | undefined): RangeRef | null {
  if (!isObject(value) || typeof value['sheet'] !== 'string') return null
  const start = readCorner(value['start'])
  const end = readCorner(value['end'])
  return start && end && { sheet: value['sheet'], start, end }
}

/** The cursor, the range and the edited cell of a person. */
type Presence = Pick<SheetPeer, 'cursor' | 'selection' | 'editing'>

/** The sheet presence of a peer, from the view that it writes. */
function readPresence(value: JsonValue): Presence | null {
  if (!isObject(value) || !isObject(value['sheet'])) return null
  const presence = value['sheet']
  return {
    cursor: readCellRef(presence['cursor']),
    selection: readRange(presence['selection']),
    editing: readCellRef(presence['editing']),
  }
}

/** Makes a function that runs each work after the work before it, also when that one fails. */
function serialQueue(): <T>(work: () => Promise<T>) => Promise<T> {
  let queue: Promise<unknown> = Promise.resolve()
  return work => {
    const next = queue.then(work)
    queue = next.catch(() => undefined)
    return next
  }
}

const cellJson = (ref: CellRef | null): JsonValue =>
  ref && { sheet: ref.sheet, row: ref.row, col: ref.col }
const rangeJson = (ref: RangeRef | null): JsonValue =>
  ref && { sheet: ref.sheet, start: { ...ref.start }, end: { ...ref.end } }

/** The two functions of a collab that write the presence of the user to the view. */
function presenceWriter(handle: SheetHandle): Pick<SheetCollab, 'setPresence' | 'setEditing'> {
  let me: Presence = { cursor: null, selection: null, editing: null }
  const write = () =>
    handle.awareness.setLocalStateField('view', {
      sheet: {
        cursor: cellJson(me.cursor),
        selection: rangeJson(me.selection),
        editing: cellJson(me.editing),
      },
    })
  return {
    setPresence(state) {
      me = { ...me, cursor: state.cursor, selection: state.selection }
      write()
    },
    setEditing(cell) {
      me = { ...me, editing: cell }
      write()
    },
  }
}

/**
 * A `SheetCollab` of `@ember-lattice/sheet` on the sheet document of `handle`. Give it the
 * workbook of the `LatticeSheet`, loaded from `readSheet(handle)`. A local op changes the
 * workbook and the document; a change of a peer comes to the workbook and to `onRemote`.
 * Presence is the view of the Inlay presence (`{ sheet: { cursor, selection, editing } }`).
 */
export function sheetCollab(
  handle: SheetHandle,
  book: SheetBook,
  options: { now?: () => number; onError?: (error: unknown) => void } = {},
): InlaySheetCollab {
  const now = options.now ?? Date.now
  const onError = options.onError ?? ((error: unknown) => console.error(error))
  const origin = Symbol('sheetCollab')
  const undoStack: SheetWireOp[][] = []
  const redoStack: SheetWireOp[][] = []
  let changed = new Map<string, Set<CellMap>>()
  let scheduled = false
  /** The group of the last apply: Lattice gives each op of one resize drag the same group. */
  let group: string | undefined
  // A diff never reads a workbook in an apply.
  const serial = serialQueue()

  const readPeers = (): SheetPeer[] =>
    views(handle.awareness).flatMap(peer => {
      const presence = readPresence(peer.value)
      if (!presence) return []
      return [
        {
          clientId: peer.clientId,
          name: peer.user.name,
          color: peer.user.color,
          ...presence,
          seen: now(),
        },
      ]
    })

  /** Applies `ops` one at a time, and pushes the ops that undo them, also when an op fails. */
  async function local(
    ops: readonly SheetWireOp[],
    history: SheetWireOp[][],
    applied: SheetWireOp[] = [],
  ): Promise<SheetWireOp[]> {
    const inverse: SheetWireOp[] = []
    try {
      for (const op of ops) {
        const fit = fits(book, op)
        if (!fit) continue
        const back = inverseOf(book, fit)
        await book.apply([fit])
        writeSheetOps(handle, [fit], origin)
        inverse.unshift(...back)
        applied.push(fit)
      }
    } finally {
      if (applied.length) history.push(inverse)
    }
    return applied
  }

  function step(from: SheetWireOp[][], to: SheetWireOp[][]): Promise<SheetWireOp[]> {
    return serial(async () => {
      group = undefined
      while (from.length) {
        const ops = from.pop()
        if (!ops?.length) continue
        return local(ops, to)
      }
      return []
    })
  }

  function schedule(): void {
    if (scheduled) return
    scheduled = true
    void serial(async () => {
      scheduled = false
      const keys = changed
      changed = new Map()
      try {
        keepOneSheet()
        const ops = remoteOps(handle, book, keys)
        if (!ops.length) return
        await book.apply(ops)
        collab.onRemote?.(ops)
      } catch (error) {
        onError(error)
      }
    })
  }

  /**
   * Two peers can each remove a different sheet, so the merged document has no sheet. Each peer
   * then writes the same new sheet, and the writes merge into one.
   */
  function keepOneSheet(): void {
    const records = new Records(handle.map(RECORDS))
    if (book.sheets.length === 0 || readAxes(records).sheets.length) return
    // The lines and the cells of a removed sheet stay in the document, so its id is not free.
    let id = 'sheet'
    for (let n = 2; records.get(axisId(id, 'rows')); n++) id = `sheet${n}`
    const ids = (prefix: string, count: number) =>
      Array.from({ length: count }, (_, index) => `${prefix}${index + 1}`)
    writeSheetOps(
      handle,
      [{ type: 'addSheet', id, name: 'Sheet1', rows: ids('r', 20), cols: ids('c', 8) }],
      origin,
    )
  }

  /** Each cell of the document, so the first diff finds the changes that came in the load. */
  function changeAll(): void {
    for (const name of CELL_MAPS) {
      for (const [key] of handle.map(name).entries()) changed.set(key, new Set(ALL_CELL_MAPS))
    }
    schedule()
  }

  /** Starts the listeners of the document and of the presence. Gives the functions that stop them. */
  function listen(): (() => void)[] {
    return [
      ...CELL_MAPS.map(name =>
        handle.map(name).onChange((keys, from) => {
          if (from === origin) return
          for (const key of keys) changed.set(key, new Set([...(changed.get(key) ?? []), name]))
          schedule()
        }),
      ),
      ...[RECORDS, SETTINGS].map(name =>
        handle.map(name).onChange((_keys, from) => {
          if (from !== origin) schedule()
        }),
      ),
      handle.awareness.onChange(() => {
        collab.peers = readPeers()
        collab.onPresence?.(collab.peers)
      }),
    ]
  }

  const stops = listen()

  const collab: InlaySheetCollab & { peers: SheetPeer[] } = {
    peers: readPeers(),
    onPresence: undefined,
    onRemote: undefined,
    apply: (ops, options = {}) =>
      serial(async () => {
        // A later apply of a group keeps the undo step of its first apply, with the old size.
        const same = options.group !== undefined && options.group === group
        const applied: SheetWireOp[] = []
        try {
          await local(ops, same ? [] : undoStack, applied)
        } finally {
          if (applied.length) {
            redoStack.length = 0
            group = options.group
          }
        }
      }),
    undo: () => step(undoStack, redoStack),
    redo: () => step(redoStack, undoStack),
    ...presenceWriter(handle),
    settled: () => serial(() => Promise.resolve()),
    destroy: () => stops.forEach(stop => stop()),
  }
  changeAll()
  return collab
}
