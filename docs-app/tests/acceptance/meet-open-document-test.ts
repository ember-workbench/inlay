// The time that a document of the meet page needs to open: the page asks the relay for it before
// the click, and it says that the document opens. The relay of these tests answers when the test
// says so.
import { module, test } from 'qunit'
import { setupApplicationTest } from 'docs-app/tests/helpers'
import { currentURL, settled, visit } from '@ember/test-helpers'
import Service from '@ember/service'
import { role, testId } from '@harnessed-ts/core'
import { ember } from '@harnessed-ts/ember'
import { InlayHarness, MeetingCallHarness, MeetingPrejoinHarness } from '@inlay-ts/test-support'
import { createDoc, openDoc } from '@inlay-ts/core'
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
  back() {}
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

  /** Waits until the page asked for these documents, in this order, and for no other one. */
  async askedFor(...wanted: string[]): Promise<void> {
    const read = () => this.asked.join(', ')
    for (let tries = 0; tries < 100 && read() !== wanted.join(', '); tries++) await wait(50)
    if (read() !== wanted.join(', '))
      throw new Error(`Asked for: ${read()}. Not: ${wanted.join(', ')}.`)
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
const button = (name: string) => InlayHarness.at(ember(), role('button', { name }), [ROOM])

/** Waits until the attribute `name` of `control` is `wanted`. */
async function attribute(control: InlayHarness, name: string, wanted: string | null) {
  const read = () => control.self.attribute(name)
  for (let tries = 0; tries < 100 && (await read()) !== wanted; tries++) await wait(50)
  if ((await read()) !== wanted) throw new Error(`${name}: ${await read()}, not ${wanted}`)
}
const isSelected = (name: string) => attribute(tab(name), 'aria-selected', 'true')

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

  test('the join screen asks for the first document, before the call', async function () {
    await toJoinScreen()
    await docs.askedFor('meeting', 'd-one')
    await call().should.be.absent()
  })

  test('the join screen does not ask for a document that the person closed', async function () {
    window.sessionStorage.setItem(CLOSED, JSON.stringify(['one']))
    await toJoinScreen()
    await docs.askedFor('meeting', 'd-two')
    await call().should.be.absent()
  })

  test('a click selects the tab at once, and the page says that the document opens', async function () {
    await join()
    await tab('First').self.click()
    await docs.give('d-one')
    await part('meet-document-status').text.should.equal('')
    await tab('Second').self.click()
    await isSelected('Second')
    await part('meet-document-status').text.should.equal('The document opens.')
    await part('meet-document').should.be.absent()
    await docs.give('d-two')
    await part('meet-document-status').text.should.equal('')
    await part('meet-document').self.waitFor('visible', { timeout: TIMEOUT })
    await isSelected('Second')
  })

  test('Close is for the selected tab, and waits until its document opens', async function () {
    await join()
    await tab('First').self.click()
    await docs.give('d-one')
    await attribute(button('Close First'), 'aria-disabled', null)
    await tab('Second').self.click()
    await button('Close First').should.be.absent()
    await attribute(button('Close Second'), 'aria-disabled', 'true')
    await docs.give('d-two')
    await attribute(button('Close Second'), 'aria-disabled', null)
  })

  for (const answer of ['document', 'refusal'] as const)
    test(`a newer click wins over a late ${answer} of the older tab`, async function () {
      await join()
      await tab('Second').self.click()
      await tab('Third').self.click()
      await isSelected('Third')
      await docs.give('d-two', answer)
      await part('meet-document').should.be.absent()
      await part('meet-document-failed').should.be.absent()
      await isSelected('Third')
      await docs.give('d-three')
      await part('meet-document').self.waitFor('visible', { timeout: TIMEOUT })
      await isSelected('Third')
    })

  test('Back goes to the document before a document that the relay refused', async function (assert) {
    await join()
    await tab('First').self.click()
    await docs.give('d-one')
    await isSelected('First')
    const first = currentURL()
    await tab('Second').self.click()
    await docs.give('d-two', 'refusal')
    await part('meet-document-failed').self.waitFor('visible', { timeout: TIMEOUT })
    assert.notStrictEqual(currentURL(), first)
    // The test has no browser history, so Back is a visit to the URL of the entry.
    await visit(first)
    await isSelected('First')
    assert.strictEqual(currentURL(), first)
  })

  test('a pointer that stays on a tab asks for its document, and the click does not ask again', async function () {
    await join()
    await tab('Second').self.hover()
    await docs.askedFor('meeting', 'd-one', 'd-two')
    await docs.give('d-two')
    await part('meet-document').should.be.absent()
    await tab('Second').self.click()
    await part('meet-document').self.waitFor('visible', { timeout: TIMEOUT })
    await docs.askedFor('meeting', 'd-one', 'd-two')
  })

  test('a pointer that passes over a tab asks for nothing', async function () {
    await join()
    // The pointer goes over the two tabs in one moment, also on a slow computer.
    await Promise.all([tab('Second').self.hover(), tab('Third').self.hover()])
    await docs.askedFor('meeting', 'd-one', 'd-three')
    await part('meet-document-failed').should.be.absent()
  })

  test('a document that the relay refused on hover opens with a click', async function () {
    await join()
    await tab('Second').self.hover()
    await docs.askedFor('meeting', 'd-one', 'd-two')
    await docs.give('d-two', 'refusal')
    await part('meet-document-failed').should.be.absent()
    await tab('Second').self.click()
    await docs.askedFor('meeting', 'd-one', 'd-two', 'd-two')
    await docs.give('d-two')
    await part('meet-document').self.waitFor('visible', { timeout: TIMEOUT })
  })
})
