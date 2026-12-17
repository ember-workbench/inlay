import { describe, expect, it } from 'vitest'
import { MemoryAwareness, MemoryMap, records } from '@inlay-ts/core'
import { splineSync } from '../src/index.ts'
import type { SplineChanges } from '../src/index.ts'

const item = (id: string, x = 0) => ({ id, position: { x, y: 0 }, data: { label: id } })

/** A whiteboard with one node `n1`, its binding, and the changes and writes that it gives. */
function setup() {
  const whiteboard = records(new MemoryMap())
  const sync = splineSync(whiteboard)
  sync.onNodesChange([{ type: 'add', id: 'n1', item: item('n1') }])
  const seen: SplineChanges[] = []
  sync.subscribe(changes => seen.push(changes))
  const writes: string[][] = []
  whiteboard.onChange(ids => writes.push(ids))
  return { whiteboard, sync, seen, writes }
}

describe('the local changes of splineSync', () => {
  it('changes the record of an add or a replace with an id that the document has', () => {
    const { whiteboard, sync, seen, writes } = setup()
    const before = whiteboard.get('n1')
    sync.onNodesChange([{ type: 'replace', id: 'n1', item: { ...item('n1', 3), width: 50 } }])
    expect(sync.nodes()).toEqual([{ ...item('n1', 3), width: 50 }])
    sync.onNodesChange([{ type: 'add', id: 'n1', item: item('n1', 4) }])
    expect(sync.nodes()).toEqual([{ ...item('n1', 4), width: 50 }])
    expect(whiteboard.get('n1')?.rank).toBe(before?.rank)
    expect(writes).toEqual([['n1'], ['n1']])
    expect(seen).toEqual([])
  })

  it('writes the fields of an update, and not an update that is not JSON', () => {
    const { sync, seen, writes } = setup()
    sync.onNodesChange([{ type: 'update', id: 'n1', item: { position: { x: 7, y: 7 } } }])
    expect(sync.nodes()).toEqual([{ ...item('n1'), position: { x: 7, y: 7 } }])
    expect(writes).toEqual([['n1']])
    sync.onNodesChange([{ type: 'update', id: 'n1', item: { data: { call: () => 1 } } }])
    expect(writes).toEqual([['n1']])
    expect(seen).toEqual([])
  })

  it('ignores an update, a move, a data change and a remove of an id that the document does not have', () => {
    const { whiteboard, sync, writes } = setup()
    sync.onNodesChange([
      { type: 'update', id: 'no', item: { position: { x: 7, y: 7 } } },
      { type: 'position', id: 'no', position: { x: 7, y: 7 } },
      { type: 'data', id: 'no', data: { label: 'B' } },
      { type: 'remove', id: 'no' },
    ])
    sync.onEdgesChange([{ type: 'remove', id: 'no' }])
    expect(writes).toEqual([])
    expect(whiteboard.all().map(record => record.id)).toEqual(['n1'])
  })

  it('removes a removed element from the selection, and does not tell the app about its own remove', () => {
    const whiteboard = records(new MemoryMap())
    const ana = new MemoryAwareness({ id: 'ana', name: 'Ana', color: '#1d4ed8' })
    const sync = splineSync(whiteboard, { awareness: ana })
    const seen: SplineChanges[] = []
    sync.subscribe(changes => seen.push(changes))
    sync.onNodesChange([
      { type: 'add', id: 'n1', item: item('n1') },
      { type: 'add', id: 'n2', item: item('n2') },
      { type: 'select', id: 'n1', selected: true },
      { type: 'remove', id: 'n1' },
      { type: 'select', id: 'n2', selected: true },
    ])
    expect(ana.getStates().get(ana.clientId)?.['selection']).toEqual({
      kind: 'whiteboard',
      ids: ['n2'],
    })
    expect(sync.nodes().map(node => node.id)).toEqual(['n2'])
    expect(seen).toEqual([])
  })

  it('writes a move only when the change has a position', () => {
    const { sync, writes } = setup()
    sync.onNodesChange([
      { type: 'position', id: 'n1', dragging: false },
      { type: 'viewport', id: 'n1', position: { x: 8, y: 8 } } as never,
    ])
    expect(writes).toEqual([])
    expect(sync.nodes()).toEqual([item('n1')])
  })

  it('writes a size only when the user or the app set it, and the change has the size', () => {
    const { sync, writes } = setup()
    sync.onNodesChange([
      { type: 'dimensions', id: 'n1', resizing: true },
      { type: 'measure', id: 'n1', dimensions: { width: 9, height: 9 }, resizing: true } as never,
    ])
    expect(writes).toEqual([])
    sync.onNodesChange([
      { type: 'dimensions', id: 'n1', dimensions: { width: 70, height: 0 }, setAttributes: true },
    ])
    expect(sync.nodes()).toEqual([{ ...item('n1'), width: 70, height: 0 }])
  })

  it('merges a data change into the data, and replaces the data when `replace` is true', () => {
    const { sync } = setup()
    sync.onNodesChange([{ type: 'data', id: 'n1', data: { color: 'red' } }])
    expect(sync.nodes()[0]?.data).toEqual({ label: 'n1', color: 'red' })
    sync.onNodesChange([{ type: 'data', id: 'n1', data: { size: 2 }, replace: true }])
    expect(sync.nodes()[0]?.data).toEqual({ size: 2 })
  })

  it('does not merge a data change into data that is not an object', () => {
    const map = new MemoryMap()
    const base = { rank: 'V', parent: null, element: 'node', position: { x: 0, y: 0 } }
    map.set('n1', { ...base, id: 'n1', data: 'text' })
    const whiteboard = records(map)
    const sync = splineSync(whiteboard)
    sync.onNodesChange([{ type: 'data', id: 'n1', data: { label: 'B' } }])
    expect(whiteboard.get('n1')?.['data']).toEqual({ label: 'B' })
    map.set('n1', { ...base, id: 'n1', data: null })
    sync.onNodesChange([{ type: 'data', id: 'n1', data: { label: 'C' } }])
    expect(whiteboard.get('n1')?.['data']).toEqual({ label: 'C' })
  })
})

