// @inlay-ts/spline: co-edited Spline whiteboards (FR-6). Each node and each edge is a record of
// `records:whiteboard`, so changes of two different elements merge. The binding types the
// Spline changes structurally, so it has no runtime dependency on Spline.
import { setSelection } from '@inlay-ts/core'
import type { DocRecord, JsonObject, JsonValue, PresenceAwareness, Records } from '@inlay-ts/core'

/** A Spline node: the `NodeBase` fields that the document keeps. */
export interface WhiteboardNode {
  id: string
  position: { x: number; y: number }
  data: JsonObject
  type?: string
  width?: number
  height?: number
}

/** A Spline edge: the `EdgeBase` fields that the document keeps. */
export interface WhiteboardEdge {
  id: string
  source: string
  target: string
  type?: string
  sourceHandle?: string | null
  targetHandle?: string | null
  label?: string
  data?: JsonObject
}

/** Spline state in an element. The document does not keep it. */
export interface SplineState {
  selected?: boolean
  dragging?: boolean
  measured?: { width?: number; height?: number }
}

/** The data of an element as Spline gives it. The binding writes it only when it is JSON. */
export type SplineData = Record<string, unknown>

/** A node as Spline gives it in a change. */
export type SplineNode = Omit<WhiteboardNode, 'data'> & { data: SplineData }

/** An edge as Spline gives it in a change. */
export type SplineEdge = Omit<WhiteboardEdge, 'data'> & { data?: SplineData }

/** The Spline `NodeChange` and `EdgeChange` that the binding reads. Spline may send more fields. */
export type NodeChange =
  | { type: 'add' | 'replace'; id: string; item: SplineNode & SplineState }
  | { type: 'update'; id: string; item: Partial<SplineNode> }
  | { type: 'remove'; id: string }
  | { type: 'select'; id: string; selected: boolean }
  | { type: 'position'; id: string; position?: { x: number; y: number }; dragging?: boolean }
  | {
      type: 'dimensions'
      id: string
      dimensions?: { width: number; height: number }
      resizing?: boolean
      setAttributes?: boolean | 'width' | 'height'
    }
  | { type: 'data'; id: string; data: SplineData; replace?: boolean }

export type EdgeChange =
  | { type: 'add' | 'replace'; id: string; item: SplineEdge & SplineState }
  | { type: 'update'; id: string; item: Partial<SplineEdge> }
  | { type: 'remove'; id: string }
  | { type: 'select'; id: string; selected: boolean }
  | { type: 'data'; id: string; data: SplineData; replace?: boolean }

function isPlainObject(value: unknown): value is object {
  // A symbol, a function and `undefined` have no fields of JSON. `null` is a leaf.
  return typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype
}

/** True for a value of JSON that has no other values in it. */
function isLeaf(value: unknown): boolean {
  if (typeof value === 'number') return Number.isFinite(value)
  return value === null || typeof value === 'string' || typeof value === 'boolean'
}

/** True when `value` is JSON: no function, no class instance, no `undefined` and no NaN. */
function isJson(value: unknown): value is JsonValue {
  if (isLeaf(value)) return true
  if (Array.isArray(value)) return value.every(isJson)
  return isPlainObject(value) && Object.values(value).every(isJson)
}

/** The Spline changes of one remote change of the document. */
export interface SplineChanges {
  nodes: Extract<NodeChange, { type: 'add' | 'replace' | 'remove' }>[]
  edges: Extract<EdgeChange, { type: 'add' | 'replace' | 'remove' }>[]
}

export interface SplineSyncOptions {
  /**
   * The origin of each local write, for example the undo scope of the person. The default is an
   * origin of this binding, so its own writes do not come back as remote changes.
   */
  origin?: unknown
  /** The node types of the app, more than the built-in types of Spline. */
  nodeTypes?: readonly string[]
  /** The edge types of the app, more than the built-in types of Spline. */
  edgeTypes?: readonly string[]
  /** The awareness of the document. Selections go here, never to the document. */
  awareness?: PresenceAwareness
}

