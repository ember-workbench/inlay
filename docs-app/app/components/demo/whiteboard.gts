// The whiteboard of the demos and of the meet page: a Spline flow on the `whiteboard` records,
// with the tools of a team whiteboard (sticky notes, shapes, text, connectors, sections, a pen),
// the cursor of each other person, and the moves of a drag before the drop. The artboard is "WB"
// of the Inlay Meet designs.
import Component from '@glimmer/component'
import { tracked } from '@glimmer/tracking'
import { registerDestructor } from '@ember/destroyable'
import { fn } from '@ember/helper'
import { on } from '@ember/modifier'
import { guidFor } from '@ember/object/internals'
import type Owner from '@ember/owner'
import { htmlSafe } from '@ember/template'
import { modifier } from 'ember-modifier'
import { Icon } from '@ember-joinery/ember'
import { Flow } from '@spline-ts/ember'
import type { FlowApi } from '@spline-ts/ember'
import type { DocHandle } from '@dovetail-ts/crdt'
import { cursors, openDoc, setCursor } from '@inlay-ts/core'
import type { Cursor, CursorPoint, Peer } from '@inlay-ts/core'
import { applyEdgeChanges, applyNodeChanges, splineSync } from '@inlay-ts/spline'
import type { EdgeChange, FlowEdge, NodeChange, SplineSync } from '@inlay-ts/spline'
import { localUser } from './people.ts'
import { NODE_TYPES, WITH_TEXT, blank, is, pathOf, seedWhiteboard } from './whiteboard-nodes.gts'
import type { Tool, WbNode } from './whiteboard-nodes.gts'
import { placeBar } from './whiteboard-bar.ts'
import EmptyState from './empty-state.gts'
import { EXPAND_VIEW, WHITEBOARD_NODES } from './icons.ts'
import AppWindow from './app-window.gts'
import DemoRoom from './room.gts'
import './whiteboard.css'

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

/** The first view shows each node, clear of the two bars, and is not larger than 100%. */
const FIT = { maxZoom: 1, padding: { top: '64px', bottom: '88px', x: '24px' } } as const

/** Dark or white text, the one that a person can read on `color` (a hex color). */
function inkOn(color: string): string {
  const hex = color.length < 7 ? color.replace(/[0-9a-f]/gi, '$&$&') : color
  const [r, g, b] = [1, 3, 5].map(at => parseInt(hex.slice(at, at + 2), 16))
  return 0.299 * (r ?? 0) + 0.587 * (g ?? 0) + 0.114 * (b ?? 0) > 150 ? '#0b1215' : '#ffffff'
}

