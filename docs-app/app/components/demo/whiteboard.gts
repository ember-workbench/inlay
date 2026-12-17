// The whiteboard of the demos and of the meet page: a Spline flow on the `whiteboard` records,
// with the tools of a team whiteboard (sticky notes, shapes, text, connectors, sections, a pen),
// the cursor of each other person, and the moves of a drag before the drop. The artboard is "WB"
// of the Inlay Meet designs.
import Component from '@glimmer/component'
import { tracked } from '@glimmer/tracking'
import type { TOC } from '@ember/component/template-only'
import { registerDestructor } from '@ember/destroyable'
import { fn } from '@ember/helper'
import { on } from '@ember/modifier'
import { guidFor } from '@ember/object/internals'
import type Owner from '@ember/owner'
import { htmlSafe } from '@ember/template'
import { modifier } from 'ember-modifier'
import { Flow, Handle, NodeResizer, NodeToolbar } from '@spline-ts/ember'
import type { FlowApi, NodeProps } from '@spline-ts/ember'
import type { DocHandle } from '@dovetail-ts/crdt'
import { createDoc, cursors, openDoc, setCursor } from '@inlay-ts/core'
import type { Cursor, CursorPoint, Peer } from '@inlay-ts/core'
import { applyEdgeChanges, applyNodeChanges, splineSync } from '@inlay-ts/spline'
import type { EdgeChange, FlowEdge, FlowNode, NodeChange, SplineSync } from '@inlay-ts/spline'
import { localUser } from './people.ts'
import DemoRoom from './room.gts'
import './whiteboard.css'

/** A node of the pane. `editing` is local: the document does not keep it. */
type WbNode = FlowNode & { editing?: boolean }
type Props = { Args: NodeProps<WbNode> }

type Tool = 'select' | 'hand' | 'sticky' | 'shape' | 'text' | 'connector' | 'section' | 'pen'

/** The tools, in the order of the artboard. Each icon is one path in a 24 px box. */
const TOOLS: readonly { id: Tool; label: string; icon: string }[] = [
  { id: 'select', label: 'Select', icon: 'M5 3l6 16 2.5-6.5L20 10z' },
  {
    id: 'hand',
    label: 'Move the view',
    icon: 'M8 13V5M12 12V3M16 13V5M8 13l-3-2v4a7 7 0 0 0 14 0V8',
  },
  { id: 'sticky', label: 'Sticky note', icon: 'M4 4h16v10l-6 6H4zM14 20v-6h6' },
  {
    id: 'shape',
    label: 'Shape',
    icon: 'M3 3h11v11H3zM21 15.5a5.5 5.5 0 1 1-11 0 5.5 5.5 0 0 1 11 0z',
  },
  { id: 'text', label: 'Text', icon: 'M5 7V4h14v3M12 4v16M9 20h6' },
  { id: 'connector', label: 'Connector', icon: 'M5 19L19 5M11 5h8v8' },
  {
    id: 'section',
    label: 'Section',
    icon: 'M3 5h4M10 5h4M17 5h4v3M21 11v3M21 17v2h-3M15 19h-4M8 19H3v-2M3 14v-3M3 8V5',
  },
  { id: 'pen', label: 'Pen', icon: 'M4 20l4-1L20 7l-3-3L5 16z' },
]

/** The colors of a note or a shape. A color of the document that is not here shows as the first. */
const COLORS = [
  { name: 'Yellow', value: '#fde68a' },
  { name: 'Green', value: '#a7f3d0' },
  { name: 'Pink', value: '#fecdd3' },
  { name: 'Blue', value: '#bae6fd' },
  { name: 'White', value: '#ffffff' },
].map(color => ({ ...color, style: htmlSafe(`background: ${color.value}`) }))
const SHAPES = ['rect', 'ellipse', 'diamond']
const SHAPE_NAMES: Record<string, string> = {
  rect: 'Rectangle',
  ellipse: 'Ellipse',
  diamond: 'Diamond',
}
/** The first view shows each node, and is not larger than 100%. */
const FIT = { maxZoom: 1 }
/** The node types that have a text to edit. */
const WITH_TEXT = ['sticky', 'shape', 'text']

