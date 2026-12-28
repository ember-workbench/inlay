import { module, test } from 'qunit'
import { Connection } from '@dovetail-ts/core'
import { inPageServer } from '@dovetail-ts/server/browser'
import { setupTest } from 'docs-app/tests/helpers'
import type MeetDocsService from 'docs-app/services/meet-docs'

const URL = 'ws://relay.test'
const ROOM = 'inlay-demo:abcd1234'

async function until(what: string, read: () => boolean) {
  for (let tries = 0; tries < 200 && !read(); tries++)
    await new Promise(done => setTimeout(done, 5))
  if (!read()) throw new Error(`This did not occur: ${what}`)
}

module('Unit | meet-docs', function (hooks) {
  setupTest(hooks)

  /** Each connection that the page made, in order. */
  let made: Connection[]
  let docs: MeetDocsService
  const live = () => made.filter(connection => connection.isOpen).length
  const joined = (room: string) => made.filter(({ rooms }) => rooms.includes(room)).length

  hooks.beforeEach(function () {
    const page = inPageServer()
    made = []
    docs = this.owner.lookup('service:meet-docs')
    docs.connection = () => {
      const connection = new Connection({ transport: () => page.connect() })
      made.push(connection)
      return connection
    }
  })

  async function open(doc: string, room = ROOM) {
    const opened = await docs.open(URL, room, doc)
    if (!opened) throw new Error(`The relay did not give "${doc}".`)
    return opened
  }

  test('the next document uses a connection that is in the room already', async function (assert) {
    const meeting = await open('meeting')
    assert.strictEqual(made.length, 2, 'the document has one, and one is spare')
    await until('the spare connection opens', () => live() === 2)
    assert.strictEqual(joined(ROOM), 2, 'the spare connection is in the room')

    const opening = docs.open(URL, ROOM, 'd-one')
    await Promise.resolve()
    assert.strictEqual(made.length, 2, 'the document makes no connection')
    const one = await opening
    assert.strictEqual(made.length, 3, 'there is a new spare connection')

    // The document syncs on that connection.
    one?.handle.map('notes').set('a', 1)
    const guest = await open('d-one')
    await until('the guest reads the note', () => guest.handle.map('notes').get('a') === 1)
    for (const doc of [meeting, one, guest]) doc?.stop()
  })

  test('two documents at the same time do not share the spare connection', async function (assert) {
    const meeting = await open('meeting')
    await until('the spare connection opens', () => live() === 2)
    const both = await Promise.all([open('d-one'), open('d-two')])
    both[0].handle.map('notes').set('a', 1)
    assert.strictEqual(both[1].handle.map('notes').get('a'), undefined)
    await until('one spare connection is there', () => live() === 4)
    assert.strictEqual(made.length, 4)
    for (const doc of [meeting, ...both]) doc.stop()
  })

  test('the spare connection closes with the last document', async function (assert) {
    const meeting = await open('meeting')
    const one = await open('d-one')
    await until('the spare connection opens', () => live() === 3)
    one.stop()
    one.stop()
    assert.strictEqual(live(), 2, 'the meeting still has a spare connection')
    meeting.stop()
    assert.strictEqual(live(), 0)
  })

  test('a different room does not use the spare connection', async function (assert) {
    const other = 'inlay-demo:efgh5678'
    const first = await open('meeting')
    await until('the spare connection opens', () => live() === 2)
    const second = await open('meeting', other)
    await until('the spare connection of the new room opens', () => live() === 3)
    assert.strictEqual(joined(other), 2)
    first.stop()
    second.stop()
    assert.strictEqual(live(), 0)
  })

  test('a relay that refuses the first document gets no spare connection', async function (assert) {
    const closed = inPageServer({ allowAnonymous: true, authenticate: () => null })
    docs.connection = () => {
      const connection = new Connection({ transport: () => closed.connect() })
      made.push(connection)
      return connection
    }
    assert.strictEqual(await docs.open(URL, ROOM, 'meeting'), null)
    assert.strictEqual(made.length, 1)
    assert.strictEqual(live(), 0)
  })
})
