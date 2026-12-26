// The place of the meeting archives (ADR 0003): a bucket, with a list of its objects in Postgres.
import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { inspect } from 'node:util'
import type { PGlite } from '@electric-sql/pglite'
import { yjsEngine } from '@dovetail-ts/crdt-yjs'
import { createDoc } from '@inlay-ts/core'
import { MemoryTarget, createStorage } from '@inlay-ts/storage'
import type { BlobTarget } from '@inlay-ts/storage'
import { PostgresTarget } from '@inlay-ts/storage/postgres'
import { RoomArchive, ownerOf } from '../src/archive.ts'
import { bucketStore, postgresStore } from '../src/archive-store.ts'
import { forLog, roomMark } from '../src/log.ts'
import { ROOM_LIFETIME_MS, Rooms } from '../src/rooms.ts'
import { HOUR, clock, database, updates } from './helpers.ts'

const DAY = 24 * HOUR
const ROOM = 'inlay-demo:abcd1234'

/** The error of a bucket that refuses a delete. Its text and its cause have the key. */
const refused = (key: string) =>
  Object.assign(new Error(`no delete of ${key}`, { cause: new TypeError(`${key} is locked`) }), {
    name: 'AccessDenied',
    code: 'AccessDenied',
    Key: key,
  })

/** A bucket in memory. A test makes one of its operations fail. */
class FakeBucket implements BlobTarget {
  readonly objects = new MemoryTarget()
  fails: 'put' | 'put after the write' | 'delete' | undefined

  async put(key: string, bytes: Uint8Array) {
    if (this.fails === 'put') throw new Error(`no put of ${key}`)
    await this.objects.put(key, bytes)
    if (this.fails === 'put after the write') throw new Error('no answer')
  }
  get(key: string) {
    return this.objects.get(key)
  }
  async delete(key: string) {
    if (this.fails === 'delete') throw refused(key)
    await this.objects.delete(key)
  }
  list(prefix: string) {
    return this.objects.list(prefix)
  }
}

async function setup(maxBytes = 200 * 1024 * 1024) {
  const db = await database()
  const bucket = new FakeBucket()
  const store = bucketStore(db, bucket)
  await store.migrate()
  const time = clock()
  const logs: string[] = []
  const archive = new RoomArchive(db, {
    store,
    maxBytes,
    retentionMs: 7 * DAY,
    log: line => logs.push(line),
    now: time.now,
  })
  const rooms = new Rooms(db, time.now, { archive })
  return { db, bucket, store, time, logs, archive, rooms }
}

/** A room whose meeting has no documents. */
async function meetingRoom(db: PGlite, room: string) {
  const meeting = yjsEngine().create()
  createDoc(meeting, 'meeting').setup({ title: 'Weekly sync', tenant: 'meet', host: 'ana' })
  const body = Buffer.from(meeting.encodeUpdate()).toString('base64')
  meeting.destroy()
  await db.query('insert into dovetail_docs (room, doc, bytes) values ($1, $2, $3)', [
    room,
    'meeting',
    body.length,
  ])
  await db.query('insert into dovetail_doc_updates (room, doc, body) values ($1, $2, $3)', [
    room,
    'meeting',
    body,
  ])
}

const rowsOf = async (db: PGlite, table: string) =>
  (await db.query<{ n: number }>(`select count(*)::int as n from ${table}`)).rows[0]!.n

