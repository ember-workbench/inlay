// The archive of a meeting room (ADR 0009, D5): before the purge deletes the documents of a room,
// the relay saves the meeting and its documents, with the room id as the owner.
import type { AddressInfo } from 'node:net'
import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import type { PGlite } from '@electric-sql/pglite'
import { yjsEngine } from '@dovetail-ts/crdt-yjs'
import { createDoc, openDoc } from '@inlay-ts/core'
import { createStorage } from '@inlay-ts/storage'
import { PostgresTarget } from '@inlay-ts/storage/postgres'
import { RoomArchive, ownerOf } from '../src/archive.ts'
import { roomMark } from '../src/log.ts'
import { createRelay } from '../src/relay.ts'
import { ROOM_LIFETIME_MS, Rooms } from '../src/rooms.ts'
import { HOUR, clock, database, updates } from './helpers.ts'

const ROOM = 'inlay-demo:abcd1234'
const DAY = 24 * HOUR
const engine = yjsEngine()

/** Stores the whole state of `handle` as one update of the document `doc` of `room`. */
async function store(db: PGlite, room: string, doc: string, bytes: Uint8Array) {
  const body = Buffer.from(bytes).toString('base64')
  await db.query('insert into dovetail_docs (room, doc, bytes) values ($1, $2, $3)', [
    room,
    doc,
    body.length,
  ])
  await db.query('insert into dovetail_doc_updates (room, doc, body) values ($1, $2, $3)', [
    room,
    doc,
    body,
  ])
}

/** A room of the meet page: the document `meeting` with one board `d-board` open in it. */
async function meetingRoom(db: PGlite, room = ROOM, text = 'Ship it') {
  const meeting = engine.create()
  const model = createDoc(meeting, 'meeting')
  model.setup({ title: 'Weekly sync', tenant: 'meet', host: 'ana' })
  model.openDocument({ id: 'r1', doc: 'd-board', kind: 'board', title: 'Tasks' })
  const board = engine.create()
  createDoc(board, 'board').set('c1', { id: 'c1', rank: 'V', text })
  await store(db, room, 'meeting', meeting.encodeUpdate())
  await store(db, room, 'd-board', board.encodeUpdate())
  // A Yjs handle has an awareness timer: destroy it, or the test does not end.
  meeting.destroy()
  board.destroy()
}

function setup(options: { maxBytes?: number; maxRoomBytes?: number } = {}) {
  return database().then(db => {
    const time = clock()
    const logs: string[] = []
    const archive = new RoomArchive(db, {
      maxBytes: options.maxBytes ?? 200 * 1024 * 1024,
      ...(options.maxRoomBytes === undefined ? {} : { maxRoomBytes: options.maxRoomBytes }),
      retentionMs: 7 * DAY,
      log: line => logs.push(line),
      now: time.now,
    })
    const rooms = new Rooms(db, time.now, { archive })
    const storage = createStorage(new PostgresTarget(db))
    return archive.migrate().then(() => ({ db, time, logs, archive, rooms, storage }))
  })
}

/** Checks that a line of `logs` has the mark of `room`, and that no line has its name. */
function marked(logs: string[], room: string) {
  assert.ok(
    logs.some(line => line.includes(roomMark(room))),
    logs.join('\n'),
  )
  assert.ok(!logs.join('\n').includes(ownerOf(room)), logs.join('\n'))
}

describe('the owner of an archive', () => {
  it('is the id of the room, after inlay-demo:', () => {
    assert.equal(ownerOf('inlay-demo:abcd1234'), 'abcd1234')
    assert.equal(ownerOf('inlay-demo:' + 'a'.repeat(64)), 'a'.repeat(64))
  })
})

