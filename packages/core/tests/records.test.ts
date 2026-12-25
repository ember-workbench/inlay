import { describe, expect, it } from 'vitest'
import { fieldKey, fieldKeyParts, isRank, MemoryMap, records } from '../src/index.ts'
import type { JsonValue } from '../src/index.ts'

describe('records', () => {
  it('ignores a remote record whose rank is not valid, so a later move works (review 6)', () => {
    const map = new MemoryMap({
      a: { id: 'a', rank: 'V', parent: null },
      bad0: { id: 'bad0', rank: 'a0', parent: null },
      empty: { id: 'empty', rank: '', parent: null },
      sign: { id: 'sign', rank: 'a-b', parent: null },
    })
    const items = records(map)
    expect(items.children(null).map(record => record.id)).toEqual(['a'])
    expect(items.get('bad0')).toBeUndefined()
    expect(() => items.put({ id: 'b' }, { after: 'a' })).not.toThrow()
    expect(items.children(null).map(record => record.id)).toEqual(['a', 'b'])
  })

  it('isRank accepts only the ranks that rankBetween can use', () => {
    expect(isRank('V')).toBe(true)
    expect(isRank('a01')).toBe(true)
    expect(isRank('a0')).toBe(false)
    expect(isRank('')).toBe(false)
    expect(isRank('a b')).toBe(false)
  })

  it('tree gives the children of each parent in one read, with the read rule', () => {
    let reads = 0
    const map = new MemoryMap()
    const entries = map.entries.bind(map)
    map.entries = () => {
      reads++
      return entries()
    }
    const items = records(map)
    items.put({ id: 'a' })
    items.put({ id: 'b' })
    items.put({ id: 'c' }, { parent: 'a' })
    map.set('orphan', { id: 'orphan', rank: 'z', parent: 'gone' })
    reads = 0
    const tree = items.tree()
    expect(reads).toBe(1)
    expect(tree.get(null)?.map(record => record.id)).toEqual(['a', 'b', 'orphan'])
    expect(tree.get('a')?.map(record => record.id)).toEqual(['c'])
  })
})

describe('parent loops', () => {
  const parentsOf = (pairs: Record<string, string | null>) => {
    const map = new MemoryMap()
    for (const [id, parent] of Object.entries(pairs)) map.set(id, { id, rank: 'V', parent })
    const items = records(map)
    return Object.fromEntries(Object.keys(pairs).map(id => [id, items.parentOf(id)]))
  }

  it('shows the record with the smallest id of a loop under the root', () => {
    expect(parentsOf({ c: 'b', b: 'a', a: 'c' })).toEqual({ c: 'b', b: 'a', a: null })
    expect(parentsOf({ a: 'a' })).toEqual({ a: null })
    // The record with the smallest id is not in the loop.
    expect(parentsOf({ a: 'c', b: 'd', c: 'd', d: 'b' })).toEqual({
      a: 'c',
      b: null,
      c: 'd',
      d: 'b',
    })
  })

  it('breaks each of two loops, and keeps the other parents', () => {
    expect(
      parentsOf({ a: 'b', b: 'a', c: 'd', d: 'c', e: 'd', f: null, g: 'f', h: 'gone' }),
    ).toEqual({ a: null, b: 'a', c: null, d: 'c', e: 'd', f: null, g: 'f', h: null })
  })

  it('reads a long chain of parents in a short time', () => {
    const pairs: Record<string, string | null> = {}
    for (let i = 0; i < 5000; i++) pairs[`r${i}`] = i === 4999 ? null : `r${i + 1}`
    const map = new MemoryMap()
    for (const [id, parent] of Object.entries(pairs)) map.set(id, { id, rank: 'V', parent })
    const start = performance.now()
    expect(records(map).tree().size).toBe(5000)
    expect(performance.now() - start).toBeLessThan(2000)
  })
})

