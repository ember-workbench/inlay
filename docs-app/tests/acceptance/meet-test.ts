import { module, test } from 'qunit'
import { setupApplicationTest } from 'docs-app/tests/helpers'
import { visit } from '@ember/test-helpers'
import Service from '@ember/service'
import { role, testId } from '@harnessed-ts/core'
import { ember } from '@harnessed-ts/ember'
import {
  DemoHarness,
  InlayHarness,
  MeetingCallHarness,
  MeetingPrejoinHarness,
} from '@inlay-ts/test-support'
import { a11yAudit } from 'ember-a11y-testing/test-support'
import type { DocHandle } from '@dovetail-ts/crdt'
import { yjsEngine } from '@dovetail-ts/crdt-yjs'
import { MeetingPanelHarness } from '@inlay-ts/test-support'

const TIMEOUT = 15000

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

/** One fake camera: the video track of a canvas. */
class FakeMedia extends Service {
  devices = {
    getUserMedia: () => {
      const canvas = document.createElement('canvas')
      return Promise.resolve(canvas.captureStream(1))
    },
    enumerateDevices: () =>
      Promise.resolve([{ deviceId: 'cam', kind: 'videoinput', label: 'Front camera' }]),
  }
}

/** The documents of the room, in memory: one document for each name, with no relay. */
class FakeDocs extends Service {
  #handles = new Map<string, DocHandle>()
  open(_url: string, _room: string, doc: string) {
    const handle = this.#handles.get(doc) ?? yjsEngine().create()
    this.#handles.set(doc, handle)
    return Promise.resolve({ handle, stop: () => {} })
  }
}

const ROOM = role('region', { name: 'Meet room' })

/** The closed iPhone Duo as the installed app, as Joinery measures it: the strip is 84 px wide. */
const CLOSED_DUO = {
  installed: true,
  outerWidth: 466,
  outerHeight: 678,
  innerWidth: 382,
  innerHeight: 678,
  screenWidth: 466,
  screenHeight: 678,
  angle: 0,
  finePointer: false,
}

/** Puts the page on a device, or on the real window again: the flag that Joinery reads. */
function setPosture(input: typeof CLOSED_DUO | undefined) {
  const global = globalThis as Record<string, unknown>
  if (input) global['JOINERY_DEVICE_POSTURE'] = input
  else delete global['JOINERY_DEVICE_POSTURE']
  window.dispatchEvent(new Event('resize'))
}

/** The app shell of the page. */
class MeetShellHarness extends InlayHarness {
  /** Where the first control of the rail starts, as the shell gives it in CSS. */
  async railTop(): Promise<string | null> {
    const style = (await this.self.attribute('style')) ?? ''
    return /--jn-rail-top:\s*(\d+px)/.exec(style)?.[1] ?? null
  }
}
const shell = () => MeetShellHarness.at(ember(), testId('meet-shell'))

const ROOM_HASH = '#room=3f0c2a4e-1b5d-4c6f-8a7b-9d0e1f2a3b4c'
const layout = () => InlayHarness.at(ember(), testId('meet-layout'), [ROOM])
const panel = () => MeetingPanelHarness.at(ember(), testId('inlay-meeting-panel'), [ROOM])

module('Acceptance | the meet page', function (hooks) {
  setupApplicationTest(hooks)

  hooks.beforeEach(function () {
    this.owner.register('service:demo-location', MeetLocation)
    this.owner.register('service:demo-media', FakeMedia)
    this.owner.register('service:meet-docs', FakeDocs)
  })

  hooks.afterEach(() => setPosture(undefined))

  test('on the closed iPhone Duo, the rail leaves room for the island while a person is in the call', async function () {
    setPosture(CLOSED_DUO)
    this.owner.lookup('service:demo-location').setHash(ROOM_HASH)
    await visit('/meet')
    const prejoin = MeetingPrejoinHarness.at(ember(), testId('inlay-meeting-prejoin'), [ROOM])
    await prejoin.self.waitFor('visible', { timeout: TIMEOUT })
    await shell().railTop.should.equal('174px')
    await prejoin.join()
    const call = MeetingCallHarness.at(ember(), testId('inlay-meeting-call'), [ROOM])
    await call.self.waitFor('visible', { timeout: TIMEOUT })
    // the camera is on, so the system makes the island larger
    await shell().railTop.should.equal('226px')
    await call.leave()
    await prejoin.self.waitFor('visible', { timeout: TIMEOUT })
    await shell().railTop.should.equal('174px')
    await a11yAudit()
  })

  test('a person starts a room and gets its link, with no guide chrome', async function () {
    await visit('/meet')
    const room = DemoHarness.at(ember(), ROOM)
    await room.self.waitFor('visible', { timeout: TIMEOUT })
    await room.start()
    await room.link.should.match(
      /^https:\/\/meet\.inlay\.ember-workbench\.dev\/meet#room=[a-z0-9-]{36}$/,
    )
    await InlayHarness.at(ember(), role('navigation', { name: 'Guide' })).should.be.absent()
    await a11yAudit()
  })

  test('a person with the link checks the camera, joins the call and leaves it', async function () {
    this.owner.lookup('service:demo-location').setHash(ROOM_HASH)
    await visit('/meet')
    const prejoin = MeetingPrejoinHarness.at(ember(), testId('inlay-meeting-prejoin'), [ROOM])
    await prejoin.self.waitFor('visible', { timeout: TIMEOUT })
    await prejoin.join()
    const call = MeetingCallHarness.at(ember(), testId('inlay-meeting-call'), [ROOM])
    await call.self.waitFor('visible', { timeout: TIMEOUT })
    // The fake devices have no screen share.
    await call.canShare.should.be.false()
    await call.leave()
    await prejoin.self.waitFor('visible', { timeout: TIMEOUT })
    await call.should.be.absent()
  })

  test('a room starts in the grid mode, and the link keeps the mode that a person chooses', async function () {
    const location = this.owner.lookup('service:demo-location')
    location.setHash(ROOM_HASH)
    await visit('/meet')
    await layout().self.waitFor('visible', { timeout: TIMEOUT })
    await layout().state.should.equal('grid')
    await InlayHarness.at(ember(), role('tab', { name: 'Workspace' }), [ROOM]).self.click()
    await layout().state.should.equal('workspace')
    await DemoHarness.at(ember(), ROOM).link.should.match(/#room=[a-z0-9-]{36}&mode=workspace$/)
  })

  test('the stage mode shows the meeting panel, and a person writes in the chat', async function () {
    this.owner.lookup('service:demo-location').setHash(`${ROOM_HASH}&mode=stage`)
    await visit('/meet')
    await panel().self.waitFor('visible', { timeout: TIMEOUT })
    await layout().state.should.equal('stage')
    await panel().send('Hello')
    await panel().messages.should.deep.equal(['Guest: Hello'])
    await a11yAudit()
  })

  test('the workspace mode makes a board of the meeting and shows it', async function () {
    this.owner.lookup('service:demo-location').setHash(`${ROOM_HASH}&mode=workspace`)
    await visit('/meet')
    await panel().self.waitFor('visible', { timeout: TIMEOUT })
    await InlayHarness.at(ember(), role('button', { name: 'New board' }), [ROOM]).self.click()
    const newCard = InlayHarness.at(ember(), role('button', { name: 'New card' }), [ROOM])
    await newCard.self.waitFor('visible', { timeout: TIMEOUT })
    await panel().open('Documents')
    await panel().documents.should.deep.equal(['Board'])
    await a11yAudit()
  })
})