describe('bucketStore', () => {
  it('keeps the bytes in the bucket and only the key and the size in Postgres', async () => {
    const { db, bucket, store } = await setup()
    await store.target.put('acme/a.bin', new Uint8Array(10))
    await store.target.put('acme/b.bin', new Uint8Array(5))
    assert.deepEqual(await bucket.list(''), ['acme/a.bin', 'acme/b.bin'])
    assert.equal(await rowsOf(db, 'inlay_storage_blobs'), 0)
    assert.equal(await store.bytes(), 15)
    assert.deepEqual(await store.target.get('acme/a.bin'), new Uint8Array(10))
    assert.deepEqual(await store.target.list('acme/'), ['acme/a.bin', 'acme/b.bin'])
  })

  it('counts the last size of a key, and nothing after its delete', async () => {
    const { store } = await setup()
    await store.target.put('acme/a.bin', new Uint8Array(10))
    await store.target.put('acme/a.bin', new Uint8Array(3))
    assert.equal(await store.bytes(), 3)
    await store.target.delete('acme/a.bin')
    assert.equal(await store.bytes(), 0)
  })

  it('refuses a key that is not a storage key, and does not list it in Postgres', async () => {
    const { db, store } = await setup()
    await assert.rejects(store.target.put('../a', new Uint8Array(1)), /storage key/)
    assert.equal(await rowsOf(db, 'inlay_relay_archive_objects'), 0)
  })

  it('keeps the row after a put that fails, so the remove also deletes a late object', async () => {
    const { bucket, store } = await setup()
    for (const fails of ['put', 'put after the write'] as const) {
      bucket.fails = fails
      await assert.rejects(store.target.put('acme/a.bin', new Uint8Array(10)))
      assert.equal(await store.bytes(), 10, fails)
      bucket.fails = undefined
      await store.remove(['acme'])
      assert.deepEqual(await bucket.list(''), [], fails)
      assert.equal(await store.bytes(), 0, fails)
    }
  })

  it('keeps the row of an object that stays in the bucket after a replace fails', async () => {
    const { store, bucket } = await setup()
    await store.target.put('acme/a.bin', new Uint8Array(10))
    bucket.fails = 'put'
    await assert.rejects(store.target.put('acme/a.bin', new Uint8Array(20)))
    assert.deepEqual(await store.target.get('acme/a.bin'), new Uint8Array(10))
    assert.equal(await store.bytes(), 20)
  })

  it('removes all the objects of the owners, and no object of a different owner', async () => {
    const { bucket, store } = await setup()
    for (let i = 0; i < 45; i++) await store.target.put(`acme/${i}.bin`, new Uint8Array(1))
    await store.target.put('acme2/a.bin', new Uint8Array(1))
    await store.remove(['acme', 'none'])
    assert.deepEqual(await bucket.list(''), ['acme2/a.bin'])
    assert.equal(await store.bytes(), 1)
  })

  it('also counts and removes the archives that the relay wrote in Postgres before', async () => {
    const { db, store } = await setup()
    await new PostgresTarget(db).put('acme/old.bin', new Uint8Array(7))
    await store.target.put('acme/new.bin', new Uint8Array(1))
    assert.equal(await store.bytes(), 8)
    await store.remove(['acme'])
    assert.equal(await store.bytes(), 0)
    assert.equal(await rowsOf(db, 'inlay_storage_blobs'), 0)
  })
})

describe('postgresStore', () => {
  it('counts and removes the archives in the table', async () => {
    const store = postgresStore(await database())
    await store.migrate()
    await store.target.put('acme/a.bin', new Uint8Array(4))
    await store.target.put('acme2/a.bin', new Uint8Array(2))
    assert.equal(await store.bytes(), 6)
    await store.remove(['acme'])
    assert.deepEqual(await store.target.list(''), ['acme2/a.bin'])
  })
})

