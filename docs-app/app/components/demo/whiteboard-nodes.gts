// The nodes of the whiteboard: a sticky note, a shape, a text and a pen stroke, with the row of
// a selected node, and the sample of the artboard. `whiteboard.gts` has the pane.
import type { TOC } from '@ember/component/template-only'
import { htmlSafe } from '@ember/template'
import { modifier } from 'ember-modifier'
import { Handle, NodeResizer, NodeToolbar } from '@spline-ts/ember'
import type { NodeProps } from '@spline-ts/ember'
import type { DocHandle } from '@dovetail-ts/crdt'
import { Icon } from '@ember-joinery/ember'
import { createDoc, openDoc } from '@inlay-ts/core'
import type { FlowNode } from '@inlay-ts/spline'
import { DEMO_MAP } from '../../demos/room.ts'
import { TRASH } from './icons.ts'
import { placeBar } from './whiteboard-bar.ts'

/** A node of the pane. `editing` is local: the document does not keep it. */
export type WbNode = FlowNode & { editing?: boolean }
type Props = { Args: NodeProps<WbNode> }

export type Tool = 'select' | 'hand' | 'sticky' | 'shape' | 'text' | 'connector' | 'section' | 'pen'

/** The colors of a note or a shape. A color of the document that is not here shows as the first. */
const COLORS = [
  { name: 'Yellow', value: '#fde68a' },
  { name: 'Green', value: '#a7f3d0' },
  { name: 'Pink', value: '#fecdd3' },
  { name: 'Blue', value: '#bae6fd' },
  { name: 'White', value: '#ffffff' },
].map(color => ({ ...color, style: htmlSafe(`background: ${color.value}`) }))
const SHAPE_BUTTONS = [
  { value: 'rect', name: 'Rectangle', icon: 'M3 6h18v12H3z' },
  { value: 'ellipse', name: 'Ellipse', icon: 'M21 12a9 7 0 1 1-18 0 9 7 0 0 1 18 0z' },
  { value: 'diamond', name: 'Diamond', icon: 'M12 3l9 9-9 9-9-9z' },
]
const SHAPES = SHAPE_BUTTONS.map(shape => shape.value)
/** The node types that have a text to edit. */
export const WITH_TEXT = ['sticky', 'shape', 'text']

export const is = (a: unknown, b: unknown) => a === b
const textOf = (node: WbNode) => String(node.data['text'] ?? '')
const authorOf = (node: WbNode) => String(node.data['author'] ?? '')
const colorOf = (node: WbNode) =>
  COLORS.find(color => color.value === node.data['color'])?.value ?? COLORS[0]?.value
const fillOf = (node: WbNode) => htmlSafe(`--wbd-fill: ${colorOf(node)}`)
const shapeOf = (node: WbNode) => {
  const shape = node.data['shape']
  return typeof shape === 'string' && SHAPES.includes(shape) ? shape : 'rect'
}

/** The numbers of a stroke: x and y of each point, from the corner of its node. */
function pointsOf(node: WbNode): number[] {
  const points = node.data['points']
  return Array.isArray(points) && points.every(n => typeof n === 'number' && Number.isFinite(n))
    ? (points as number[])
    : []
}

/** The SVG path of the points `x0, y0, x1, y1, …`. */
export function pathOf(points: readonly number[]): string {
  let d = ''
  for (let i = 0; i + 1 < points.length; i += 2)
    d += `${i ? 'L' : 'M'}${points[i]} ${points[i + 1]}`
  return d
}
const strokePath = (node: WbNode) => pathOf(pointsOf(node))
const strokeBox = (node: WbNode) => `0 0 ${node.width ?? 1} ${node.height ?? 1}`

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

/** Puts the bar on the side of the node that has the space, when the bar shows. */
const placed = modifier((bar: HTMLElement) => {
  const pane = bar.closest<HTMLElement>('.wbd')
  if (pane) placeBar(pane)
})

/**
 * The bar of a selected node, in the frame of the `NodeToolbar`. A button has no listener: the
 * flow runs its `data-spline-action` (`@onAction` of the pane).
 */
