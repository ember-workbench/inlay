import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import type { PgQueryable, PgRow } from '@dovetail-ts/server/postgres'
import { MemoryDocPersistence } from '@dovetail-ts/server'
import { DOC, ROOM, Rooms } from '../src/rooms.ts'
import { LimitedDocs } from '../src/docs.ts'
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