describe('the archive of a room in a bucket', () => {
  it('is in the bucket after the purge, and goes after the retention time', async () => {
    const { db, bucket, time, rooms } = await setup()
    await rooms.allow(ROOM)
    await meetingRoom(db, ROOM)
    time.advance(ROOM_LIFETIME_MS)
    await rooms.purgeOld()
    assert.equal(await updates(db, ROOM), 0)
    assert.equal(await rowsOf(db, 'inlay_storage_blobs'), 0)
    const entries = await createStorage(bucket).list(ownerOf(ROOM), 'meeting-archive')
    assert.deepEqual(
      entries.map(entry => entry.name),
      ['Weekly sync'],
    )

    time.advance(7 * DAY)
    await rooms.purgeOld()
    assert.deepEqual(await bucket.list(''), [])
    assert.equal(await rowsOf(db, 'inlay_relay_rooms'), 0)
  })

  it('keeps the documents of the room when the bucket fails, and archives at the next purge', async () => {
    const { db, bucket, time, rooms, logs } = await setup()
    await rooms.allow(ROOM)
    await meetingRoom(db, ROOM)
    time.advance(ROOM_LIFETIME_MS)
    bucket.fails = 'put'
    await rooms.purgeOld()
    assert.equal(await updates(db, ROOM), 1)
    const mark = roomMark(ROOM)
    assert.deepEqual(logs, [
      `Room ${mark}: the archive failed, and the documents stay. no put of ${mark}/e/meeting-archive/meta.json`,
    ])
    bucket.fails = undefined
    await rooms.purgeOld()
    assert.equal(await updates(db, ROOM), 0)
    assert.notDeepEqual(await bucket.list(''), [])
  })

  it('keeps the row of a room while its documents wait for a bucket that fails for 8 days', async () => {
    const { db, bucket, time, rooms } = await setup()
    await rooms.allow(ROOM)
    await meetingRoom(db, ROOM)
    bucket.fails = 'put'
    time.advance(ROOM_LIFETIME_MS + 8 * DAY)
    await rooms.purgeOld()
    // Without the row, no purge finds the documents, and a client can open the room again.
    assert.equal(await updates(db, ROOM), 1)
    assert.equal(await rooms.allow(ROOM), false)
    bucket.fails = undefined
    await rooms.purgeOld()
    assert.equal(await updates(db, ROOM), 0)
  })

  it('keeps the row of the room when the bucket refuses the delete, for the next purge', async () => {
    const { db, bucket, time, rooms } = await setup()
    await rooms.allow(ROOM)
    await meetingRoom(db, ROOM)
    time.advance(ROOM_LIFETIME_MS)
    await rooms.purgeOld()
    time.advance(7 * DAY)
    bucket.fails = 'delete'
    await assert.rejects(rooms.purgeOld(), (error: Error) => {
      const mark = roomMark(ROOM)
      const line = inspect(forLog(error), { depth: null, showHidden: true })
      assert.match(line, new RegExp(`^AccessDenied: no delete of ${mark}/e/.*\n +at `))
      assert.match(line, new RegExp(`TypeError: ${mark}/e/.* is locked\n +at `))
      assert.match(line, /code: 'AccessDenied'/)
      for (const text of [line, inspect(error, { depth: null, showHidden: true })])
        assert.ok(!text.includes(ownerOf(ROOM)), text)
      return true
    })
    assert.equal(await rowsOf(db, 'inlay_relay_rooms'), 1)
    bucket.fails = undefined
    await rooms.purgeOld()
    assert.deepEqual(await bucket.list(''), [])
    assert.equal(await rowsOf(db, 'inlay_relay_rooms'), 0)
  })

  it('gives an error the mark of each room', async () => {
    const { db, store } = await setup()
    const longer = `${ROOM}5`
    const remove = ([a, b]: readonly string[]) => Promise.reject(new Error(`${a}/e, ${b}/e`))
    const archive = new RoomArchive(db, {
      store: { ...store, remove },
      maxBytes: 0,
      retentionMs: 0,
    })
    await assert.rejects(archive.remove([ROOM, longer]), {
      message: `${roomMark(ROOM)}/e, ${roomMark(longer)}/e`,
    })
  })

  it('archives nothing when the objects of the bucket are at the limit', async () => {
    const { db, store, bucket, rooms } = await setup(10)
    await store.target.put('other/a.bin', new Uint8Array(10))
    await rooms.allow(ROOM)
    await meetingRoom(db, ROOM)
    await rooms.purge(ROOM)
    assert.deepEqual(await bucket.list(''), ['other/a.bin'])
  })
})