export interface SplineSync {
  readonly board: Records
  /** The nodes, for `@nodes` of `<Flow>`. */
  nodes(): WhiteboardNode[]
  /** The edges, for `@edges` of `<Flow>`. */
  edges(): WhiteboardEdge[]
  /** Give to `@onNodesChange` of `<Flow>`. */
  onNodesChange(changes: NodeChange[]): void
  /** Give to `@onEdgesChange` of `<Flow>`. */
  onEdgesChange(changes: EdgeChange[]): void
  /** Calls `listener` with the Spline changes of each remote change. Returns a stop function. */
  subscribe(listener: (changes: SplineChanges) => void): () => void
  /** Stops all listeners of `subscribe`. */
  stop(): void
}

type Element = 'node' | 'edge'
const FIELDS: Record<Element, readonly string[]> = {
  node: ['type', 'position', 'width', 'height', 'data'],
  edge: ['type', 'source', 'target', 'sourceHandle', 'targetHandle', 'label', 'data'],
}

/**
 * The fields of `item` that the document keeps, or null when a field is not JSON. Spline state
 * (`selected`, `measured`) stays out.
 */
function pick(element: Element, item: object): JsonObject | null {
  const out: JsonObject = {}
  for (const field of FIELDS[element]) {
    const value = (item as Record<string, unknown>)[field]
    if (value === undefined) continue
    if (!isJson(value)) return null
    out[field] = value
  }
  return out
}

/** The built-in node and edge types of Spline (`BUILT_IN_NODES`, `BUILT_IN_EDGES`). */
const NODE_TYPES = ['default', 'input', 'output', 'group']
const EDGE_TYPES = ['default', 'straight', 'step', 'smoothstep']

const finite = (value: JsonValue | undefined): value is number =>
  typeof value === 'number' && Number.isFinite(value)
const plain = (value: JsonValue | undefined): value is JsonObject =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

/** The node change or edge change that has the type `T`. */
type Change<T extends string> = Extract<NodeChange | EdgeChange, { type: T }>

/** A valid element of a record, with its kind. */
type Read = { element: 'node'; item: WhiteboardNode } | { element: 'edge'; item: WhiteboardEdge }

/** The type of a record: absent, one of `types`, or false when it is not a known type. */
function readType(record: DocRecord, types: readonly string[]): string | undefined | false {
  const type = record['type']
  if (type === undefined) return undefined
  return typeof type === 'string' && types.includes(type) ? type : false
}

const size = (value: JsonValue | undefined) => value === undefined || (finite(value) && value >= 0)

const sizes = (width: JsonValue | undefined, height: JsonValue | undefined) =>
  size(width) && size(height)

/** Puts the width and the height that the record has into `node`. */
function setSize(node: WhiteboardNode, record: { width?: JsonValue; height?: JsonValue }): void {
  const { width, height } = record
  if (finite(width)) node.width = width
  if (finite(height)) node.height = height
}

/** The place of a node record, or null when it is not two finite numbers. */
function readPosition(value: JsonValue | undefined): WhiteboardNode['position'] | null {
  if (!plain(value)) return null
  const { x, y } = value
  return finite(x) && finite(y) ? { x, y } : null
}

function readNode(record: DocRecord, types: readonly string[]): WhiteboardNode | null {
  const { position: place, data, width, height } = record
  const position = readPosition(place)
  const type = readType(record, types)
  if (type === false || !position || !plain(data) || !sizes(width, height)) return null
  const node: WhiteboardNode = { id: record.id, position, data }
  if (type !== undefined) node.type = type
  setSize(node, { width, height })
  return node
}

const handle = (value: JsonValue | undefined) =>
  value === undefined || value === null || typeof value === 'string'

/** The fields of an edge record that an edge can have, but does not need. */
type EdgeOptions = {
  [K in 'sourceHandle' | 'targetHandle' | 'label' | 'data']: JsonValue | undefined
}

/** True when each of the optional fields of an edge record is absent or has a valid type. */
function validOptions({ sourceHandle, targetHandle, label, data }: EdgeOptions): boolean {
  if (!handle(sourceHandle) || !handle(targetHandle)) return false
  if (label !== undefined && typeof label !== 'string') return false
  return data === undefined || plain(data)
}

