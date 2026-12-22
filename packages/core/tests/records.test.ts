import { describe, expect, it } from 'vitest'
import { fieldKey, fieldKeyParts, isRank, MemoryMap, records } from '../src/index.ts'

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
