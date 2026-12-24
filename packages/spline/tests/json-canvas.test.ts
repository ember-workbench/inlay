import { describe, expect, it } from 'vitest'
import { MemoryMap, records } from '@inlay-ts/core'
import type { JsonObject } from '@inlay-ts/core'
import { fromJsonCanvas, splineSync, toJsonCanvas } from '../src/index.ts'

const board = () => records(new MemoryMap())
const node = (id: string, fields: JsonObject = {}) => ({
  id,
  element: 'node',
  position: { x: 1, y: 2 },
  data: { label: id },
  ...fields,
})
const text = (id: string, fields: JsonObject = {}) => ({
  id,
  type: 'text',
  text: id,
  x: 0,
  y: 0,
  width: 1,
  height: 1,
  ...fields,
})

describe('toJsonCanvas', () => {
  it('has the nodes and the edges with a type of the app', () => {
    const whiteboard = board()
    whiteboard.put(node('a', { type: 'note' }))
    whiteboard.put(node('b'))
    whiteboard.put({ id: 'ab', element: 'edge', type: 'dashed', source: 'a', target: 'b' })
    const canvas = toJsonCanvas(whiteboard)
    expect(canvas.nodes.map(({ id }) => id)).toEqual(['a', 'b'])
    expect(canvas.edges).toEqual([{ id: 'ab', fromNode: 'a', toNode: 'b' }])
  })

  it('has no edge to a node that is not there, so the file can come back', () => {
    const whiteboard = board()
    whiteboard.put(node('a'))
    whiteboard.put({ id: 'from', element: 'edge', source: 'gone', target: 'a' })
    whiteboard.put({ id: 'to', element: 'edge', source: 'a', target: 'gone' })
    whiteboard.put({ id: 'loop', element: 'edge', source: 'a', target: 'a' })
    const canvas = toJsonCanvas(whiteboard)
    expect(canvas.edges.map(({ id }) => id)).toEqual(['loop'])
    expect(() => fromJsonCanvas(board(), canvas)).not.toThrow()
  })

  it('has the size of a node, and an empty text for a node with no label', () => {
    const whiteboard = board()
    whiteboard.put(node('a', { width: 0, height: 30, data: { label: 5 } }))
    expect(toJsonCanvas(whiteboard).nodes).toEqual([
      { id: 'a', type: 'text', text: '', x: 1, y: 2, width: 0, height: 30 },
    ])
  })

  it('has the two sides of an edge, and no side for another handle', () => {
    const whiteboard = board()
    whiteboard.put(node('a'))
    const edge = { element: 'edge', source: 'a', target: 'a' }
    whiteboard.put({ ...edge, id: 'e1', sourceHandle: 'top', targetHandle: 'left' })
    whiteboard.put({ ...edge, id: 'e2', sourceHandle: 'out', targetHandle: null, label: '' })
    expect(toJsonCanvas(whiteboard).edges).toEqual([
      { id: 'e1', fromNode: 'a', toNode: 'a', fromSide: 'top', toSide: 'left' },
      { id: 'e2', fromNode: 'a', toNode: 'a', label: '' },
    ])
  })
})

