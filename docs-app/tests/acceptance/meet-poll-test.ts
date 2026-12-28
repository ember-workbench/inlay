// The poll in the workspace of the meet page (docs/design/poll, option A). The documents of the
// room are in memory, so the test writes the votes and the presence of the other people.
import { module, test } from 'qunit'
import { setupApplicationTest } from 'docs-app/tests/helpers'
import { settled, visit } from '@ember/test-helpers'
import Service from '@ember/service'
import { role, testId } from '@harnessed-ts/core'
import { ember } from '@harnessed-ts/ember'
import {
  InlayHarness,
  MeetingCallHarness,
  MeetingPanelHarness,
  MeetingPrejoinHarness,
  PollHarness,
} from '@inlay-ts/test-support'
import { createDoc, openDoc, peopleHere } from '@inlay-ts/core'
import { a11yAudit } from 'ember-a11y-testing/test-support'
import type { DocHandle } from '@dovetail-ts/crdt'
import { yjsEngine } from '@dovetail-ts/crdt-yjs'

const TIMEOUT = 15000
const ROOM_HASH = '#room=3f0c2a4e-1b5d-4c6f-8a7b-9d0e1f2a3b4c'

/** The location of the meet page. The relay is a local port with no server, so no call connects. */
class MeetLocation extends Service {
  search = '?relay=ws://localhost:9'
  hash = ''
  #listeners = new Set<() => void>()
  get href(): string {
    return `https://meet.inlay.ember-workbench.dev/meet${this.hash}`
  }
  setHash(hash: string) {
    this.hash = hash
    for (const listener of this.#listeners) listener()
  }
  onHashChange(listener: () => void) {
    this.#listeners.add(listener)
    return () => this.#listeners.delete(listener)
  }
}

/** A camera: the video track of a canvas. */
class FakeMedia extends Service {
  devices = {
    getUserMedia: () => Promise.resolve(document.createElement('canvas').captureStream(1)),
    enumerateDevices: () =>
      Promise.resolve([{ deviceId: 'cam', kind: 'videoinput', label: 'Front camera' }]),
  }
}

/** The documents of the room, in memory. */
class FakeDocs extends Service {
  handles = new Map<string, DocHandle>()
  open(_url: string, _room: string, doc: string) {
    const handle = this.handles.get(doc) ?? yjsEngine().create()
    this.handles.set(doc, handle)
    return Promise.resolve({ handle, stop: () => {} })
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

const ROOM = role('region', { name: 'Meet room' })
const prejoin = () => MeetingPrejoinHarness.at(ember(), testId('inlay-meeting-prejoin'), [ROOM])
const call = () => MeetingCallHarness.at(ember(), testId('inlay-meeting-call'), [ROOM])
const panel = () => MeetingPanelHarness.at(ember(), testId('inlay-meeting-panel'), [ROOM])
const poll = () => PollHarness.at(ember(), testId('inlay-poll'), [ROOM])
const button = (name: string) => InlayHarness.at(ember(), role('button', { name }))
const tab = (name: string) => InlayHarness.at(ember(), role('tab', { name }))
const badge = () => InlayHarness.at(ember(), testId('meet-poll-badge'))

module('Acceptance | the meet page | a poll', function (hooks) {
  setupApplicationTest(hooks)

  let docs: FakeDocs
  let location: MeetLocation

  hooks.beforeEach(function () {
    // The tab keeps the id of the person: each test starts with a new person.
    window.sessionStorage.clear()
    this.owner.register('service:demo-location', MeetLocation)
    this.owner.register('service:demo-media', FakeMedia)
    this.owner.register('service:meet-docs', FakeDocs)
    this.owner.register('service:meet-links', NoLinks)
    docs = this.owner.lookup('service:meet-docs') as unknown as FakeDocs
    location = this.owner.lookup('service:demo-location') as unknown as MeetLocation
    const global = globalThis as Record<string, unknown>
    // A test browser on a CI runner has no mouse, so Joinery takes it for a phone.
    global['JOINERY_DEVICE_POSTURE'] = {
      installed: false,
      outerWidth: 1440,
      outerHeight: 900,
      innerWidth: 1440,
      innerHeight: 900,
      screenWidth: 1440,
      screenHeight: 900,
      angle: 0,
      finePointer: true,
    }
    window.dispatchEvent(new Event('resize'))
  })

  hooks.afterEach(() => {
    // The page keeps the name of the person for the next visit.
    window.localStorage.removeItem('inlay-meet-name')
    window.sessionStorage.clear()
    delete (globalThis as Record<string, unknown>)['JOINERY_DEVICE_POSTURE']
    window.dispatchEvent(new Event('resize'))
  })

  async function join() {
    location.setHash(`${ROOM_HASH}&mode=workspace`)
    await visit('/meet')
    await prejoin().self.waitFor('visible', { timeout: TIMEOUT })
    await prejoin().fillName('Joe Gray')
    await prejoin().join()
    await call().self.waitFor('visible', { timeout: TIMEOUT })
  }

  async function writePoll() {
    await poll().self.waitFor('visible', { timeout: TIMEOUT })
    await poll().writeQuestion('Which day for lunch?')
    await poll().writeOption(1, 'Tuesday')
    await poll().writeOption(2, 'Thursday')
  }

  const pollHandle = () => {
    const found = [...docs.handles].find(([name]) => name.startsWith('d-'))
    if (!found) throw new Error('The page did not open the poll.')
    return found[1]
  }

  test('New poll opens an empty form, and the draft stays when the person looks at a different tab', async function () {
    await join()
    await button('New poll').self.click()
    await poll().self.waitFor('visible', { timeout: TIMEOUT })
    await poll().state.should.equal('writing')
    await poll().draftQuestion.should.equal('')
    await badge().text.should.equal('Draft')
    await poll().writeQuestion('Which day')
    await button('New document').self.click()
    await button('New board').self.click()
    await tab('Board').self.waitFor('visible', { timeout: TIMEOUT })
    await tab('Poll Draft').self.click()
    await poll().self.waitFor('visible', { timeout: TIMEOUT })
    await poll().draftQuestion.should.equal('Which day')
    await a11yAudit()
  })

  test('a poll that starts is a card in the chat, and the tab counts the votes', async function () {
    await join()
    await button('New poll').self.click()
    await writePoll()
    await poll().press('Start the poll')
    await poll().owner.should.equal('You asked this, so you can close it')
    await poll().turnout.should.equal('0 of 1 voted, waiting for Joe')
    await panel().messages.should.deep.equal(['You: Which day for lunch?'])
    await poll().choose('Tuesday')
    await poll().faces.should.deep.equal(['JG'])
    await badge().text.should.equal('1/1')
    // The card opens the poll from a different tab, and the tab still counts.
    await button('New document').self.click()
    await button('New board').self.click()
    await tab('Board').self.waitFor('visible', { timeout: TIMEOUT })
    openDoc(pollHandle(), 'poll').close('remote')
    await settled()
    await badge().text.should.equal('Closed')
    await panel().openCard()
    await poll().self.waitFor('visible', { timeout: TIMEOUT })
    await poll().state.should.equal('closed')
    await a11yAudit()
  })

  test('the card in the chat opens a closed poll again', async function () {
    await join()
    await button('New poll').self.click()
    await writePoll()
    await poll().press('Start the poll')
    await panel().messages.should.deep.equal(['You: Which day for lunch?'])
    await button('Close Poll').self.click()
    await poll().should.be.absent()
    await panel().openCard()
    await poll().self.waitFor('visible', { timeout: TIMEOUT })
    await badge().text.should.equal('0/1')
  })

  test('a person who did not open the poll sees its count on the tab', async function () {
    await join()
    const other = yjsEngine().create()
    createDoc(other, 'poll')
    openDoc(other, 'poll').setup('Which room?', [{ id: 'a', label: 'A' }], 'remote', {
      creator: { id: 'ana', name: 'Ana Lima' },
    })
    openDoc(other, 'poll').vote('ana', 'a')
    docs.handles.set('d-ana', other)
    const meeting = docs.handles.get('meeting')
    if (!meeting) throw new Error('The page did not open the meeting.')
    openDoc(meeting, 'meeting').openDocument({
      id: 'd-ana',
      doc: 'd-ana',
      kind: 'poll',
      title: 'Poll',
    })
    await settled()
    await badge().self.waitFor('visible', { timeout: TIMEOUT })
    await badge().text.should.equal('1/2')
  })

  test('a person counts in a poll from the join to the leave, with the name of the join', async function () {
    await join()
    await button('New poll').self.click()
    await writePoll()
    await poll().press('Start the poll')
    const { awareness } = pollHandle()
    const names = () => peopleHere(awareness).map(({ name }) => name)
    await visit('/')
    await visit('/meet')
    await prejoin().self.waitFor('visible', { timeout: TIMEOUT })
    await settled()
    // The page of a person on the join screen has the poll, and the person is not in it.
    // The relay refuses a state with `user: null`, and then keeps the old one.
    if (awareness.getStates().get(awareness.clientId)?.['user'] === null)
      throw new Error('The relay refuses this state.')
    if (names().length) throw new Error(`The poll has ${names().join()} before the join.`)
    await prejoin().fillName('Joe Gray')
    await prejoin().join()
    await tab('Poll 0/1').self.waitFor('visible', { timeout: TIMEOUT })
    await badge().text.should.equal('0/1')
    if (names().join() !== 'Joe Gray') throw new Error(`The poll has "${names().join()}".`)
  })

  test('after a reload, the person still has the vote and the control of the poll', async function () {
    await join()
    await button('New poll').self.click()
    await writePoll()
    await poll().press('Start the poll')
    await poll().choose('Tuesday')
    await visit('/')
    await visit('/meet')
    await prejoin().self.waitFor('visible', { timeout: TIMEOUT })
    await prejoin().fillName('Joe Gray')
    await prejoin().join()
    await tab('Poll 1/1').self.waitFor('visible', { timeout: TIMEOUT })
    await tab('Poll 1/1').self.click()
    await poll().self.waitFor('visible', { timeout: TIMEOUT })
    await poll().vote.should.equal('Tuesday')
    await poll().owner.should.equal('You asked this, so you can close it')
  })

  test('a reload ends the presentation of the person', async function () {
    await join()
    const handle = docs.handles.get('meeting')
    if (!handle) throw new Error('The page did not open the meeting.')
    const user = window.sessionStorage.getItem('inlay-meet-user') ?? ''
    await visit('/')
    const meeting = openDoc(handle, 'meeting')
    meeting.openDocument({ id: 'd-1', doc: 'd-1', kind: 'board', title: 'Board' })
    meeting.present({ user, name: 'Joe Gray', document: 'd-1', at: 1 })
    await visit('/meet')
    await prejoin().self.waitFor('visible', { timeout: TIMEOUT })
    for (let tries = 0; tries < 100 && meeting.presentation() !== null; tries++)
      await new Promise(done => setTimeout(done, 50))
    if (user === '' || meeting.presentation() !== null)
      throw new Error(`The person "${user}" still presents after the reload.`)
    await prejoin().fillName('Joe Gray')
    await prejoin().join()
    await tab('Board').self.waitFor('visible', { timeout: TIMEOUT })
    await InlayHarness.at(ember(), testId('meet-stage')).should.be.absent()
  })
})
