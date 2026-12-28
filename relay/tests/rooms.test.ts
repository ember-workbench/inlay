import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import type { PgQueryable, PgRow } from '@dovetail-ts/server/postgres'
import { MemoryDocPersistence } from '@dovetail-ts/server'
import { DOC, ROOM, Rooms } from '../src/rooms.ts'
import { yjsEngine } from '@dovetail-ts/crdt-yjs'
import { LimitedDocs } from '../src/docs.ts'
import { roomMark } from '../src/log.ts'
import { Merger, REST_MS } from '../src/merge.ts'
import { HOUR, clock, database, storeUpdate, updates } from './helpers.ts'

describe('room names', () => {
  it('accepts only inlay-demo: and 8 to 64 lower-case letters, digits and hyphens', () => {
    for (const room of [
      'inlay-demo:abcd1234',
      'inlay-demo:' + 'a'.repeat(64),
      'inlay-demo:a1-b2-c3-d4',
    ]) {
      assert.ok(ROOM.test(room), room)
    }
    for (const room of [
      'inlay-demo:abc',
      'inlay-demo:' + 'a'.repeat(65),
      'inlay-demo:ABCD1234',
      'inlay-demo:abcd_1234',
      'other:abcd1234',
      ' inlay-demo:abcd1234',
      'inlay-demo:abcd1234\n',
      'dovetail:user:abcd1234',
    ]) {
      assert.equal(ROOM.test(room), false, room)
    }
  })

  it('accepts short lower-case document names only', () => {
    assert.ok(DOC.test('board-yjs'))
    for (const doc of ['', 'a/b', '../x', 'A', 'x'.repeat(41)])
      assert.equal(DOC.test(doc), false, doc)
  })
})

describe('Rooms', () => {
  it('allows a room for 24 hours after its first join, then refuses it and purges it', async () => {
    const db = await database()
    const time = clock()
    const rooms = new Rooms(db, time.now)
    const room = 'inlay-demo:abcd1234'
    assert.equal(await rooms.allow(room), true)
    await storeUpdate(db, room, 'board-yjs')
    time.advance(23 * HOUR)
    assert.equal(await rooms.allow(room), true)
    time.advance(HOUR)
    assert.equal(await rooms.allow(room), false)
    assert.equal(await updates(db, room), 0)
    // A second relay instance, with no memory of the room, refuses it too.
    assert.equal(await new Rooms(db, time.now).allow(room), false)
  })

  it('refuses a name that does not match, and writes nothing for it', async () => {
    const db = await database()
    const rooms = new Rooms(db)
    assert.equal(await rooms.allow('inlay-demo:x'), false)
    const { rows } = await db.query('select * from inlay_relay_rooms')
    assert.deepEqual(rows, [])
  })

  it('reads the database once for each room, not once for each write', async () => {
    const db = await database()
    let queries = 0
    const counted: PgQueryable = {
      query: <R extends PgRow>(text: string, params?: unknown[]) => {
        queries++
        return db.query<R>(text, params)
      },
    }
    const time = clock()
    const rooms = new Rooms(counted, time.now)
    for (let i = 0; i < 50; i++) await rooms.allow('inlay-demo:abcd1234')
    assert.equal(queries, 1)
    // The time limit applies also to a room in memory.
    time.advance(24 * HOUR)
    assert.equal(await rooms.allow('inlay-demo:abcd1234'), false)
  })

  it('purges the documents of each room older than 24 hours, and not of the others', async () => {
    const db = await database()
    const time = clock()
    const rooms = new Rooms(db, time.now)
    await rooms.allow('inlay-demo:old-room')
    await storeUpdate(db, 'inlay-demo:old-room', 'poll-yjs')
    time.advance(12 * HOUR)
    await rooms.allow('inlay-demo:new-room')
    await storeUpdate(db, 'inlay-demo:new-room', 'poll-yjs')
    time.advance(12 * HOUR)
    assert.equal(await rooms.purgeOld(), 1)
    assert.equal(await updates(db, 'inlay-demo:old-room'), 0)
    assert.equal(await updates(db, 'inlay-demo:new-room'), 1)
  })

  it('refuses a new room when the rooms of the last 24 hours reach the limit', async () => {
    const db = await database()
    const time = clock()
    const rooms = new Rooms(db, time.now, { maxRooms: 2 })
    assert.equal(await rooms.allow('inlay-demo:room-one'), true)
    assert.equal(await rooms.allow('inlay-demo:room-two'), true)
    assert.equal(await rooms.allow('inlay-demo:room-three'), false)
    // A second instance counts in the database too.
    assert.equal(
      await new Rooms(db, time.now, { maxRooms: 2 }).allow('inlay-demo:room-four'),
      false,
    )
    // A room that is there stays open.
    assert.equal(await new Rooms(db, time.now, { maxRooms: 2 }).allow('inlay-demo:room-one'), true)
    // After 24 hours, the old rooms do not count.
    time.advance(24 * HOUR)
    assert.equal(await rooms.allow('inlay-demo:room-five'), true)
  })

  it('the purge deletes the rows of the rooms older than 48 hours', async () => {
    const db = await database()
    const time = clock()
    const rooms = new Rooms(db, time.now)
    await rooms.allow('inlay-demo:old-room')
    time.advance(48 * HOUR)
    await rooms.purgeOld()
    const { rows } = await db.query('select room from inlay_relay_rooms')
    assert.deepEqual(rows, [])
  })

  it('forgets a room in memory when its last member goes', async () => {
    const db = await database()
    const rooms = new Rooms(db)
    await rooms.allow('inlay-demo:abcd1234')
    rooms.enter('inlay-demo:abcd1234')
    rooms.enter('inlay-demo:abcd1234')
    rooms.leave('inlay-demo:abcd1234')
    assert.equal(rooms.size, 1)
    rooms.leave('inlay-demo:abcd1234')
    assert.equal(rooms.size, 0)
  })
})