/** Puts the optional fields that the record has into `edge`. */
function setOptions(edge: WhiteboardEdge, options: EdgeOptions): void {
  const { sourceHandle, targetHandle, label, data } = options
  if (sourceHandle === null || typeof sourceHandle === 'string') edge.sourceHandle = sourceHandle
  if (targetHandle === null || typeof targetHandle === 'string') edge.targetHandle = targetHandle
  if (typeof label === 'string') edge.label = label
  if (plain(data)) edge.data = data
}

function readEdge(record: DocRecord, types: readonly string[]): WhiteboardEdge | null {
  const { source, target, sourceHandle, targetHandle, label, data } = record
  const type = readType(record, types)
  const options = { sourceHandle, targetHandle, label, data }
  if (type === false || typeof source !== 'string' || typeof target !== 'string') return null
  if (!validOptions(options)) return null
  const edge: WhiteboardEdge = { id: record.id, source, target }
  if (type !== undefined) edge.type = type
  setOptions(edge, options)
  return edge
}

/**
 * The Spline element of a record, or null when the record is not a valid element. A record from
 * a peer is not trusted: Spline puts sizes into a style and looks up the type as a component, so
 * the element gets only the known fields, each with a type check. Other fields stay out.
 */
function readElement(record: DocRecord, types: Record<Element, readonly string[]>): Read | null {
  if (record['element'] === 'node') {
    const item = readNode(record, types.node)
    return item && { element: 'node', item }
  }
  if (record['element'] === 'edge') {
    const item = readEdge(record, types.edge)
    return item && { element: 'edge', item }
  }
  return null
}

/** The selected elements of the person. Each change goes to the awareness. */
function selection(awareness: PresenceAwareness | undefined) {
  const selected = new Set<string>()
  const show = () => {
    if (!awareness) return
    setSelection(awareness, selected.size ? { kind: 'whiteboard', ids: [...selected] } : null)
  }
  return {
    select(id: string, on: boolean) {
      if (on) selected.add(id)
      else selected.delete(id)
      show()
    },
    /** Takes an element that went away out of the selection. */
    deselect(id: string) {
      if (selected.delete(id)) show()
    },
  }
}

/** The types that an element can have: the types of Spline and those of the app. */
const knownTypes = (options: SplineSyncOptions): Record<Element, readonly string[]> => ({
  node: [...NODE_TYPES, ...(options.nodeTypes ?? [])],
  edge: [...EDGE_TYPES, ...(options.edgeTypes ?? [])],
})

/** The size that a change gives to a node: only a size that the user or the app set. */
function newSize(change: Extract<NodeChange, { type: 'dimensions' }>) {
  return change.dimensions && (change.resizing || change.setAttributes)
    ? change.dimensions
    : undefined
}

/**
 * Binds the whiteboard records `board` (`openDoc(handle, 'whiteboard')`) to a Spline `<Flow>`.
 * Local changes write records, and a selection goes to presence only. A size change goes to the
 * document only when the user resizes the node; Spline measures each node at each render.
 */
