// The time that a document of the meet page needs to open: the page asks the relay for it before
// the click, and it says that the document opens. The relay of these tests answers when the test
// says so.
import { module, test } from 'qunit'
import { setupApplicationTest } from 'docs-app/tests/helpers'
import { settled, visit } from '@ember/test-helpers'
import Service from '@ember/service'
import { role, testId } from '@harnessed-ts/core'
import { ember } from '@harnessed-ts/ember'
import { InlayHarness, MeetingCallHarness, MeetingPrejoinHarness } from '@inlay-ts/test-support'
import { createDoc, openDoc, peopleHere } from '@inlay-ts/core'
import type { DocHandle } from '@dovetail-ts/crdt'
import { yjsEngine } from '@dovetail-ts/crdt-yjs'
import type { RoomDoc } from 'docs-app/services/meet-docs'

const TIMEOUT = 15000
const ROOM_ID = '3f0c2a4e-1b5d-4c6f-8a7b-9d0e1f2a3b4c'
/** Where the page keeps the tabs that the person closed. */
const CLOSED = `inlay-meet-closed:${ROOM_ID}`

/** The location of a room in the workspace. No server listens on the port, so no call connects. */
class RoomLocation extends Service {
  search = '?relay=ws://localhost:9'
  hash = `#room=${ROOM_ID}&mode=workspace`
  href = `https://meet.inlay.ember-workbench.dev/meet${this.hash}`
  setHash() {}
  onHashChange() {
    return () => {}
  }
}

class FakeMedia extends Service {
  devices = {
    getUserMedia: () => Promise.resolve(document.createElement('canvas').captureStream(1)),
    enumerateDevices: () => Promise.resolve([]),
  }
}

/** No short links: the room keeps its long link. */
class NoLinks extends Service {
  origin = 'https://meet.inlay.ember-workbench.dev'
  atRoot = false
  create() {
    return Promise.reject(new Error('No short links in this test.'))
  }
  find() {
    return Promise.resolve(undefined)
  }
  show() {}
  forget() {}
}

/** A room with a meeting of three documents. The relay holds each document until `give`. */
class SlowDocs extends Service {
  /** The documents that the page asked for, in order. */
  asked: string[] = []
  #waiting = new Map<string, (doc: RoomDoc | null) => void>()