describe('the archive before the purge', () => {
  it('saves the meeting and its documents, then deletes the documents of the room', async () => {
    const { db, rooms, storage } = await setup()
    await rooms.allow(ROOM)
    await meetingRoom(db)
    await rooms.purge(ROOM)

    assert.equal(await updates(db, ROOM), 0)
    const owner = ownerOf(ROOM)
    const [folder] = await storage.list(owner)
    assert.equal(folder?.id, 'meeting-archive')
    assert.equal(folder?.name, 'Weekly sync')
    const entries = await storage.list(owner, 'meeting-archive')
    assert.deepEqual(entries.map(entry => entry.id).sort(), ['d-board', 'meeting'])
    const board = engine.create()
    await storage.load(owner, 'd-board', board)
    assert.deepEqual(openDoc(board, 'board').get('c1'), { id: 'c1', rank: 'V', text: 'Ship it' })
    board.destroy()
  })

  it('saves nothing for a room with no meeting', async () => {
    const { db, rooms, storage } = await setup()
    await rooms.allow(ROOM)
    const board = engine.create()
    await store(db, ROOM, 'board-yjs', board.encodeUpdate())
    board.destroy()
    await rooms.purge(ROOM)
    assert.equal(await updates(db, ROOM), 0)
    assert.deepEqual(await storage.list(ownerOf(ROOM)), [])
  })

  it('skips a document over the limit of the room, and logs it', async () => {
    const { db, rooms, storage, logs } = await setup({ maxRoomBytes: 600 })
    await rooms.allow(ROOM)
    await meetingRoom(db, ROOM, 'x'.repeat(2000))
    await rooms.purge(ROOM)
    const entries = await storage.list(ownerOf(ROOM), 'meeting-archive')
    assert.deepEqual(
      entries.map(entry => entry.id),
      ['meeting'],
    )
    assert.ok(
      logs.some(line => line.includes('d-board')),
      logs.join('\n'),
    )
    marked(logs, ROOM)
  })

  it('archives nothing when all archives are at the limit, and still purges', async () => {
    const { db, rooms, storage, logs } = await setup({ maxBytes: 1 })
    await new PostgresTarget(db).put('other/e/x/meta.json', new Uint8Array(10))
    await rooms.allow(ROOM)
    await meetingRoom(db)
    await rooms.purge(ROOM)
    assert.equal(await updates(db, ROOM), 0)
    assert.deepEqual(await storage.list(ownerOf(ROOM)), [])
    assert.ok(
      logs.some(line => line.includes('limit')),
      logs.join('\n'),
    )
    marked(logs, ROOM)
  })

  it('purges a meeting document that is not a Yjs meeting, keeps nothing, and logs it', async () => {
    const { db, rooms, storage, logs } = await setup()
    // A client writes these bytes: a garbage update, and a Yjs board named `meeting`.
    const board = engine.create()
    createDoc(board, 'board')
    const cases = [
      ['inlay-demo:garbage1', Buffer.from('not a Yjs update')],
      ['inlay-demo:notmeeting', board.encodeUpdate()],
    ] as const
    board.destroy()
    for (const [room, bytes] of cases) {
      await rooms.allow(room)
      await store(db, room, 'meeting', bytes)
      await rooms.purge(room)
      assert.equal(await updates(db, room), 0, room)
      assert.deepEqual(await storage.list(ownerOf(room)), [], room)
      marked(logs, room)
    }
  })

  it('keeps the documents of the room when the storage fails, for the next purge', async () => {
    const { db, rooms, logs } = await setup()
    await rooms.allow(ROOM)
    await meetingRoom(db)
    await db.query('drop table inlay_storage_blobs')
    await rooms.purge(ROOM)
    assert.equal(await updates(db, ROOM), 2)
    marked(logs, ROOM)
  })
})

describe('the retention time', () => {
  it('keeps the archive and the room name for 7 days after the room ends, then deletes both', async () => {
    const { db, time, rooms, storage } = await setup()
    await rooms.allow(ROOM)
    await meetingRoom(db)
    // A room with the same first characters: its archive must stay.
    const LATER = 'inlay-demo:abcd12345'
    time.advance(HOUR)
    await rooms.allow(LATER)
    await meetingRoom(db, LATER)
    time.advance(ROOM_LIFETIME_MS)
    await rooms.purgeOld()
    const owner = ownerOf(ROOM)
    assert.equal((await storage.list(owner)).length, 1)

    time.advance(7 * DAY - 2 * HOUR)
    await rooms.purgeOld()
    assert.equal((await storage.list(owner)).length, 1)
    assert.equal(await rooms.allow(ROOM), false)

    time.advance(HOUR + HOUR / 2)
    await rooms.purgeOld()
    assert.deepEqual(await storage.list(owner), [])
    assert.equal((await storage.list(ownerOf(LATER))).length, 1)
    const { rows } = await db.query('select room from inlay_relay_rooms where room = $1', [ROOM])
    assert.equal(rows.length, 0)
  })
})

describe('the relay', () => {
  it('archives a meeting room in the cron purge when it has an archive', async () => {
    const { db, time, archive, storage } = await setup()
    const relay = await createRelay({ db, listener: db, cronSecret: 's', now: time.now, archive })
    try {
      await new Promise<void>(done => relay.http.listen(0, '127.0.0.1', done))
      const { port } = relay.http.address() as AddressInfo
      await new Rooms(db, time.now).allow(ROOM)
      await meetingRoom(db)
      time.advance(ROOM_LIFETIME_MS)
      const res = await fetch(`http://127.0.0.1:${port}/api/cron/purge`, {
        headers: { Authorization: 'Bearer s' },
      })
      assert.deepEqual(await res.json(), { purged: 1 })
      assert.equal((await storage.list(ownerOf(ROOM), 'meeting-archive')).length, 2)
    } finally {
      await relay.close()
    }
  })
})