export function splineSync(board: Records, options: SplineSyncOptions = {}): SplineSync {
  const { select, deselect } = selection(options.awareness)
  const origin = options.origin ?? Symbol('splineSync')
  const types = knownTypes(options)
  const read = (record: DocRecord) => readElement(record, types)
  const reads = () => board.children(null).flatMap(record => read(record) ?? [])
  const listeners = new Set<(changes: SplineChanges) => void>()
  /** The kind of each valid element that Spline has. */
  const known = new Map<string, Element>()
  for (const record of board.all()) {
    const found = read(record)
    if (found) known.set(record.id, found.element)
  }

  const patch = (id: string, fields: JsonObject) => {
    if (board.get(id)) board.patch(id, fields, origin)
  }

  /** Writes the item of an add or of a replace: a new record, or the fields of a record. */
  const write = (element: Element, change: Change<'add' | 'replace'>) => {
    const fields = pick(element, change.item)
    if (!fields) return
    if (board.get(change.id)) board.patch(change.id, fields, origin)
    else board.put({ id: change.id, element, ...fields }, {}, origin)
  }

  const update = (element: Element, change: Change<'update'>) => {
    const fields = pick(element, change.item)
    if (fields) patch(change.id, fields)
  }

  const remove = (change: Change<'remove'>) => {
    deselect(change.id)
    if (board.get(change.id)) board.remove(change.id, origin)
  }

  const setData = (change: Change<'data'>) => {
    if (!isJson(change.data)) return
    const current = board.get(change.id)?.['data']
    const base = !change.replace && current && typeof current === 'object' ? current : {}
    patch(change.id, { data: { ...(base as JsonObject), ...change.data } })
  }

  const common = (element: Element, change: NodeChange | EdgeChange): boolean => {
    switch (change.type) {
      case 'add':
      case 'replace':
        write(element, change)
        return true
      case 'update':
        update(element, change)
        return true
      case 'remove':
        remove(change)
        return true
      case 'select':
        select(change.id, change.selected)
        return true
      case 'data':
        setData(change)
        return true
      default:
        return false
    }
  }

  /** Writes a move of a node, or a size that the user or the app set. */
  const place = (change: NodeChange) => {
    if (change.type === 'position' && change.position) {
      patch(change.id, { position: change.position })
    } else if (change.type === 'dimensions') {
      const size = newSize(change)
      if (size) patch(change.id, { width: size.width, height: size.height })
    }
  }

  /** Reads the record `id` again. Gives the element now, and the kind that Spline had before. */
  const refresh = (id: string) => {
    const record = board.get(id)
    const found = record ? read(record) : null
    const before = known.get(id)
    if (found) known.set(id, found.element)
    else {
      known.delete(id)
      deselect(id)
    }
    return { id, found, before }
  }

  /** Adds the Spline change of one refreshed record to `nodes` or to `edges`. */
  const push = ({ nodes, edges }: SplineChanges, state: ReturnType<typeof refresh>) => {
    const { id, found, before } = state
    const type = before ? 'replace' : 'add'
    if (found?.element === 'node') nodes.push({ type, id, item: found.item })
    else if (found?.element === 'edge') edges.push({ type, id, item: found.item })
    else if (before === 'node') nodes.push({ type: 'remove', id })
    else if (before === 'edge') edges.push({ type: 'remove', id })
  }

  const stopBoard = board.onChange((ids, from) => {
    const nodes: SplineChanges['nodes'] = []
    const edges: SplineChanges['edges'] = []
    for (const id of ids) {
      const state = refresh(id)
      if (from === origin) continue
      push({ nodes, edges }, state)
    }
    if (nodes.length || edges.length) for (const listener of listeners) listener({ nodes, edges })
  })

  return {
    board,
    nodes: () => reads().flatMap(found => (found.element === 'node' ? [found.item] : [])),
    edges: () => reads().flatMap(found => (found.element === 'edge' ? [found.item] : [])),
    onNodesChange(changes) {
      for (const change of changes) {
        if (common('node', change)) continue
        place(change)
      }
    },
    onEdgesChange(changes) {
      for (const change of changes) common('edge', change)
    },
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    stop() {
      listeners.clear()
      stopBoard()
    },
  }
}

// JSON Canvas 1.0 (https://jsoncanvas.org/spec/1.0/).

export type CanvasSide = 'top' | 'right' | 'bottom' | 'left'

/** A text node of JSON Canvas. Its text is the `label` of the data of the Spline node. */
export interface CanvasNode {
  id: string
  type: 'text'
  text: string
  x: number
  y: number
  width: number
  height: number
}

export interface CanvasEdge {
  id: string
  fromNode: string
  toNode: string
  fromSide?: CanvasSide
  toSide?: CanvasSide
  label?: string
}

export interface JsonCanvas {
  nodes: CanvasNode[]
  edges: CanvasEdge[]
}

/** The size of a node with no size of its own. JSON Canvas needs a size. */
const DEFAULT_SIZE = { width: 200, height: 60 }
const SIDES: readonly string[] = ['top', 'right', 'bottom', 'left']
const side = (handle: unknown) =>
  typeof handle === 'string' && SIDES.includes(handle) ? (handle as CanvasSide) : undefined