describe('field writes', () => {
  it('setField writes one field in its own key, and get shows it on the record', () => {
    const map = new MemoryMap()
    const items = records(map)
    items.put({ id: 'a', title: 'A', tags: ['x'] })
    items.setField('a', 'title', 'A2')
    expect(map.get('a')).toMatchObject({ title: 'A' })
    expect(items.get('a')).toMatchObject({ id: 'a', title: 'A2', tags: ['x'] })
    expect(items.all()).toEqual([items.get('a')])
    expect(map.entries().map(([key]) => key)).toContain(fieldKey('a', 'title'))
  })

  it('setField with undefined removes the field from the record', () => {
    const items = records(new MemoryMap())
    items.put({ id: 'a', due: '2027-01-08' })
    items.setField('a', 'due', undefined)
    expect(items.get('a')).not.toHaveProperty('due')
    items.setField('a', 'due', '2027-02-01')
    expect(items.get('a')).toMatchObject({ due: '2027-02-01' })
  })

  it('keeps a field write when a peer writes the whole record before it merges', () => {
    // The peer read the record before the field write: it writes the old title in the record.
    const map = new MemoryMap()
    const items = records(map)
    items.put({ id: 'a', title: 'A' })
    items.put({ id: 'b' })
    const old = map.get('a')!
    items.setField('a', 'title', 'A2')
    map.set('a', { ...(old as object), rank: 'z' })
    expect(items.get('a')).toMatchObject({ title: 'A2', rank: 'z' })
  })

  it('move writes the rank and the parent, and keeps the field writes', () => {
    const items = records(new MemoryMap())
    items.put({ id: 'a', title: 'A' })
    items.put({ id: 'b' })
    items.setField('a', 'title', 'A2')
    items.move('a', { after: 'b' })
    expect(items.children(null).map(record => record.id)).toEqual(['b', 'a'])
    expect(items.get('a')).toMatchObject({ title: 'A2' })
  })

  it('a record that moves before or after itself keeps its place', () => {
    const items = records(new MemoryMap())
    for (const id of ['c', 'b', 'a']) items.put({ id })
    items.put({ id: 'd' }, { parent: 'a' })
    const order = () => items.children(null).map(record => record.id)
    for (const id of ['c', 'b', 'a']) {
      items.move(id, { after: id })
      expect(order(), `${id} after itself`).toEqual(['c', 'b', 'a'])
      items.move(id, { before: id })
      expect(order(), `${id} before itself`).toEqual(['c', 'b', 'a'])
    }
    items.move('d', { after: 'd' })
    expect(items.parentOf('d')).toBe('a')
  })

  it.each(['a', 'b', 'c', 'd'])(
    'keeps the place of %s when it moves to itself and peers gave each record one rank',
    id => {
      for (const place of [{ after: id }, { before: id }]) {
        const map = new MemoryMap()
        for (const each of ['a', 'b', 'c', 'd'])
          map.set(each, { id: each, rank: 'V', parent: 'gone' })
        const items = records(map)
        items.move(id, place)
        const order = items.children(null).map(record => record.id)
        expect(order, JSON.stringify(place)).toEqual(['a', 'b', 'c', 'd'])
      }
    },
  )

  it('puts a record before or after a record, also when peers gave two records one rank', () => {
    const map = new MemoryMap()
    for (const [id, rank] of [
      ['a', 'F'],
      ['b', 'V'],
      ['c', 'V'],
      ['d', 'k'],
    ] as const)
      map.set(id, { id, rank, parent: null })
    const items = records(map)
    const order = () => items.children(null).map(record => record.id)
    items.put({ id: 'x' }, { after: 'b' })
    expect(order()).toEqual(['a', 'b', 'c', 'x', 'd'])
    items.move('x', { before: 'b' })
    expect(order()).toEqual(['a', 'x', 'b', 'c', 'd'])
    items.move('x', { before: 'a' })
    expect(order()).toEqual(['x', 'a', 'b', 'c', 'd'])
    items.move('x', { after: 'a' })
    expect(order()).toEqual(['a', 'x', 'b', 'c', 'd'])
    items.move('x', {})
    expect(order()).toEqual(['a', 'b', 'c', 'd', 'x'])
  })

  it('patch writes a field that has a field write in the key of that field', () => {
    const items = records(new MemoryMap())
    items.put({ id: 'a', title: 'A', step: 1 })
    items.setField('a', 'title', 'A2')
    items.patch('a', { title: 'A3', step: 2 })
    expect(items.get('a')).toMatchObject({ title: 'A3', step: 2 })
  })

  it('remove deletes the field writes, so a new record with the same id does not get them', () => {
    const map = new MemoryMap()
    const items = records(map)
    items.put({ id: 'a', title: 'A' })
    items.setField('a', 'title', 'A2')
    items.remove('a')
    expect(map.entries()).toEqual([])
    items.put({ id: 'a', title: 'New' })
    expect(items.get('a')).toMatchObject({ title: 'New' })
  })

  it('put deletes the field writes of a record that a peer removed', () => {
    const map = new MemoryMap()
    const items = records(map)
    map.set(fieldKey('a', 'title'), { value: 'Old' })
    items.put({ id: 'a', title: 'New' })
    expect(items.get('a')).toMatchObject({ title: 'New' })
    expect(map.get(fieldKey('a', 'title'))).toBeUndefined()
  })

  it('a field write of a record that is not there shows nothing', () => {
    const map = new MemoryMap()
    map.set(fieldKey('gone', 'title'), { value: 'Old' })
    expect(records(map).all()).toEqual([])
  })

  it('setField does not write the id, the rank or the parent, or a record that is not there', () => {
    const items = records(new MemoryMap())
    items.put({ id: 'a' })
    for (const field of ['id', 'rank', 'parent'])
      expect(() => items.setField('a', field, 'x')).toThrow(/cannot write/)
    expect(() => items.setField('b', 'title', 'x')).toThrow(/no record/)
  })

  it('a field key does not collide with a record id or with the field key of a different record', () => {
    expect(fieldKey('a', 'b:c')).not.toEqual(fieldKey('a:b', 'c'))
    expect(fieldKeyParts(fieldKey('a"]', 'title'))).toEqual(['a"]', 'title'])
    expect(fieldKeyParts('a')).toBeUndefined()
    expect(fieldKeyParts('inlay:field:not json')).toBeUndefined()
  })

  it('onChange gives the id of the record for a field write', () => {
    const items = records(new MemoryMap())
    items.put({ id: 'a' })
    const seen: [string[], unknown][] = []
    items.onChange((ids, origin) => seen.push([ids, origin]))
    items.setField('a', 'title', 'A2', 'me')
    expect(seen).toEqual([[['a'], 'me']])
  })

  it('a field write that is not a field value is ignored', () => {
    const map = new MemoryMap()
    const items = records(map)
    items.put({ id: 'a', title: 'A' })
    map.set(fieldKey('a', 'title'), 'not a field value')
    expect(items.get('a')).toMatchObject({ title: 'A' })
  })
})