interface PaneSignature {
  Args: {
    handle: DocHandle
    label: string
    /**
     * True: the nodes and the connectors show, and a person cannot select, move, add, edit or
     * delete them. The board has no tools, and the cursor of the person does not show to others.
     */
    readOnly?: boolean
  }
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
  /** Only a board with something on it fits its view at the start: the first note stays in place. */
  readonly fits: boolean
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
    this.fits = this.nodes.length > 0
    const { awareness } = args.handle
    registerDestructor(
      this,
      this.sync.subscribe(changes => {
        // `editing` is local. A change of another person replaces the node, so put it back.
        const editing = new Set(this.nodes.filter(node => node.editing).map(node => node.id))
        this.nodes = applyNodeChanges(this.nodes, changes.nodes).map((node: WbNode) =>
          editing.has(node.id) && !node.editing ? { ...node, editing: true } : node,
        )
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
    // The first render has no flow. The read of `peers` here starts this again at the next cursor.
    const { flow, view, peers } = this
    const pane = this.#pane
    if (!flow || !pane || !view) return []
    const box = pane.getBoundingClientRect()
    return peers.map(({ clientId, user, value }) => {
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
    return !this.args.readOnly && !['select', 'connector'].includes(this.tool)
  }

  /** False on a read-only board: the flow does not select, drag or connect a node. */
  get editable(): boolean {
    return this.args.readOnly !== true
  }

  pane = modifier((element: HTMLElement) => {
    this.#pane = element
  })

  /** Keeps the bar of the selected node in its place, and at its size, when the view changes. */
  bar = modifier((element: HTMLElement, [view]: [{ zoom: number }, WbNode[]]) => {
    element.style.setProperty('--wbd-zoom', String(view.zoom))
    placeBar(element)
  })

  /** True for a board with nothing on it, until the person takes a tool. */
  get blank(): boolean {
    return !this.args.readOnly && this.tool === 'select' && this.nodes.length === 0
  }

  addNote = () => {
    if (this.flow) this.#add('sticky', this.flow.viewCenter())
  }

  /** Keeps the API that the flow yields. It renders nothing. */
  keep = (flow: FlowApi<WbNode, FlowEdge>) => {
    this.flow = flow
  }

  /** A read-only board keeps the changes of the flow here (the sizes of the nodes, for example). */
  onNodesChange = (changes: NodeChange[]) => {
    this.nodes = applyNodeChanges(this.nodes, changes)
    if (!this.args.readOnly) this.sync.onNodesChange(changes)
  }

  onEdgesChange = (changes: EdgeChange[]) => {
    this.edges = applyEdgeChanges(this.edges, changes)
    if (!this.args.readOnly) this.sync.onEdgesChange(changes)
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
    if (this.args.readOnly) return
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
    if (this.args.readOnly) return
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

  fit = () => void this.flow?.fitView(FIT)
  zoomIn = () => void this.flow?.zoomIn()
  zoomOut = () => void this.flow?.zoomOut()

  // The text of a node. The listeners are on the pane, because a node of the flow has none.

  startEdit = (event: MouseEvent) => this.#edit(idOf(event), true)

  type = (event: Event) => {
    if (this.args.readOnly) return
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
    if (this.args.readOnly) return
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
      this.#extendStroke(this.#pane, event.clientX, event.clientY)
    }
  }

  /** Adds a point to the stroke of the pen, and draws the stroke so far in `pane`. */
  #extendStroke(pane: HTMLElement, toX: number, toY: number) {
    // A slow pen gives many points at one place: keep a point only 3 px or more from the last.
    const [x = 0, y = 0] = this.#stroke.slice(-2)
    if (Math.hypot(toX - x, toY - y) < 3) return
    this.#stroke.push(toX, toY)
    const { left, top } = pane.getBoundingClientRect()
    this.draft = pathOf(this.#stroke.map((n, i) => n - (i % 2 ? top : left)))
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
      data-read-only={{if @readOnly 'true'}}
      style={{this.markerStyle}}
      {{this.pane}}
      {{this.bar this.view this.nodes}}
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
        @fitView={{this.fits}}
        @fitViewOptions={{FIT}}
        @onNodesChange={{this.onNodesChange}}
        @onEdgesChange={{this.onEdgesChange}}
        @onConnect={{this.onConnect}}
        @nodesDraggable={{this.editable}}
        @nodesConnectable={{this.editable}}
        @elementsSelectable={{this.editable}}
        @onViewportChange={{this.onViewportChange}}
        @onAction={{this.onAction}}
        as |flow|
      >
        {{this.keep flow}}
        <flow.Background />
      </Flow>

      {{#if this.blank}}
        <EmptyState
          class='wbd-blank'
          @icon={{WHITEBOARD_NODES}}
          @title='A blank wall'
          @hint='Drop a note, or draw'
          @action='Add a note'
          @onStart={{this.addNote}}
        />
      {{/if}}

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

      {{#unless @readOnly}}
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
          <button
            type='button'
            class='wbd-fit'
            aria-label='Fit the whiteboard'
            {{on 'click' this.fit}}
          ><Icon @icon={{EXPAND_VIEW}} @size={{16}} />Fit</button>
          <button type='button' aria-label='Zoom out' {{on 'click' this.zoomOut}}>−</button>
          <span>{{this.percent}}%</span>
          <button type='button' aria-label='Zoom in' {{on 'click' this.zoomIn}}>+</button>
        </div>
      {{/unless}}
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
    <AppWindow @app='Whiteboard' @handle={{handle}}>
      <WhiteboardPane @handle={{handle}} @label='Whiteboard of {{name}}' />
    </AppWindow>
  </DemoRoom>
</template>

export { seedWhiteboard }