const Row: TOC<{ Args: { node: WbNode; colors?: boolean; shapes?: boolean } }> = <template>
  <NodeToolbar @position='bottom' @label='Selected item' class='wbd-row' {{placed}}>
    {{#if @colors}}
      {{#each COLORS as |color|}}
        <button
          type='button'
          class='wbd-swatch'
          aria-label={{color.name}}
          title={{color.name}}
          aria-pressed={{if (is color.value (colorOf @node)) 'true' 'false'}}
          data-spline-action='color:{{color.value}}'
        ><span style={{color.style}}></span></button>
      {{/each}}
      <span class='wbd-row-line' aria-hidden='true'></span>
    {{/if}}
    {{#if @shapes}}
      {{#each SHAPE_BUTTONS as |shape|}}
        <button
          type='button'
          class='wbd-row-shape'
          aria-label={{shape.name}}
          title={{shape.name}}
          aria-pressed={{if (is shape.value (shapeOf @node)) 'true' 'false'}}
          data-spline-action='shape:{{shape.value}}'
        ><svg aria-hidden='true' width='18' height='18' viewBox='0 0 24 24'><path
              d={{shape.icon}}
            /></svg></button>
      {{/each}}
      <span class='wbd-row-line' aria-hidden='true'></span>
    {{/if}}
    <button type='button' aria-label='Delete' title='Delete' data-spline-action='delete'>
      <Icon @icon={{TRASH}} @size={{16}} />
    </button>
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

export const NODE_TYPES = {
  sticky: StickyNode,
  shape: ShapeNode,
  text: TextNode,
  stroke: StrokeNode,
}

/** A new node of a tool, with no id and no position. */
export function blank(tool: Tool, author: string): Omit<WbNode, 'id' | 'position'> | null {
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

type Seed = [id: string, type: string, x: number, y: number, w: number, h: number, data: object]
const note = (text: string, color: string, author: string) => ({ text, color, author })
/** The sample of the artboard: a section of notes, a flow of three shapes, a text and a ring. */
const SEED_NODES: Seed[] = [
  ['g1', 'group', 24, 40, 540, 270, { label: 'January' }],
  ['s1', 'sticky', 48, 64, 150, 150, note('Read the bank feed each morning', '#fde68a', 'Ana')],
  ['s2', 'sticky', 220, 64, 150, 150, note('Route the invoices to the agent', '#a7f3d0', 'Ben')],
  ['s3', 'sticky', 392, 64, 150, 150, note('List the owners of each step', '#fecdd3', 'Ana')],
  [
    's4',
    'sticky',
    400,
    372,
    150,
    150,
    note('Check prices with the account manager', '#bae6fd', 'Ben'),
  ],
  ['p1', 'shape', 620, 60, 160, 64, { text: 'Plan', shape: 'rect', color: '#ffffff' }],
  ['p2', 'shape', 620, 168, 160, 104, { text: 'Approve?', shape: 'diamond', color: '#bae6fd' }],
  ['p3', 'shape', 620, 328, 160, 76, { text: 'Build', shape: 'ellipse', color: '#a7f3d0' }],
  ['t1', 'text', 64, 440, 240, 40, { text: 'Who owns each step?' }],
  [
    'k1',
    'stroke',
    36,
    402,
    270,
    106,
    {
      points: [
        8, 66, 2, 30, 60, 6, 130, 2, 200, 4, 262, 26, 264, 60, 240, 90, 150, 102, 50, 98, 14, 76,
        10, 52, 26, 42,
      ],
    },
  ],
]
/** The connectors of the sample: id, source, source point, target, target point. */
const SEED_EDGES = [
  ['e1', 's3', 'r', 'p1', 'l'],
  ['e2', 'p1', 'b', 'p2', 't'],
  ['e3', 'p2', 'b', 'p3', 't'],
] as const

export function seedWhiteboard(handle: DocHandle): void {
  createDoc(handle, 'whiteboard')
  handle.map(DEMO_MAP).set('title', 'Release ideas')
  const records = openDoc(handle, 'whiteboard')
  for (const [id, type, x, y, width, height, data] of SEED_NODES)
    records.put({ id, element: 'node', type, position: { x, y }, width, height, data: { ...data } })
  for (const [id, source, sourceHandle, target, targetHandle] of SEED_EDGES)
    records.put({ id, element: 'edge', source, sourceHandle, target, targetHandle })
}