describe('the index of field keys', () => {
  /** A map that counts the reads of all its entries. */
  function counted(values: Record<string, JsonValue> = {}) {
    const map = new MemoryMap(values)
    const entries = map.entries.bind(map)
    const reads = { count: 0 }
    map.entries = () => {
      reads.count++
      return entries()
    }
    return { map, reads }
  }

  /** A map that counts its listeners that are not stopped. */
  function listened() {
    const map = new MemoryMap()
    const onChange = map.onChange.bind(map)
    const live = { count: 0 }
    map.onChange = listener => {
      live.count++
      const stop = onChange(listener)
      let stopped = false
      return () => {
        if (!stopped) live.count--
        stopped = true
        stop()
      }
    }
    return { map, live }
  }

  it('get, setField, patch and remove do not read all entries for each call, while a listener is on', () => {
    const values: Record<string, JsonValue> = {}
    for (let i = 0; i < 50; i++) values[`r${i}`] = { id: `r${i}`, rank: 'V', parent: null }
    const { map, reads } = counted(values)
    const items = records(map)
    items.onChange(() => {})
    for (let i = 0; i < 50; i++) items.get(`r${i}`)
    items.setField('r1', 'title', 'One')
    items.patch('r1', { title: 'Uno', note: 'n' })
    items.get('r1')
    items.remove('r2')
    // The listener builds the index. After it, no call reads all the entries.
    expect(reads.count).toBeLessThanOrEqual(1)
    expect(items.get('r1')).toMatchObject({ title: 'Uno', note: 'n' })
    expect(map.get(fieldKey('r1', 'title'))).toEqual({ value: 'Uno' })
  })

  it('follows a remote write and a remote delete of a field key', () => {
    const { map } = counted({ a: { id: 'a', rank: 'V', parent: null, title: 'A' } })
    const items = records(map)
    expect(items.get('a')).toMatchObject({ title: 'A' })
    // A peer writes the field key: the map merges it, and onChange gives the key.
    map.set(fieldKey('a', 'title'), { value: 'A2' }, 'remote')
    expect(items.get('a')).toMatchObject({ title: 'A2' })
    map.delete(fieldKey('a', 'title'), 'remote')
    expect(items.get('a')).toMatchObject({ title: 'A' })
  })

  it('keeps the other field writes of a record when a peer deletes one', () => {
    const map = new MemoryMap({ a: { id: 'a', rank: 'V', parent: null } })
    const items = records(map)
    items.onChange(() => {})
    items.setField('a', 'title', 'T')
    items.setField('a', 'note', 'N')
    map.delete(fieldKey('a', 'title'), 'remote')
    expect(items.get('a')).toEqual({ id: 'a', rank: 'V', parent: null, note: 'N' })
    map.delete(fieldKey('a', 'note'), 'remote')
    map.delete(fieldKey('a', 'note'), 'remote')
    map.delete('a', 'remote')
    items.put({ id: 'a' })
    expect(items.get('a')).toEqual({ id: 'a', rank: 'V', parent: null })
    items.patch('a', { note: 'N2' })
    expect(map.get(fieldKey('a', 'note'))).toBeUndefined()
  })

  it('is up to date in an onChange listener that reads the changed record', () => {
    const map = new MemoryMap({ a: { id: 'a', rank: 'V', parent: null, title: 'A' } })
    const items = records(map)
    const seen: (JsonValue | undefined)[] = []
    // The listener is added before the index is built.
    items.onChange(ids => seen.push(...ids.map(id => items.get(id)?.['title'])))
    map.set(fieldKey('a', 'title'), { value: 'A2' }, 'remote')
    expect(seen).toEqual(['A2'])
  })

  it('a Records with no listener leaves no listener on the map', () => {
    const { map, live } = listened()
    for (let i = 0; i < 100; i++) {
      const items = records(map)
      items.put({ id: `r${i}` })
      items.setField(`r${i}`, 'title', 'T')
      items.get(`r${i}`)
    }
    expect(live.count).toBe(0)
  })

  it('stops the index when the last listener stops, and reads the map again after it', () => {
    const { map, live } = listened()
    const items = records(map)
    const stopOne = items.onChange(() => {})
    const stopTwo = items.onChange(() => {})
    items.put({ id: 'a', title: 'A' })
    stopOne()
    stopOne()
    expect(live.count).toBe(1)
    stopTwo()
    expect(live.count).toBe(0)
    // With no index, a remote field write still shows.
    map.set(fieldKey('a', 'title'), { value: 'A2' }, 'remote')
    expect(items.get('a')).toMatchObject({ title: 'A2' })
  })

  it('a second Records on the same map sees the field writes of the first one', () => {
    const map = new MemoryMap()
    const one = records(map)
    const two = records(map)
    one.put({ id: 'a', title: 'A' })
    expect(two.get('a')).toMatchObject({ title: 'A' })
    one.setField('a', 'title', 'A2')
    expect(two.get('a')).toMatchObject({ title: 'A2' })
    one.remove('a')
    expect(two.get('a')).toBeUndefined()
    two.put({ id: 'a', title: 'New' })
    expect(one.get('a')).toMatchObject({ title: 'New' })
  })
})
