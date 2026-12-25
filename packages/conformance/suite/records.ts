// The record convergence suite (FR-2, FR-3, NFR-1). Each engine test file runs it with its own
// Dovetail engine. The suite uses only the public `DocHandle` API.
import { afterEach, describe, expect, it } from 'vitest'
import fc from 'fast-check'
import { records } from '@inlay-ts/core'
import type { Records } from '@inlay-ts/core'
import { board } from '@inlay-ts/lattice'
import { sync } from '../src/index.ts'
import type { DocEngine, DocHandle } from '@dovetail-ts/crdt'

const NAME = 'records:test'

/** Runs the record tests on the documents of `engine`. */
export function recordsSuite(engine: () => DocEngine): void {
  const open: DocHandle[] = []

  afterEach(() => {
    for (const handle of open.splice(0)) handle.destroy()
  })

  function make(): DocHandle {
    const handle = engine().create()
    open.push(handle)
    return handle
  }

  /** A second peer of `a`: it starts from the snapshot of `a`, so both share the root types. */
  function peer(a: DocHandle): DocHandle {
    const handle = engine().load(a.snapshot())
    open.push(handle)
    return handle
  }

  const list = (handle: DocHandle): Records => records(handle.map(NAME))

  /** A document with the records `names`, in that order under the root, and a peer of it. */
  function twoPeers(...names: string[]): [DocHandle, DocHandle] {
    const a = make()
    for (const id of names) list(a).put({ id })
    return [a, peer(a)]
  }

  const ids = (handle: DocHandle, parent: string | null = null) =>
    list(handle)
      .children(parent)
      .map(record => record.id)

  describe('records', () => {
    it('put, move and remove records in order', () => {
      const items = list(make())
      items.put({ id: 'a', title: 'A' })
      items.put({ id: 'b' })
      items.put({ id: 'c' }, { after: 'a' })
      expect(items.children(null).map(r => r.id)).toEqual(['a', 'c', 'b'])
      expect(items.get('a')).toMatchObject({ id: 'a', title: 'A', parent: null })
      items.move('b', { before: 'a' })
      expect(items.children(null).map(r => r.id)).toEqual(['b', 'a', 'c'])
      items.move('c', { parent: 'a' })
      expect(items.children(null).map(r => r.id)).toEqual(['b', 'a'])
      expect(items.children('a').map(r => r.id)).toEqual(['c'])
      items.patch('a', { title: 'A2' })
      expect(items.get('a')).toMatchObject({ title: 'A2', rank: items.get('a')?.rank })
      items.remove('b')
      expect(items.get('b')).toBeUndefined()
      expect(() => items.move('b', {})).toThrow(/no record/)
      expect(() => items.put({ id: 'a' })).toThrow(/exists/)
    })

    it('tell the listeners about changes, with the origin', () => {
      const items = list(make())
      const seen: [string[], unknown][] = []
      const stop = items.onChange((changed, origin) => seen.push([changed, origin]))
      items.put({ id: 'a' }, {}, 'me')
      stop()
      items.put({ id: 'b' })
      expect(seen).toEqual([[['a'], 'me']])
    })

    it('ignore map values that are not records', () => {
      const handle = make()
      handle.map(NAME).set('x', 'not a record')
      handle.map(NAME).set('y', { id: 'z', rank: 'V', parent: null })
      expect(ids(handle)).toEqual([])
    })

    it('keep one whole value when two offline peers write one key', () => {
      const a = make()
      a.map('m').set('k', { id: 'k', rank: 'V', tags: ['x'] })
      const b = peer(a)
      a.map('m').set('k', { id: 'k', rank: 'a', tags: ['a'] })
      b.map('m').set('k', { id: 'k', rank: 'b', tags: ['b'] })
      sync(a, b)
      const value = a.map('m').get('k')
      expect(b.map('m').get('k')).toEqual(value)
      expect([
        { id: 'k', rank: 'a', tags: ['a'] },
        { id: 'k', rank: 'b', tags: ['b'] },
      ]).toContainEqual(value)
    })

    it('keep a field write and a parallel move of the record (ADR 0013)', () => {
      const [a, b] = twoPeers('x', 'y')
      list(a).move('x', { after: 'y' })
      list(b).setField('x', 'title', 'X2')
      sync(a, b)
      for (const handle of [a, b]) {
        expect(ids(handle)).toEqual(['y', 'x'])
        expect(list(handle).get('x')).toMatchObject({ title: 'X2' })
      }
    })

    it('keep two parallel field writes of two fields of one record (ADR 0013)', () => {
      const [a, b] = twoPeers('x')
      list(a).setField('x', 'title', 'X2')
      list(b).setField('x', 'tags', ['b'])
      list(b).setField('x', 'due', undefined)
      sync(a, b)
      for (const handle of [a, b])
        expect(list(handle).get('x')).toMatchObject({ title: 'X2', tags: ['b'] })
    })

    it('show in an open Records the field writes and deletes that a sync merges (ADR 0013)', () => {
      const [a, b] = twoPeers('x')
      const mine = list(a)
      const theirs = list(b)
      // The first read builds the index of field keys of `mine`.
      expect(mine.get('x')).not.toHaveProperty('title')
      theirs.setField('x', 'title', 'X2')
      sync(a, b)
      expect(mine.get('x')).toMatchObject({ title: 'X2' })
      theirs.remove('x')
      theirs.put({ id: 'x', title: 'New' })
      sync(a, b)
      expect(mine.get('x')).toMatchObject({ title: 'New' })
      mine.setField('x', 'title', 'Mine')
      sync(a, b)
      expect(theirs.get('x')).toMatchObject({ title: 'Mine' })
    })

    it('keep a card field write and a parallel move to a different lane (ADR 0013)', async () => {
      const a = make()
      const cards = (handle: DocHandle) => board(handle.map('records:board'), { lane: 'status' })
      cards(a).add({ id: 'c', title: 'C', status: 'todo', tags: ['x'] })
      cards(a).add({ id: 'd', title: 'D', status: 'doing' })
      const b = peer(a)
      await cards(a).move({ id: 'c' }, 'doing', 1, 'todo')
      cards(b).setField('c', 'title', 'C2')
      cards(b).setField('c', 'tags', ['x', 'y'])
      sync(a, b)
      for (const handle of [a, b]) {
        const items = cards(handle).items()
        expect(items.map(card => [card.id, card['status']])).toEqual([
          ['d', 'doing'],
          ['c', 'doing'],
        ])
        expect(items[1]).toMatchObject({ title: 'C2', tags: ['x', 'y'] })
      }
    })

    it('give each of 10,000 moves to the place just after the first a distinct rank (FR-2)', () => {
      const handle = make()
      const items = list(handle)
      const first = items.put({ id: 'first' })
      const last = items.put({ id: 'last' })
      items.put({ id: 'm' })
      items.put({ id: 'n' })
      const seen = new Set<string>()
      for (let move = 0; move < 10_000; move++) {
        const { rank } = items.move(move % 2 ? 'n' : 'm', { after: 'first' })
        expect(rank > first.rank && rank < last.rank).toBe(true)
        expect(seen.has(rank)).toBe(false)
        seen.add(rank)
      }
      expect(ids(handle)).toEqual(['first', 'n', 'm', 'last'])
      // Automerge keeps each string as a CRDT text, so 10,000 writes of a long rank take
      // approximately 10 seconds on an idle computer, and more on a busy one.
    }, 300_000)

    it('give one order when two peers move to the same place offline (FR-2)', () => {
      const [a, b] = twoPeers('x', 'y')
      list(a).put({ id: 'p' }, { after: 'x' })
      list(b).put({ id: 'q' }, { after: 'x' })
      sync(a, b)
      expect(ids(a)).toEqual(ids(b))
      expect(ids(a).slice(1, 3).sort()).toEqual(['p', 'q'])
    })

    it('show a record under the root when a peer deletes its parent (FR-3)', () => {
      const [a, b] = twoPeers('p', 'c')
      list(a).remove('p')
      list(b).move('c', { parent: 'p' })
      sync(a, b)
      expect(ids(a)).toEqual(['c'])
      expect(ids(b)).toEqual(['c'])
    })

    it('break a loop of two concurrent moves at the smallest id (FR-3)', () => {
      const [a, b] = twoPeers('a', 'b')
      list(a).move('a', { parent: 'b' })
      list(b).move('b', { parent: 'a' })
      sync(a, b)
      for (const handle of [a, b]) {
        expect(ids(handle)).toEqual(['a'])
        expect(ids(handle, 'a')).toEqual(['b'])
        expect(list(handle).parentOf('a')).toBeNull()
      }
    })

    it('converge after random moves, edits and deletes on 2 to 5 peers (NFR-1)', () => {
      fc.assert(
        fc.property(
          fc.integer({ min: 2, max: 5 }),
          fc.array(step, { maxLength: 20 }),
          (n, steps) => {
            const [first] = twoPeers('n0', 'n1', 'n2')
            const peers = [first, ...Array.from({ length: n - 1 }, () => peer(first))]
            steps.forEach((action, index) => run(peers, action, index))
            for (const a of peers) for (const b of peers) if (a !== b) sync(a, b)
            const expected = shape(peers[0]!)
            const count = JSON.stringify(expected).match(/"n/g)?.length ?? 0
            expect(count).toBe(list(peers[0]!).all().length)
            for (const handle of peers) expect(shape(handle)).toEqual(expected)
            for (const handle of open.splice(0)) handle.destroy()
          },
        ),
        { numRuns: 100 },
      )
    }, 300_000)
  })

  /** The tree that a client shows, with the `step` field of each record. */
  function shape(handle: DocHandle): unknown[] {
    const items = list(handle)
    const tree = (parent: string | null): unknown[] =>
      items.children(parent).map(record => [record.id, record.step, record.note, tree(record.id)])
    return tree(null)
  }

  /** Runs one random step on one peer. The numbers pick a peer and records, modulo the count. */
  function run(peers: DocHandle[], action: Step, index: number): void {
    const handle = peers[action.peer % peers.length]!
    write(list(handle), action, index)
    if (action.sync === null) return
    const other = peers[action.sync % peers.length]!
    if (other !== handle) sync(handle, other)
  }
}

/** Moves the record `id` under `next` or before it. To itself is a move to the end of the root. */
function moveTo(items: Records, id: string, to: { next: string | undefined; under: boolean }) {
  const next = to.next === id ? undefined : to.next
  items.move(id, to.under && next !== undefined ? { parent: next } : { before: next })
}

/** Runs the write of one random step. With no record, each step adds one. */
function write(items: Records, action: Step, index: number): void {
  const live = items.all().map(record => record.id)
  const target = live[action.a % live.length]
  if (action.kind === 'put' || target === undefined) {
    items.put({ id: `n-${index}` }, { after: target })
    return
  }
  switch (action.kind) {
    case 'move':
      moveTo(items, target, { next: live[action.b % live.length], under: action.under })
      return
    case 'patch':
      items.patch(target, { step: index })
      return
    case 'field':
      items.setField(target, action.under ? 'step' : 'note', index)
      return
    case 'remove':
      items.remove(target)
  }
}

interface Step {
  kind: 'put' | 'move' | 'patch' | 'field' | 'remove'
  peer: number
  a: number
  b: number
  under: boolean
  /** The peer to sync with after the step, or null. */
  sync: number | null
}

const step: fc.Arbitrary<Step> = fc.record({
  kind: fc.constantFrom(
    'put',
    'put',
    'put',
    'move',
    'move',
    'move',
    'move',
    'patch',
    'field',
    'remove',
  ),
  peer: fc.nat(),
  a: fc.nat(),
  b: fc.nat(),
  under: fc.boolean(),
  sync: fc.oneof({ weight: 4, arbitrary: fc.constant(null) }, { weight: 1, arbitrary: fc.nat() }),
})