describe('fromJsonCanvas', () => {
  it.each([['width'], ['height']])('refuses a node with a %s below 0', key => {
    const whiteboard = board()
    const file = { nodes: [text('a', { [key]: -1 })] }
    expect(() => fromJsonCanvas(whiteboard, file)).toThrow(
      'The file is not JSON Canvas: node 0 size.',
    )
    expect(whiteboard.all()).toEqual([])
  })

  const edge = { id: 'e', fromNode: 'a', toNode: 'a' }
  it.each<[string, unknown, string]>([
    ['no object', 'x', 'it is not an object'],
    ['a list', [], 'it is not an object'],
    ['nodes that are not a list', { nodes: {} }, 'nodes and edges must be arrays'],
    ['edges that are not a list', { edges: null }, 'nodes and edges must be arrays'],
    ['a node that is not an object', { nodes: [5] }, 'node 0'],
    ['a node with no id', { nodes: [{ ...text('a'), id: 5 }] }, 'node 0'],
    ['a node with no type', { nodes: [text('a'), { ...text('b'), type: null }] }, 'node 1'],
    ['a place that is a text', { nodes: [text('a', { x: '0' })] }, 'node 0 size'],
    ['a place with no end', { nodes: [{ ...text('a'), y: Infinity }] }, 'node 0 size'],
    [
      'an id two times',
      { nodes: [text('a'), text('a')] },
      'the id "a" of node 1 is in the file two times',
    ],
    ['an edge that is not an object', { edges: [null] }, 'edge 0'],
    ['an edge with no id', { nodes: [text('a')], edges: [{ ...edge, id: 1 }] }, 'edge 0'],
    [
      'the id of a node on an edge',
      { nodes: [text('a')], edges: [{ ...edge, id: 'a' }] },
      'the id "a" of edge 0 is in the file two times',
    ],
    [
      'an edge from no node',
      { nodes: [text('a')], edges: [{ ...edge, fromNode: 'b' }] },
      'edge 0 joins a node that is not in the file',
    ],
    [
      'an edge to no node',
      { nodes: [text('a')], edges: [{ ...edge, toNode: 'b' }] },
      'edge 0 joins a node that is not in the file',
    ],
  ])('refuses a file with %s', (_, file, what) => {
    const whiteboard = board()
    expect(() => fromJsonCanvas(whiteboard, file)).toThrow(
      new TypeError(`The file is not JSON Canvas: ${what}.`),
    )
    expect(whiteboard.all()).toEqual([])
  })

  it('refuses an id that the whiteboard has, and writes nothing', () => {
    const whiteboard = board()
    whiteboard.put(node('e'))
    const file = { nodes: [text('a')], edges: [edge] }
    expect(() => fromJsonCanvas(whiteboard, file)).toThrow('the whiteboard already has the id "e"')
    expect(whiteboard.all().map(({ id }) => id)).toEqual(['e'])
  })

  it('reads an empty file, and a node of size 0', () => {
    const whiteboard = board()
    fromJsonCanvas(whiteboard, {})
    expect(whiteboard.all()).toEqual([])
    fromJsonCanvas(whiteboard, { nodes: [text('a', { width: 0, height: 0 })] })
    expect(splineSync(whiteboard).nodes()).toHaveLength(1)
  })

  it('takes the text, the label, the file or the URL of a node, in this order', () => {
    const whiteboard = board()
    const bare = { type: 'file', x: 0, y: 0, width: 1, height: 1 }
    const nodes = [
      { ...bare, id: 'text', text: '1', label: '2', file: '3', url: '4' },
      { ...bare, id: 'label', text: 5, label: '2', file: '3', url: '4' },
      { ...bare, id: 'file', file: '3', url: '4' },
      { ...bare, id: 'url', url: '4' },
      { ...bare, id: 'none' },
    ]
    fromJsonCanvas(whiteboard, { nodes })
    expect(
      splineSync(whiteboard)
        .nodes()
        .map(({ data }) => data['label']),
    ).toEqual(['1', '2', '3', '4', ''])
  })

  it('takes the sides and the label of an edge, and writes with the origin', () => {
    const whiteboard = board()
    const origins = new Set<unknown>()
    whiteboard.onChange((_, origin) => origins.add(origin))
    const edges = [
      { ...edge, fromSide: 'top', toSide: 'left', label: 'to' },
      { ...edge, id: 'f', fromSide: 'middle', toSide: 5, label: 5 },
    ]
    fromJsonCanvas(whiteboard, { nodes: [text('a')], edges }, 'ana')
    expect(splineSync(whiteboard).edges()).toEqual([
      { id: 'e', source: 'a', target: 'a', sourceHandle: 'top', targetHandle: 'left', label: 'to' },
      { id: 'f', source: 'a', target: 'a' },
    ])
    expect([...origins]).toEqual(['ana'])
  })
})