const is = (a: unknown, b: unknown) => a === b
const textOf = (node: WbNode) => String(node.data['text'] ?? '')
const authorOf = (node: WbNode) => String(node.data['author'] ?? '')
const colorOf = (node: WbNode) =>
  COLORS.find(color => color.value === node.data['color'])?.value ?? COLORS[0]?.value
const fillOf = (node: WbNode) => htmlSafe(`--wbd-fill: ${colorOf(node)}`)
const shapeOf = (node: WbNode) => {
  const shape = node.data['shape']
  return typeof shape === 'string' && SHAPES.includes(shape) ? shape : 'rect'
}
const shapeName = (shape: string) => SHAPE_NAMES[shape]

/** The numbers of a stroke: x and y of each point, from the corner of its node. */
function pointsOf(node: WbNode): number[] {
  const points = node.data['points']
  return Array.isArray(points) && points.every(n => typeof n === 'number' && Number.isFinite(n))
    ? (points as number[])
    : []
}

/** The SVG path of the points `x0, y0, x1, y1, …`. */
function pathOf(points: readonly number[]): string {
  let d = ''
  for (let i = 0; i + 1 < points.length; i += 2)
    d += `${i ? 'L' : 'M'}${points[i]} ${points[i + 1]}`
  return d
}
const strokePath = (node: WbNode) => pathOf(pointsOf(node))
const strokeBox = (node: WbNode) => `0 0 ${node.width ?? 1} ${node.height ?? 1}`

/** Dark or white text, the one that a person can read on `color` (a hex color). */
function inkOn(color: string): string {
  const hex = color.length < 7 ? color.replace(/[0-9a-f]/gi, '$&$&') : color
  const [r, g, b] = [1, 3, 5].map(at => parseInt(hex.slice(at, at + 2), 16))
  return 0.299 * (r ?? 0) + 0.587 * (g ?? 0) + 0.114 * (b ?? 0) > 150 ? '#0b1215' : '#ffffff'
}

const focus = modifier((element: HTMLElement) => element.focus())

/** The points where a connector starts (the right, the end) or stops (the start, the left). */
const Handles = <template>
  <Handle @type='target' @position='top' @id='t' />
  <Handle @type='target' @position='left' @id='l' />
  <Handle @type='source' @position='right' @id='r' />
  <Handle @type='source' @position='bottom' @id='b' />
</template>

