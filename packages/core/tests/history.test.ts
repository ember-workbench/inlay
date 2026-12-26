import { describe, expect, it } from 'vitest'
import { MemoryMap, RecordHistory } from '@inlay-ts/core'

/** A clock that a test moves. */
function clock() {
  let time = 0
  return { now: () => time, tick: (ms: number) => (time += ms) }
}

describe('RecordHistory', () => {
  it('takes back a write, and does it again', () => {
    const map = new MemoryMap({ a: 1 })
    const history = new RecordHistory(map)
    expect(history.canUndo).toBe(false)
    expect(history.undo()).toBe(false)

    history.map.set('a', 2)
    expect(history.canUndo).toBe(true)
    expect(history.undo()).toBe(true)
    expect(map.get('a')).toBe(1)
    expect(history.canUndo).toBe(false)

    expect(history.canRedo).toBe(true)
    expect(history.redo()).toBe(true)
    expect(map.get('a')).toBe(2)
    expect(history.redo()).toBe(false)
  })

  it('removes a new key, and gives a deleted key back', () => {
    const map = new MemoryMap({ old: { title: 'Old' } })
    const history = new RecordHistory(map)
    history.map.set('new', 1)
    history.map.delete('old')
    history.undo()
    expect(map.get('old')).toEqual({ title: 'Old' })
    history.undo()
    expect(map.get('new')).toBeUndefined()
  })

  it('takes back all the writes of one step together', () => {
    const map = new MemoryMap({ a: 1, b: 1 })
    const history = new RecordHistory(map)
    const result = history.step(() => {
      history.map.set('a', 2)
      history.map.delete('b')
      return 'done'
    })
    expect(result).toBe('done')
    history.undo()
    expect(map.entries()).toEqual([
      ['a', 1],
      ['b', 1],
    ])
    expect(history.canUndo).toBe(false)
  })

  it('keeps a step inside a step as one step, and an empty step adds nothing', () => {
    const map = new MemoryMap()
    const history = new RecordHistory(map)
    history.step(() => {
      history.map.set('a', 1)
      history.step(() => history.map.set('b', 1))
    })
    history.step(() => undefined)
    history.undo()
    expect(map.entries()).toEqual([])
    expect(history.canUndo).toBe(false)
  })

  it('adds writes to the last step: a new item and its first text are one step', () => {
    const map = new MemoryMap()
    const history = new RecordHistory(map)
    history.step(() => history.map.set('item', ''))
    history.more(() => history.map.set('title', 'M'))
    history.more(() => history.map.set('title', 'Milk'))
    history.undo()
    expect(map.entries()).toEqual([])
    history.redo()
    expect(map.get('title')).toBe('Milk')
    // After an undo, and with no step, it is a step of its own.
    history.undo()
    history.more(() => history.map.set('b', 1))
    expect(history.canRedo).toBe(false)
    history.undo()
    expect(map.entries()).toEqual([])
  })

  it('makes one step of the writes of one key in a short time: a person types', () => {
    const time = clock()
    const map = new MemoryMap({ title: '' })
    const history = new RecordHistory(map, { now: time.now })
    for (const text of ['C', 'Ca', 'Car']) {
      history.map.set('title', text)
      time.tick(200)
    }
    time.tick(2000)
    history.map.set('title', 'Card')
    history.undo()
    expect(map.get('title')).toBe('Car')
    history.undo()
    expect(map.get('title')).toBe('')
  })

  it('does not join a write to a step, and does not join a write after an undo', () => {
    const map = new MemoryMap({ a: 0 })
    const history = new RecordHistory(map, { now: () => 0 })
    history.step(() => history.map.set('a', 1))
    history.map.set('a', 2)
    history.undo()
    expect(map.get('a')).toBe(1)
    history.map.set('a', 3)
    history.undo()
    expect(map.get('a')).toBe(1)
  })

  it('has no redo after a new write', () => {
    const map = new MemoryMap({ a: 1 })
    const history = new RecordHistory(map)
    history.map.set('a', 2)
    history.undo()
    history.map.set('b', 1)
    expect(history.canRedo).toBe(false)
  })

  it('a write with no change adds no step', () => {
    const map = new MemoryMap({ a: { x: [1, null], y: 'z' } })
    const history = new RecordHistory(map)
    history.map.set('a', { y: 'z', x: [1, null] })
    history.map.delete('nothing')
    expect(history.canUndo).toBe(false)
  })

  it('tells its listeners when undo or redo can change', () => {
    const history = new RecordHistory(new MemoryMap())
    const seen: [string, boolean][] = []
    const stop = history.onChange(change => seen.push([change, history.canUndo]))
    history.map.set('a', 1)
    history.map.set('a', 2)
    history.undo()
    history.redo()
    stop()
    history.map.set('a', 3)
    expect(seen).toEqual([
      ['step', true],
      ['write', true],
      ['undo', false],
      ['redo', true],
    ])
  })

  it('keeps the last steps, up to the limit', () => {
    const map = new MemoryMap()
    const history = new RecordHistory(map, { limit: 2 })
    for (const key of ['a', 'b', 'c']) history.map.set(key, 1)
    while (history.undo());
    expect(map.entries()).toEqual([['a', 1]])
  })

  it('gives the origin of a write to the map', () => {
    const map = new MemoryMap()
    const history = new RecordHistory(map, { origin: 'ana' })
    const origins: unknown[] = []
    map.onChange((_keys, origin) => origins.push(origin))
    history.map.set('a', 1)
    history.map.set('b', 1, 'own')
    history.undo()
    expect(origins).toEqual(['ana', 'own', 'ana'])
  })
})