  open(_url: string, _room: string, doc: string): Promise<RoomDoc | null> {
    this.asked.push(doc)
    if (doc === 'meeting') return Promise.resolve({ handle: this.#meeting(), stop: () => {} })
    return new Promise(resolve => this.#waiting.set(doc, resolve))
  }

  /** The relay gives the document `doc`, or refuses it. */
  async give(doc: string, answer: 'document' | 'refusal' = 'document'): Promise<DocHandle> {
    const resolve = this.#waiting.get(doc)
    if (!resolve) throw new Error(`The page did not ask for "${doc}".`)
    const handle = yjsEngine().create()
    createDoc(handle, 'outline')
    resolve(answer === 'document' ? { handle, stop: () => {} } : null)
    await settled()
    return handle
  }

  #meeting(): DocHandle {
    const handle = yjsEngine().create()
    createDoc(handle, 'meeting')
    const meeting = openDoc(handle, 'meeting')
    meeting.setup({ title: 'Plan', tenant: 'meet', host: 'ana-0000' })
    for (const [id, title] of [
      ['one', 'First'],
      ['two', 'Second'],
      ['three', 'Third'],
    ] as const)
      meeting.openDocument({ id, doc: `d-${id}`, kind: 'outline', title })
    return handle
  }
}

const ROOM = role('region', { name: 'Meet room' })
const prejoin = () => MeetingPrejoinHarness.at(ember(), testId('inlay-meeting-prejoin'), [ROOM])
const call = () => MeetingCallHarness.at(ember(), testId('inlay-meeting-call'), [ROOM])
const part = (id: string) => InlayHarness.at(ember(), testId(id), [ROOM])
const tab = (name: string) => InlayHarness.at(ember(), role('tab', { name }))
/** Says if the tab `name` is the selected one: `true` or `false`. */
const selected = (name: string) => tab(name).self.attribute('aria-selected')

const wait = (ms: number) => new Promise(done => setTimeout(done, ms))

module('Acceptance | the meet page | a document opens', function (hooks) {
  setupApplicationTest(hooks)

  let docs: SlowDocs

  hooks.beforeEach(function () {
    this.owner.register('service:demo-location', RoomLocation)
    this.owner.register('service:demo-media', FakeMedia)
    this.owner.register('service:meet-docs', SlowDocs)
    this.owner.register('service:meet-links', NoLinks)
    docs = this.owner.lookup('service:meet-docs') as unknown as SlowDocs
  })

  hooks.afterEach(() => {
    window.localStorage.removeItem('inlay-meet-name')
    window.sessionStorage.removeItem(CLOSED)
  })

  async function toJoinScreen() {
    await visit('/meet')
    await prejoin().self.waitFor('visible', { timeout: TIMEOUT })
  }

  async function join() {
    await toJoinScreen()
    await prejoin().fillName('Ben Okafor')
    await prejoin().join()
    await call().self.waitFor('visible', { timeout: TIMEOUT })
    await tab('First').self.waitFor('visible', { timeout: TIMEOUT })
  }

  test('the join screen asks for the first document, before the call', async function (assert) {
    await toJoinScreen()
    await settled()
    assert.deepEqual(docs.asked, ['meeting', 'd-one'])
  })

  test('the join screen does not ask for a document that the person closed', async function (assert) {
    window.sessionStorage.setItem(CLOSED, JSON.stringify(['one']))
    await toJoinScreen()
    await settled()
    assert.deepEqual(docs.asked, ['meeting', 'd-two'])
  })

  test('a click selects the tab at once, and the page says that the document opens', async function (assert) {
    await join()
    await tab('Second').self.click()
    assert.strictEqual(await selected('Second'), 'true')
    await part('meet-document-opening').text.should.equal('The document opens.')
    await part('meet-document').should.be.absent()
    await docs.give('d-two')
    await part('meet-document-opening').should.be.absent()
    await part('meet-document').self.waitFor('visible', { timeout: TIMEOUT })
    assert.strictEqual(await selected('Second'), 'true')
  })

  test('a newer click wins, also when the older document comes or fails later', async function (assert) {
    await join()
    await tab('Second').self.click()
    await tab('Third').self.click()
    assert.strictEqual(await selected('Third'), 'true')
    await docs.give('d-two', 'refusal')
    await part('meet-document-failed').should.be.absent()
    assert.strictEqual(await selected('Third'), 'true')
    await docs.give('d-three')
    await part('meet-document').self.waitFor('visible', { timeout: TIMEOUT })
    assert.strictEqual(await selected('Third'), 'true')
  })

  test('a pointer that stays on a tab asks for its document, and the click does not ask again', async function (assert) {
    await join()
    await tab('Second').self.hover()
    await wait(200)
    assert.deepEqual(docs.asked, ['meeting', 'd-one', 'd-two'])
    await docs.give('d-two')
    await part('meet-document').should.be.absent()
    await tab('Second').self.click()
    await part('meet-document').self.waitFor('visible', { timeout: TIMEOUT })
    assert.deepEqual(docs.asked, ['meeting', 'd-one', 'd-two'])
  })

  test('the others see the person in a document only after the click', async function (assert) {
    await join()
    await tab('Second').self.hover()
    await wait(200)
    const { awareness } = await docs.give('d-two')
    const names = () => peopleHere(awareness).map(({ name }) => name)
    assert.deepEqual(names(), [])
    await tab('Second').self.click()
    await part('meet-document').self.waitFor('visible', { timeout: TIMEOUT })
    assert.deepEqual(names(), ['Ben Okafor'])
  })

  test('a pointer that passes over a tab asks for nothing', async function (assert) {
    await join()
    await tab('Second').self.hover()
    await tab('Third').self.hover()
    await wait(200)
    assert.deepEqual(docs.asked, ['meeting', 'd-one', 'd-three'])
  })

  test('a document that the relay refused on hover opens with a click', async function (assert) {
    await join()
    await tab('Second').self.hover()
    await wait(200)
    await docs.give('d-two', 'refusal')
    await part('meet-document-failed').should.be.absent()
    await tab('Second').self.click()
    assert.deepEqual(docs.asked, ['meeting', 'd-one', 'd-two', 'd-two'])
    await docs.give('d-two')
    await part('meet-document').self.waitFor('visible', { timeout: TIMEOUT })
  })
})