/**
 * The whiteboard as JSON Canvas. Each node is a text node, with the `label` of its data as the
 * text. A handle id that is a side (`top`, `right`, `bottom`, `left`) becomes the side of the edge.
 */
export function toJsonCanvas(board: Records): JsonCanvas {
  // JSON Canvas has no types of the app, so an element of each type is in the file.
  const types = board.all().flatMap(({ type }) => (typeof type === 'string' ? [type] : []))
  const sync = splineSync(board, { nodeTypes: types, edgeTypes: types })
  const nodes = sync.nodes()
  const ids = new Set(nodes.map(({ id }) => id))
  // A peer can remove a node and leave its edges: `fromJsonCanvas` refuses such an edge.
  const joined = ({ source, target }: WhiteboardEdge) => ids.has(source) && ids.has(target)
  const canvas: JsonCanvas = {
    nodes: nodes.map(node => ({
      id: node.id,
      type: 'text',
      text: typeof node.data['label'] === 'string' ? node.data['label'] : '',
      x: node.position.x,
      y: node.position.y,
      width: node.width ?? DEFAULT_SIZE.width,
      height: node.height ?? DEFAULT_SIZE.height,
    })),
    edges: sync
      .edges()
      .filter(joined)
      .map(edge => {
        const out: CanvasEdge = { id: edge.id, fromNode: edge.source, toNode: edge.target }
        const from = side(edge.sourceHandle)
        const to = side(edge.targetHandle)
        if (from) out.fromSide = from
        if (to) out.toSide = to
        if (edge.label !== undefined) out.label = edge.label
        return out
      }),
  }
  sync.stop()
  return canvas
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
const isNumber = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value)
const isString = (value: unknown): value is string => typeof value === 'string'

function fail(what: string): never {
  throw new TypeError(`The file is not JSON Canvas: ${what}.`)
}

/** The place and the size of a node of the file. The whiteboard shows no size below 0. */
function canvasBox(node: Record<string, unknown>, what: string) {
  const { x, y, width, height } = node
  if (!isNumber(x) || !isNumber(y)) fail(`${what} size`)
  if (!isNumber(width) || !isNumber(height) || width < 0 || height < 0) fail(`${what} size`)
  return { position: { x, y }, width, height }
}

/** The record of a node of the file. */
function canvasNode(node: unknown, what: string) {
  if (!isObject(node) || !isString(node['id']) || !isString(node['type'])) fail(what)
  const box = canvasBox(node, what)
  const label = [node['text'], node['label'], node['file'], node['url']].find(isString) ?? ''
  return { id: node['id'], element: 'node', ...box, data: { label } }
}

/** An edge of the file with its id. */
function canvasEdge(edge: unknown, what: string): Record<string, unknown> & { id: string } {
  if (!isObject(edge) || !isString(edge['id'])) fail(what)
  return edge as Record<string, unknown> & { id: string }
}

/** The record of an edge of the file that joins the nodes `source` and `target`. */
function edgeRecord(edge: { [key: string]: unknown; id: string }, ends: JsonObject) {
  const { fromSide, toSide, label } = edge
  const record: { id: string } & JsonObject = { id: edge.id, element: 'edge', ...ends }
  const from = side(fromSide)
  const to = side(toSide)
  if (from) record['sourceHandle'] = from
  if (to) record['targetHandle'] = to
  if (isString(label)) record['label'] = label
  return record
}