describe('LimitedDocs', () => {
  it('counts the documents of a room in the database, also the documents of a second instance', async () => {
    const db = await database()
    const store = new MemoryDocPersistence()
    const one = new LimitedDocs(store, db, 4)
    const two = new LimitedDocs(store, db, 4)
    const room = 'inlay-demo:abcd1234'
    for (const doc of ['a', 'b']) {
      await one.append(room, doc, 'AAAA')
      await storeUpdate(db, room, doc)
    }
    for (const doc of ['c', 'd']) {
      await two.append(room, doc, 'AAAA')
      await storeUpdate(db, room, doc)
    }
    await assert.rejects(one.append(room, 'e', 'AAAA'))
    await one.append(room, 'a', 'AAAA')
  })

  it('forgets the documents of a room in memory', async () => {
    const db = await database()
    const docs = new LimitedDocs(new MemoryDocPersistence(), db, 4)
    await docs.append('inlay-demo:abcd1234', 'a', 'AAAA')
    assert.equal(docs.size, 1)
    docs.forget('inlay-demo:abcd1234')
    assert.equal(docs.size, 0)
  })
})

describe('LimitedDocs.load', () => {
  const room = 'inlay-demo:abcd1234'
  const text = (bytes: Uint8Array) => Buffer.from(bytes).toString('base64')

  /** The updates of a Yjs document: one for each of `count` changes. */
  function changes(count: number): string[] {
    const handle = yjsEngine().create()
    const stored: string[] = []
    handle.onUpdate(update => stored.push(text(update)))
    for (let n = 0; n < count; n++) handle.map('notes').set(`n${n % 10}`, n)
    handle.destroy()
    return stored
  }

  async function stored(doc: string, updates: string[]) {
    const store = new MemoryDocPersistence()
    for (const update of updates) await store.append(room, doc, update)
    return new LimitedDocs(store, await database(), 4)
  }

  it('gives a document with many updates as one update, with the same content', async () => {
    const all = changes(200)
    const loaded = await (await stored('d-notes', all)).load(room, 'd-notes')
    assert.equal(loaded.length, 1)
    assert.ok(loaded[0]!.length < all.join('').length / 2, 'the old values are not sent')
    const handle = yjsEngine().create()
    handle.applyUpdate(Buffer.from(loaded[0]!, 'base64'))
    assert.equal(handle.map('notes').get('n9'), 199)
    assert.equal([...handle.map('notes').entries()].length, 10)
    handle.destroy()
  })

  it('keeps an update that waits for an older one', async () => {
    const all = changes(3)
    const loaded = await (await stored('d-notes', [all[0]!, all[2]!])).load(room, 'd-notes')
    const handle = yjsEngine().create()
    for (const update of [...loaded, all[1]!]) handle.applyUpdate(Buffer.from(update, 'base64'))
    assert.equal(handle.map('notes').get('n2'), 2)
    handle.destroy()
  })

  it('gives each update as it is when one of them is not Yjs', async () => {
    const all = [...changes(2), text(new TextEncoder().encode('loro and not Yjs'))]
    assert.deepEqual(await (await stored('d-notes', all)).load(room, 'd-notes'), all)
  })

  /** Loads `updates`, and counts how often the event loop runs in that time. */
  async function loadAndCount(updates: string[]) {
    const docs = await stored('d-notes', updates)
    const errors: unknown[] = []
    docs.onError = error => errors.push(error)
    let ticks = 0
    const timer = setInterval(() => ticks++, 10)
    const loaded = await docs.load(room, 'd-notes')
    clearInterval(timer)
    return { docs, loaded, ticks, errors }
  }

  it('does not stop the other rooms for a document that is slow to merge', async t => {
    // Two clients write each item at the start. When the client with the lower id comes first, the
    // work grows with the square of the list.
    const handles = [1, 2].map(() => yjsEngine().create())
    handles.sort((a, b) => Number(a.awareness.clientId) - Number(b.awareness.clientId))
    const updates = handles.map(handle => {
      for (let n = 0; n < 20_000; n++) handle.list('t').insert(0, [n])
      const update = text(handle.encodeUpdate())
      handle.destroy()
      return update
    })
    const { docs, loaded, ticks, errors } = await loadAndCount(updates)
    assert.deepEqual(loaded, updates)
    assert.ok(ticks > 10, `the event loop ran ${ticks} times`)
    assert.match(String(errors[0]), new RegExp(`room ${roomMark(room)} did not merge`))
    // The relay rests: no document merges, also when the room is empty for a moment.
    docs.forget(room)
    for (const update of changes(5)) await docs.store.append(room, 'd-other', update)
    assert.deepEqual(await docs.load(room, 'd-notes'), updates)
    assert.equal((await docs.load(room, 'd-other')).length, 5)
    assert.equal(errors.length, 1)
    t.mock.timers.enable({ apis: ['Date'], now: Date.now() + REST_MS })
    assert.equal((await docs.load(room, 'd-other')).length, 1)
  })

  it('does not try a document again that did not merge', async t => {
    const all = [...changes(2), text(new TextEncoder().encode('loro and not Yjs'))]
    const merge = t.mock.method(Merger.prototype, 'merge')
    const docs = await stored('d-notes', all)
    for (let n = 0; n < 2; n++) assert.deepEqual(await docs.load(room, 'd-notes'), all)
    assert.equal(merge.mock.callCount(), 1)
  })

  /** One client that says that it has `count` structs, and that has the bytes `structs`. */
  function client(count: number, structs: number[] = []): string {
    const length: number[] = []
    let rest = count
    for (; rest > 127; rest = Math.floor(rest / 128)) length.push((rest % 128) | 128)
    length.push(rest)
    return text(Uint8Array.from([1, ...length, 1, 0, ...structs]))
  }

  it('gives each update as it is when one of them asks for too much memory', async () => {
    const all = [...changes(2), client(200_000_000)]
    assert.deepEqual((await loadAndCount(all)).loaded, all)
  })

  it('goes on when the heap of the merge is full', async () => {
    // Many documents in a document. In a thread of the relay, this stopped the full process.
    const inner = Array.from({ length: 40_000 }, () => [9, 1, 1, 97, 1, 48, 118, 0]).flat()
    const all = [client(40_000, [...inner, 0]), client(24_000_000)]
    const { loaded, errors } = await loadAndCount(all)
    assert.deepEqual(loaded, all)
    assert.equal(errors.length, 1)
  })

  it('gives each update as it is when the merged one is too large for a client', async () => {
    const handle = yjsEngine().create()
    const all: string[] = []
    handle.onUpdate(update => all.push(text(update)))
    handle.text('t').insert(0, 'a'.repeat(1024))
    for (let n = 0; n < 12; n++) handle.map('files').set(`f${n}`, 'x'.repeat(90_000))
    handle.destroy()
    assert.deepEqual((await loadAndCount(all)).loaded, all)
  })

  it('does not touch the updates of a Loro document', async () => {
    const all = changes(3)
    assert.deepEqual(await (await stored('board-loro', all)).load(room, 'board-loro'), all)
  })
})

describe('a room that gets a share code while a member is in it', () => {
  it('stays open until the end of the code, and keeps its documents', async () => {
    const db = await database()
    const time = clock()
    const rooms = new Rooms(db, time.now)
    const room = 'inlay-demo:abcd1234'
    assert.equal(await rooms.allow(room), true)
    rooms.enter(room)
    await storeUpdate(db, room, 'meeting')
    // `Codes.create` writes the end, on this instance or on a different one.
    await db.query('update inlay_relay_rooms set keep_until = $1 where room = $2', [
      new Date(time.now() + 72 * HOUR).toISOString(),
      room,
    ])
    time.advance(24 * HOUR)
    assert.equal(await rooms.allow(room), true)
    assert.equal(await updates(db, room), 1)
    time.advance(48 * HOUR)
    assert.equal(await rooms.allow(room), false)
    assert.equal(await updates(db, room), 0)
  })
})
