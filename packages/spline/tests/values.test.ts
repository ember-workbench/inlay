import { describe, expect, it } from 'vitest'
import { MemoryMap, records } from '@inlay-ts/core'
import { applyNodeChanges, fromJsonCanvas, splineSync } from '../src/index.ts'
import type { SplineChanges, SplineData } from '../src/index.ts'

const position = { x: 0, y: 0 }

describe('the data that the binding writes', () => {
  class Point {}
  it.each<[string, unknown, boolean]>([
    ['null', null, true],
    ['a boolean', false, true],
    ['a list of JSON', [1, 'a', [null]], true],
    ['an object of JSON', { a: { b: [1] } }, true],
    ['a number with no end', Infinity, false],
    ['a list with a function', [() => 1], false],
    ['an instance of a class', new Point(), false],
    ['an object with a class in it', { a: new Point() }, false],
    ['a symbol', Symbol('a'), false],
  ])('%s', (_, value, written) => {
    const board = records(new MemoryMap())
    const data = { value } as SplineData
    splineSync(board).onNodesChange([{ type: 'add', id: 'a', item: { id: 'a', position, data } }])
    expect(board.get('a')?.['data']).toEqual(written ? data : undefined)
  })
})

describe('the elements of the document', () => {
  it('have no field that the record does not have', () => {
    const board = records(new MemoryMap())
    board.put({ id: 'a', element: 'node', position, data: {} })
    board.put({ id: 'e', element: 'edge', source: 'a', target: 'a' })
    const sync = splineSync(board)
    expect(sync.nodes()).toStrictEqual([{ id: 'a', position, data: {} }])
    expect(sync.edges()).toStrictEqual([{ id: 'e', source: 'a', target: 'a' }])
  })

  it('that Spline has from the start come back as a replace or as a remove', () => {
    const board = records(new MemoryMap())
    board.put({ id: 'a', element: 'node', position, data: {} })
    board.put({ id: 'b', element: 'node', position, data: {} })
    const seen: SplineChanges[] = []
    splineSync(board).subscribe(changes => seen.push(changes))
    board.patch('a', { width: 5 }, 'ben')
    board.remove('b', 'ben')
    expect(seen.map(({ nodes }) => nodes.map(({ type, id }) => [type, id]))).toEqual([
      [['replace', 'a']],
      [['remove', 'b']],
    ])
  })

  it('come back also when a write has no origin', () => {
    const board = records(new MemoryMap())
    const seen: SplineChanges[] = []
    splineSync(board).subscribe(changes => seen.push(changes))
    board.put({ id: 'a', element: 'node', position, data: {} })
    expect(seen).toHaveLength(1)
  })

  it('can have a selection with no awareness', () => {
    const sync = splineSync(records(new MemoryMap()))
    expect(() => sync.onNodesChange([{ type: 'select', id: 'a', selected: true }])).not.toThrow()
  })
})

describe('applyNodeChanges', () => {
  const node = { id: 'a', position, data: { label: 'A' }, width: 1, height: 1 }

  it('ignores a change of a node that is not there', () => {
    expect(applyNodeChanges([node], [{ type: 'select', id: 'b', selected: true }])).toEqual([node])
  })

  it('keeps the place of a node when only the drag stops', () => {
    const at = { x: 5, y: 6 }
    expect(
      applyNodeChanges([node], [{ type: 'position', id: 'a', dragging: false }]),
    ).toStrictEqual([{ ...node, dragging: false }])
    expect(applyNodeChanges([node], [{ type: 'position', id: 'a', position: at }])).toStrictEqual([
      { ...node, position: at },
    ])
  })

  it('merges the data, or replaces it', () => {
    const data = { color: 'red' }
    const change = { type: 'data' as const, id: 'a', data }
    expect(applyNodeChanges([node], [change])[0]?.data).toEqual({ label: 'A', color: 'red' })
    expect(applyNodeChanges([node], [{ ...change, replace: true }])[0]?.data).toEqual(data)
  })

  it.each([
    [undefined, 1, 1],
    [false, 1, 1],
    [true, 10, 20],
    ['width' as const, 10, 1],
    ['height' as const, 1, 20],
  ])('with setAttributes %s, the size is %d by %d', (setAttributes, width, height) => {
    const dimensions = { width: 10, height: 20 }
    const change = {
      type: 'dimensions' as const,
      id: 'a',
      dimensions,
      ...(setAttributes === undefined ? {} : { setAttributes }),
    }
    expect(applyNodeChanges([node], [change])).toEqual([
      { ...node, measured: dimensions, width, height },
    ])
    expect(applyNodeChanges([node], [{ type: 'dimensions', id: 'a' }])[0]).toBe(node)
  })
})

it('fromJsonCanvas refuses a node that is null', () => {
  const file = { nodes: [null] }
  expect(() => fromJsonCanvas(records(new MemoryMap()), file)).toThrow('Canvas: node 0.')
})