/** The records of the nodes and edges of a JSON Canvas file. Throws when the file is not one. */
function canvasRecords(file: unknown): ({ id: string } & JsonObject)[] {
  if (!isObject(file)) fail('it is not an object')
  const { nodes = [], edges = [] } = file
  if (!Array.isArray(nodes) || !Array.isArray(edges)) fail('nodes and edges must be arrays')
  const ids = new Set<string>()
  const add = (id: string, what: string) => {
    if (ids.has(id)) fail(`the id "${id}" of ${what} is in the file two times`)
    ids.add(id)
  }
  const nodeIds = new Set<unknown>()
  const newNodes = nodes.map((value: unknown, i) => {
    const node = canvasNode(value, `node ${i}`)
    add(node.id, `node ${i}`)
    nodeIds.add(node.id)
    return node
  })
  const newEdges = edges.map((value: unknown, i) => {
    const edge = canvasEdge(value, `edge ${i}`)
    add(edge.id, `edge ${i}`)
    const { fromNode: source, toNode: target } = edge
    if (!nodeIds.has(source) || !nodeIds.has(target)) {
      fail(`edge ${i} joins a node that is not in the file`)
    }
    return edgeRecord(edge, { source: source as string, target: target as string })
  })
  return [...newNodes, ...newEdges]
}

/**
 * Adds the nodes and edges of a JSON Canvas file to the whiteboard. The file is not trusted: a
 * file that is not JSON Canvas throws a `TypeError`, and nothing is written. A node of a type
 * other than `text` keeps its place and size, with its `label` or `file` or `url` as its text.
 */
export function fromJsonCanvas(board: Records, file: unknown, origin?: unknown): void {
  const added = canvasRecords(file)
  for (const { id } of added) {
    if (board.get(id)) fail(`the whiteboard already has the id "${id}"`)
  }
  for (const record of added) board.put(record, {}, origin)
}

/** A node with its Spline state, as `@nodes` of `<Flow>` gets it. */
export type FlowNode = SplineNode & SplineState
/** An edge with its Spline state, as `@edges` of `<Flow>` gets it. */
export type FlowEdge = SplineEdge & SplineState

/** A copy of `item` with the change `change`, or null to remove it. */
function changed<T extends FlowNode | FlowEdge>(
  item: T,
  change: NodeChange | EdgeChange,
): T | null {
  switch (change.type) {
    case 'remove':
      return null
    case 'select':
      return { ...item, selected: change.selected }
    case 'data':
      return { ...item, data: change.replace ? change.data : { ...item.data, ...change.data } }
    case 'position':
      return {
        ...item,
        ...(change.position ? { position: change.position } : {}),
        ...(change.dragging === undefined ? {} : { dragging: change.dragging }),
      }
    case 'dimensions': {
      if (!change.dimensions) return item
      const { width, height } = change.dimensions
      const attributes = change.setAttributes
      return {
        ...item,
        measured: { width, height },
        ...(attributes === true || attributes === 'width' ? { width } : {}),
        ...(attributes === true || attributes === 'height' ? { height } : {}),
      }
    }
    case 'update':
      return { ...item, ...change.item }
    default:
      return item
  }
}

/** The elements after `changes`. An element with no change keeps its object. */
function apply<T extends FlowNode | FlowEdge, C extends NodeChange | EdgeChange>(
  items: T[],
  changes: readonly C[],
  added: (change: C) => T | undefined,
): T[] {
  if (changes.length === 0) return items
  const byId = new Map(items.map(item => [item.id, item] as const))
  for (const change of changes) {
    const item = added(change) ?? byId.get(change.id)
    if (!item) continue
    const next = changed(item, change)
    if (next) byId.set(change.id, next)
    else byId.delete(change.id)
  }
  return [...byId.values()]
}

/**
 * Applies Spline node changes to `nodes`: the local changes of `@onNodesChange`, and the remote
 * changes of `subscribe`. `<Flow>` is controlled, so the app keeps the nodes and applies each
 * change. A node with no change keeps its object, and Spline renders only the changed nodes.
 */
export function applyNodeChanges(nodes: FlowNode[], changes: readonly NodeChange[]): FlowNode[] {
  return apply(nodes, changes, change =>
    change.type === 'add' || change.type === 'replace' ? change.item : undefined,
  )
}

/** Applies Spline edge changes to `edges`, as `applyNodeChanges` does for the nodes. */
export function applyEdgeChanges(edges: FlowEdge[], changes: readonly EdgeChange[]): FlowEdge[] {
  return apply(edges, changes, change =>
    change.type === 'add' || change.type === 'replace' ? change.item : undefined,
  )
}