/** The text of a node. A double-click makes it a field. */
const Text: TOC<{ Args: { node: WbNode; label: string } }> = <template>
  {{#if @node.editing}}
    <textarea class='wbd-text' aria-label={{@label}} value={{textOf @node}} {{focus}}></textarea>
  {{else}}
    <p class='wbd-text'>{{textOf @node}}</p>
  {{/if}}
</template>

/**
 * The row of a selected node. A button has no listener: the flow runs its `data-spline-action`
 * (`@onAction` of the pane).
 */
const Row: TOC<{ Args: { node: WbNode; colors?: boolean; shapes?: boolean } }> = <template>
  <NodeToolbar @position='bottom'>
    <div class='wbd-row' role='toolbar' aria-label='Selected item'>
      {{#if @colors}}
        {{#each COLORS as |color|}}
          <button
            type='button'
            class='wbd-swatch'
            aria-label={{color.name}}
            aria-pressed={{if (is color.value (colorOf @node)) 'true' 'false'}}
            data-spline-action='color:{{color.value}}'
          ><span style={{color.style}}></span></button>
        {{/each}}
      {{/if}}
      {{#if @shapes}}
        {{#each SHAPES as |shape|}}
          <button
            type='button'
            class='wbd-row-text'
            aria-pressed={{if (is shape (shapeOf @node)) 'true' 'false'}}
            data-spline-action='shape:{{shape}}'
          >{{shapeName shape}}</button>
        {{/each}}
      {{/if}}
      <button type='button' class='wbd-row-text' data-spline-action='delete'>Delete</button>
    </div>
  </NodeToolbar>
</template>

const StickyNode: TOC<Props> = <template>
  <div
    class='wbd-sticky'
    style={{fillOf @node}}
    data-test-wbd='sticky'
    data-color={{colorOf @node}}
  >
    {{#if @selected}}
      <NodeResizer @minWidth={{100}} @minHeight={{100}} />
      <Row @node={{@node}} @colors={{true}} />
    {{/if}}
    <Text @node={{@node}} @label='Text of the note' />
    <span class='wbd-author'>{{authorOf @node}}</span>
    <Handles />
  </div>
</template>

const ShapeNode: TOC<Props> = <template>
  <div class='wbd-shape' style={{fillOf @node}} data-test-wbd='shape' data-shape={{shapeOf @node}}>
    <svg viewBox='0 0 100 100' preserveAspectRatio='none' aria-hidden='true'>
      {{#if (is (shapeOf @node) 'ellipse')}}
        <ellipse cx='50' cy='50' rx='49' ry='49' />
      {{else if (is (shapeOf @node) 'diamond')}}
        <polygon points='50,1 99,50 50,99 1,50' />
      {{else}}
        <rect x='1' y='1' width='98' height='98' rx='5' />
      {{/if}}
    </svg>
    {{#if @selected}}
      <NodeResizer @minWidth={{80}} @minHeight={{48}} />
      <Row @node={{@node}} @colors={{true}} @shapes={{true}} />
    {{/if}}
    <Text @node={{@node}} @label='Text of the shape' />
    <Handles />
  </div>
</template>

const TextNode: TOC<Props> = <template>
  <div class='wbd-label' data-test-wbd='text'>
    {{#if @selected}}<Row @node={{@node}} />{{/if}}
    <Text @node={{@node}} @label='Text' />
  </div>
</template>

const StrokeNode: TOC<Props> = <template>
  <svg
    class='wbd-stroke'
    viewBox={{strokeBox @node}}
    role='img'
    aria-label='Drawing'
    data-test-wbd='stroke'
  ><path d={{strokePath @node}} /></svg>
  {{#if @selected}}<Row @node={{@node}} />{{/if}}
</template>

const NODE_TYPES = { sticky: StickyNode, shape: ShapeNode, text: TextNode, stroke: StrokeNode }

/** A new node of a tool, with no id and no position. */
function blank(tool: Tool, author: string): Omit<WbNode, 'id' | 'position'> | null {
  switch (tool) {
    case 'sticky':
      return {
        type: 'sticky',
        width: 150,
        height: 150,
        data: { text: '', color: '#fde68a', author },
      }
    case 'shape':
      return {
        type: 'shape',
        width: 160,
        height: 72,
        data: { text: '', shape: 'rect', color: '#ffffff' },
      }
    case 'text':
      return { type: 'text', width: 220, height: 40, data: { text: '' } }
    case 'section':
      return { type: 'group', width: 320, height: 220, data: { label: 'Section' } }
    default:
      return null
  }
}

/** The sample of the artboard: a section of notes, a flow of three shapes, a text and a ring. */
export function seedWhiteboard(handle: DocHandle): void {
  createDoc(handle, 'whiteboard')
  const records = openDoc(handle, 'whiteboard')
  const node = (
    id: string,
    type: string,
    x: number,
    y: number,
    w: number,
    h: number,
    data: object,
  ) =>
    records.put({
      id,
      element: 'node',
      type,
      position: { x, y },
      width: w,
      height: h,
      data: { ...data },
    })
  const note = (id: string, x: number, y: number, color: string, author: string, text: string) =>
    node(id, 'sticky', x, y, 150, 150, { text, color, author })
  node('g1', 'group', 24, 40, 540, 270, { label: 'January' })
  note('s1', 48, 64, '#fde68a', 'Ana', 'Read the bank feed each morning')
  note('s2', 220, 64, '#a7f3d0', 'Ben', 'Route the invoices to the agent')
  note('s3', 392, 64, '#fecdd3', 'Ana', 'List the owners of each step')
  note('s4', 400, 372, '#bae6fd', 'Ben', 'Check prices with the account manager')
  node('p1', 'shape', 620, 60, 160, 64, { text: 'Plan', shape: 'rect', color: '#ffffff' })
  node('p2', 'shape', 620, 168, 160, 104, { text: 'Approve?', shape: 'diamond', color: '#bae6fd' })
  node('p3', 'shape', 620, 328, 160, 76, { text: 'Build', shape: 'ellipse', color: '#a7f3d0' })
  node('t1', 'text', 64, 440, 240, 40, { text: 'Who owns each step?' })
  node('k1', 'stroke', 36, 402, 270, 106, {
    points: [
      8, 66, 2, 30, 60, 6, 130, 2, 200, 4, 262, 26, 264, 60, 240, 90, 150, 102, 50, 98, 14, 76, 10,
      52, 26, 42,
    ],
  })
  const edge = (id: string, source: string, sourceHandle: string, target: string, to: string) =>
    records.put({ id, element: 'edge', source, sourceHandle, target, targetHandle: to })
  edge('e1', 's3', 'r', 'p1', 'l')
  edge('e2', 'p1', 'b', 'p2', 't')
  edge('e3', 'p2', 'b', 'p3', 't')
}

interface PaneSignature {
  Args: { handle: DocHandle; label: string }
}

export class WhiteboardPane extends Component<PaneSignature> {
  readonly sync: SplineSync
  readonly marker = `wbd-arrow-${guidFor(this)}`
  readonly markerStyle = htmlSafe(`--wbd-marker: url(#${this.marker})`)
  @tracked nodes: WbNode[]
  @tracked edges: FlowEdge[]
  @tracked tool: Tool = 'select'
  @tracked peers: Peer<Cursor>[] = []
  /** The zoom of the view. A pan or a zoom also sets it, so the cursors move with the view. */
  @tracked view = { x: 0, y: 0, zoom: 1 }
  /** The pen stroke in progress: its path in pane pixels. */
  @tracked draft = ''
  flow?: FlowApi<WbNode, FlowEdge>
  #pane?: HTMLElement
  #stroke: number[] = []
  #pointer?: PointerEvent
  #frame = 0

  constructor(owner: Owner, args: PaneSignature['Args']) {
    super(owner, args)
    this.sync = splineSync(openDoc(args.handle, 'whiteboard'), {
      nodeTypes: Object.keys(NODE_TYPES),
    })
    this.nodes = this.sync.nodes()
    this.edges = this.sync.edges()
    const { awareness } = args.handle
    registerDestructor(
      this,
      this.sync.subscribe(changes => {
        this.nodes = applyNodeChanges(this.nodes, changes.nodes)
        this.edges = applyEdgeChanges(this.edges, changes.edges)
      }),
    )
    registerDestructor(
      this,
      awareness.onChange(() => (this.peers = cursors(awareness))),
    )
    registerDestructor(this, () => {
      cancelAnimationFrame(this.#frame)
      setCursor(awareness, null)
    })
  }

  /** The nodes, with each node that another person drags at the place of that drag. */
  get shown(): WbNode[] {
    const moved = new Map<string, CursorPoint>()
    for (const peer of this.peers) {
      for (const [id, at] of Object.entries(peer.value.drag ?? {})) moved.set(id, at)
    }
    if (!moved.size) return this.nodes
    return this.nodes.map(node => {
      const position = moved.get(node.id)
      return position ? { ...node, position } : node
    })
  }

  /** The cursor of each other person, in pane pixels. */
  get pointers(): { id: string; label: string; style: ReturnType<typeof htmlSafe> }[] {
    const { flow, view } = this
    const pane = this.#pane
    if (!flow || !pane || !view) return []
    const box = pane.getBoundingClientRect()
    return this.peers.map(({ clientId, user, value }) => {
      const at = flow.flowToScreenPosition(value)
      const moves = Object.keys(value.drag ?? {}).length > 0
      return {
        id: clientId,
        label: moves ? `${user.name} moves a note` : user.name,
        style: htmlSafe(
          `left: ${at.x - box.left}px; top: ${at.y - box.top}px; --wbd-peer: ${user.color}; --wbd-peer-ink: ${inkOn(user.color)}`,
        ),
      }
    })
  }

  get percent(): number {
    return Math.round(this.view.zoom * 100)
  }

  /** True for a tool that takes the pointer from the flow: a click adds, a drag draws or pans. */
  get covers(): boolean {
    return !['select', 'connector'].includes(this.tool)
  }

  pane = modifier((element: HTMLElement) => {
    this.#pane = element
  })

  /** Keeps the API that the flow yields. It renders nothing. */
  keep = (flow: FlowApi<WbNode, FlowEdge>) => {
    this.flow = flow
  }

  onNodesChange = (changes: NodeChange[]) => {
    this.nodes = applyNodeChanges(this.nodes, changes)
    this.sync.onNodesChange(changes)
  }

  onEdgesChange = (changes: EdgeChange[]) => {
    this.edges = applyEdgeChanges(this.edges, changes)
    this.sync.onEdgesChange(changes)
  }

  onConnect = (connection: {
    source: string
    target: string
    sourceHandle?: string | null
    targetHandle?: string | null
  }) => {
    const id = crypto.randomUUID()
    const { source, target, sourceHandle = null, targetHandle = null } = connection
    this.onEdgesChange([
      { type: 'add', id, item: { id, source, target, sourceHandle, targetHandle } },
    ])
  }

  onViewportChange = (view: { x: number; y: number; zoom: number }) => {
    this.view = view
  }

  /** A button of the row of a node: `color:<hex>`, `shape:<name>` or `delete`. */
  onAction = (action: string, id: string | null) => {
    const [name, value] = action.split(':')
    if (name === 'delete') this.flow?.deleteSelection()
    else if (id && value && (name === 'color' || name === 'shape'))
      this.#write(id, { [name]: value })
  }

  /** Writes fields of the data of a node, here and in the document. */
  #write(id: string, data: Record<string, unknown>): void {
    const node = this.nodes.find(found => found.id === id)
    if (!node) return
    this.onNodesChange([
      { type: 'replace', id, item: { ...node, data: { ...node.data, ...data } } },
    ])
  }

  #edit(id: string | undefined, editing: boolean): void {
    this.nodes = this.nodes.map(node =>
      node.id === id && WITH_TEXT.includes(node.type ?? '') ? { ...node, editing } : node,
    )
  }

  /** Adds the node of `tool` with its middle at `at` (flow units), and goes back to Select. */
  #add(tool: Tool, at: CursorPoint): void {
    const node = blank(tool, localUser(this.args.handle.awareness)?.name ?? '')
    if (!node || !this.flow) return
    const id = crypto.randomUUID()
    const position = { x: at.x - (node.width ?? 0) / 2, y: at.y - (node.height ?? 0) / 2 }
    this.flow.addNodes([{ ...node, id, position }])
    this.tool = 'select'
    this.#edit(id, true)
  }

  pick = (tool: Tool, event: MouseEvent) => {
    this.tool = tool
    // A key press on the button has no place to click: the node goes in the middle of the view.
    if (event.detail === 0 && this.flow) this.#add(tool, this.flow.viewCenter())
  }

  zoomIn = () => void this.flow?.zoomIn()
  zoomOut = () => void this.flow?.zoomOut()

  // The text of a node. The listeners are on the pane, because a node of the flow has none.

  startEdit = (event: MouseEvent) => this.#edit(idOf(event), true)

  type = (event: Event) => {
    const id = idOf(event)
    if (id && event.target instanceof HTMLTextAreaElement)
      this.#write(id, { text: event.target.value })
  }

  endEdit = (event: FocusEvent) => {
    if (event.target instanceof HTMLTextAreaElement) this.#edit(idOf(event), false)
  }

  key = (event: KeyboardEvent) => {
    if (event.key !== 'Escape') return
    if (event.target instanceof HTMLTextAreaElement) event.target.blur()
    else this.tool = 'select'
  }

  // The cursor. One write in each frame, with the nodes of a drag in progress.

  track = (event: PointerEvent) => {
    this.#pointer = event
    this.#frame ||= requestAnimationFrame(() => {
      this.#frame = 0
      const { flow } = this
      if (!flow || !this.#pointer) return
      const drag: Record<string, CursorPoint> = {}
      for (const id of flow.state.liveIds) {
        const at = flow.state.peekLive(id)?.position
        if (at) drag[id] = { x: at.x, y: at.y }
      }
      const { clientX: x, clientY: y } = this.#pointer
      const at = flow.screenToFlowPosition({ x, y })
      setCursor(
        this.args.handle.awareness,
        Object.keys(drag).length ? { x: at.x, y: at.y, drag } : { x: at.x, y: at.y },
      )
    })
  }

  leave = () => {
    this.#pointer = undefined
    setCursor(this.args.handle.awareness, null)
  }

  // The cover: the pointer of a tool that is not Select or Connector.

  down = (event: PointerEvent) => {
    if (!(event.currentTarget instanceof HTMLElement)) return
    event.currentTarget.setPointerCapture(event.pointerId)
    if (this.tool === 'pen') this.#stroke = [event.clientX, event.clientY]
  }

  move = (event: PointerEvent) => {
    if (!event.buttons || !this.flow) return
    if (this.tool === 'hand') {
      const { x, y, zoom } = this.flow.getViewport()
      void this.flow.setViewport({ x: x + event.movementX, y: y + event.movementY, zoom })
    } else if (this.tool === 'pen' && this.#stroke.length && this.#pane) {
      this.#stroke.push(event.clientX, event.clientY)
      const { left, top } = this.#pane.getBoundingClientRect()
      this.draft = pathOf(this.#stroke.map((n, i) => n - (i % 2 ? top : left)))
    }
  }

  up = (event: PointerEvent) => {
    const { flow } = this
    if (!flow) return
    if (this.tool === 'pen') this.#draw(flow)
    else if (this.tool !== 'hand') {
      this.#add(this.tool, flow.screenToFlowPosition({ x: event.clientX, y: event.clientY }))
    }
  }

  /** Makes a stroke node of the points of the pen. A click with no move makes nothing. */
  #draw(flow: FlowApi<WbNode, FlowEdge>): void {
    const screen = this.#stroke
    this.#stroke = []
    this.draft = ''
    if (screen.length < 6) return
    const flat: number[] = []
    for (let i = 0; i + 1 < screen.length; i += 2) {
      const at = flow.screenToFlowPosition({ x: screen[i] ?? 0, y: screen[i + 1] ?? 0 })
      flat.push(at.x, at.y)
    }
    const xs = flat.filter((_, i) => i % 2 === 0)
    const ys = flat.filter((_, i) => i % 2 === 1)
    // The stroke has a width of 3: keep it in the box of the node.
    const [x, y] = [Math.min(...xs) - 3, Math.min(...ys) - 3]
    flow.addNodes([
      {
        id: crypto.randomUUID(),
        type: 'stroke',
        position: { x, y },
        width: Math.max(...xs) - x + 3,
        height: Math.max(...ys) - y + 3,
        data: { points: flat.map((n, i) => Math.round((n - (i % 2 ? y : x)) * 10) / 10) },
      },
    ])
  }

  <template>
    <div
      class='wbd'
      data-test-whiteboard={{@label}}
      data-tool={{this.tool}}
      style={{this.markerStyle}}
      {{this.pane}}
      {{on 'pointermove' this.track}}
      {{on 'pointerup' this.track}}
      {{on 'pointerleave' this.leave}}
      {{on 'dblclick' this.startEdit}}
      {{on 'input' this.type}}
      {{on 'focusout' this.endEdit}}
      {{on 'keydown' this.key}}
    >
      <svg class='wbd-defs' aria-hidden='true'>
        <defs>
          <marker
            id={{this.marker}}
            viewBox='0 0 10 10'
            refX='9'
            refY='5'
            markerUnits='userSpaceOnUse'
            markerWidth='10'
            markerHeight='10'
            orient='auto-start-reverse'
          ><path d='M0 0L10 5L0 10z' /></marker>
        </defs>
      </svg>
      <Flow
        @nodes={{this.shown}}
        @edges={{this.edges}}
        @nodeTypes={{NODE_TYPES}}
        @ariaLabel={{@label}}
        @fitView={{true}}
        @fitViewOptions={{FIT}}
        @onNodesChange={{this.onNodesChange}}
        @onEdgesChange={{this.onEdgesChange}}
        @onConnect={{this.onConnect}}
        @onViewportChange={{this.onViewportChange}}
        @onAction={{this.onAction}}
        as |flow|
      >
        {{this.keep flow}}
        <flow.Background />
      </Flow>

      {{#if this.covers}}
        <div
          class='wbd-cover'
          {{on 'pointerdown' this.down}}
          {{on 'pointermove' this.move}}
          {{on 'pointerup' this.up}}
        >
          {{#if this.draft}}
            <svg class='wbd-stroke wbd-draft' aria-hidden='true'><path d={{this.draft}} /></svg>
          {{/if}}
        </div>
      {{/if}}

      {{#each this.pointers key='id' as |pointer|}}
        <span class='wbd-cursor' style={{pointer.style}}>
          <svg aria-hidden='true' width='20' height='20' viewBox='0 0 24 24'><path
              d='M4 3l7 17 2.5-7 7-2.5z'
            /></svg>
          <span data-test-wbd-cursor>{{pointer.label}}</span>
        </span>
      {{/each}}

      <div class='wbd-tools' role='toolbar' aria-label='Whiteboard tools'>
        {{#each TOOLS as |tool|}}
          <button
            type='button'
            aria-label={{tool.label}}
            title={{tool.label}}
            aria-pressed={{if (is this.tool tool.id) 'true' 'false'}}
            {{on 'click' (fn this.pick tool.id)}}
          ><svg aria-hidden='true' width='22' height='22' viewBox='0 0 24 24'><path
                d={{tool.icon}}
              /></svg></button>
        {{/each}}
      </div>

      <div class='wbd-zoom' role='group' aria-label='Zoom'>
        <button type='button' aria-label='Zoom out' {{on 'click' this.zoomOut}}>−</button>
        <span>{{this.percent}}%</span>
        <button type='button' aria-label='Zoom in' {{on 'click' this.zoomIn}}>+</button>
      </div>
    </div>
  </template>
}

/** The id of the node of an event, from the element of the node that the flow renders. */
function idOf(event: Event): string | undefined {
  return event.target instanceof Element
    ? (event.target.closest<HTMLElement>('[data-id]')?.dataset['id'] ?? undefined)
    : undefined
}

export const WhiteboardDemo = <template>
  <DemoRoom @kind='whiteboard' @seed={{seedWhiteboard}} as |handle name|>
    <WhiteboardPane @handle={{handle}} @label='Whiteboard of {{name}}' />
  </DemoRoom>
</template>