describe('the remote changes of splineSync', () => {
  it('sends one remove for an element that stays not valid, and an add when it is valid again', () => {
    const whiteboard = records(new MemoryMap())
    const sync = splineSync(whiteboard, { origin: 'ana' })
    const seen: SplineChanges[] = []
    sync.subscribe(changes => seen.push(changes))
    const edge = { rank: 'V', parent: null, id: 'e1', element: 'edge', source: 'a', target: 'b' }
    whiteboard.map.set('x1', { rank: 'V', parent: null, id: 'x1', element: 'other' }, 'ben')
    expect(seen).toEqual([])
    whiteboard.map.set('e1', edge, 'ben')
    whiteboard.map.set('e1', { ...edge, source: 5 }, 'ben')
    whiteboard.map.set('e1', { ...edge, source: 6 }, 'ben')
    whiteboard.map.set('e1', edge, 'ben')
    const added = { type: 'add', id: 'e1', item: { id: 'e1', source: 'a', target: 'b' } }
    expect(seen).toEqual([
      { nodes: [], edges: [added] },
      { nodes: [], edges: [{ type: 'remove', id: 'e1' }] },
      { nodes: [], edges: [added] },
    ])
  })
})

describe('the nodes of splineSync from a peer', () => {
  it('drops a node with a `y` or a height that is not valid', () => {
    const map = new MemoryMap()
    const node = { rank: 'V', parent: null, element: 'node', position: { x: 1, y: 2 }, data: {} }
    map.set('n1', { ...node, id: 'n1', position: { x: 1, y: 'a' } })
    map.set('n2', { ...node, id: 'n2', height: -1 })
    map.set('n3', { ...node, id: 'n3', height: 'tall' })
    expect(splineSync(records(map)).nodes()).toEqual([])
  })
})

describe('the edges of splineSync from a peer', () => {
  const edge = { element: 'edge', source: 'a', target: 'b' }

  /** The edges that the binding reads from the records `values`. */
  const read = (...values: Record<string, unknown>[]) => {
    const map = new MemoryMap()
    values.forEach((value, i) =>
      map.set(String(value['id']), { rank: `V${i + 1}`, parent: null, ...edge, ...value } as never),
    )
    return splineSync(records(map)).edges()
  }

  it('drops an edge with a target, a handle or data of the wrong type', () => {
    expect(
      read(
        { id: 'e1', target: 5 },
        { id: 'e2', sourceHandle: 5 },
        { id: 'e3', targetHandle: 5 },
        { id: 'e4', data: 'x' },
        { id: 'e5', data: ['x'] },
        { id: 'e6', data: null },
      ),
    ).toEqual([])
  })

  it('keeps the type, the handles and the data of a valid edge', () => {
    expect(
      read(
        { id: 'e1', type: 'step', sourceHandle: null, targetHandle: null, data: { weight: 2 } },
        { id: 'e2', sourceHandle: 'right', targetHandle: 'left' },
      ),
    ).toEqual([
      {
        id: 'e1',
        source: 'a',
        target: 'b',
        type: 'step',
        sourceHandle: null,
        targetHandle: null,
        data: { weight: 2 },
      },
      { id: 'e2', source: 'a', target: 'b', sourceHandle: 'right', targetHandle: 'left' },
    ])
  })
})
