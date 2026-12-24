import { describe, expect, it } from 'vitest'
import { MemoryAwareness, MemoryMap, records } from '@inlay-ts/core'
import { splineSync } from '../src/index.ts'

const node = { element: 'node', position: { x: 0, y: 0 }, data: {} }

describe('the selection of an element that goes away', () => {
  /** A whiteboard with the selected nodes `n1` and `n2`. */
  function setup() {
    const board = records(new MemoryMap())
    board.put({ id: 'n1', ...node })
    board.put({ id: 'n2', ...node })
    const ana = new MemoryAwareness({ id: 'ana', name: 'Ana', color: '#1d4ed8' })
    const sync = splineSync(board, { awareness: ana })
    sync.onNodesChange([
      { type: 'select', id: 'n1', selected: true },
      { type: 'select', id: 'n2', selected: true },
    ])
    let writes = 0
    ana.onChange(() => writes++)
    const selection = () => ana.getStates().get(ana.clientId)?.['selection']
    return { board, sync, selection, writes: () => writes }
  }

  it('leaves the presence when the person removes it', () => {
    const { sync, selection } = setup()
    sync.onNodesChange([{ type: 'remove', id: 'n1' }])
    expect(selection()).toEqual({ kind: 'whiteboard', ids: ['n2'] })
    sync.onNodesChange([{ type: 'remove', id: 'n2' }])
    expect(selection()).toBeNull()
  })

  it('leaves the presence when a peer removes it, or makes it not valid', () => {
    const { board, selection } = setup()
    board.remove('n1', 'ben')
    expect(selection()).toEqual({ kind: 'whiteboard', ids: ['n2'] })
    board.patch('n2', { data: 'text' }, 'ben')
    expect(selection()).toBeNull()
  })

  it('stays when a peer changes it, or removes an element that is not selected', () => {
    const { board, sync, selection, writes } = setup()
    board.put({ id: 'n3', ...node }, {}, 'ben')
    board.patch('n1', { position: { x: 5, y: 5 } }, 'ben')
    board.remove('n3', 'ben')
    sync.onNodesChange([{ type: 'remove', id: 'no' }])
    expect(selection()).toEqual({ kind: 'whiteboard', ids: ['n1', 'n2'] })
    expect(writes()).toBe(0)
  })
})
