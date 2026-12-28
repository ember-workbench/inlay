// Close a document tab of the meet page, and open it again (ADR 0020). The documents of the room
// are in memory. The call has no relay, so it stays in `joining`: the tests with two people in a
// real call are in docs-app/e2e/meet-close.spec.ts.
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
  MeetPresenterBarHarness,
} from '@inlay-ts/test-support'
import { openDoc } from '@inlay-ts/core'
import { a11yAudit } from 'ember-a11y-testing/test-support'
import type { DocHandle } from '@dovetail-ts/crdt'
import { yjsEngine } from '@dovetail-ts/crdt-yjs'

const TIMEOUT = 15000
const ROOM_HASH = '#room=5b1d3f0c-2a4e-4c6f-8a7b-9d0e1f2a3b4c&mode=workspace'

/** The location of the meet page. The relay is a local port with no server, so no call connects. */
class MeetLocation extends Service {
  search = '?relay=ws://localhost:9'
  hash = ROOM_HASH
  get href(): string {
    return `https://meet.inlay.ember-workbench.dev/meet${this.hash}`
  }
  setHash(hash: string) {
    this.hash = hash
  }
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

/** The documents of the room, in memory. `refuse` names a document that the relay does not give. */
class FakeDocs extends Service {
  handles = new Map<string, DocHandle>()
  refuseNew = false
  open(_url: string, _room: string, doc: string) {
    const known = this.handles.get(doc)
    if (!known && this.refuseNew) return Promise.resolve(null)
    const handle = known ?? yjsEngine().create()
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
const bar = () => MeetPresenterBarHarness.at(ember(), testId('meet-presenter-bar'), [ROOM])
const button = (name: string) => InlayHarness.at(ember(), role('button', { name }))
const tab = (name: string) => InlayHarness.at(ember(), role('tab', { name }))
const pane = () => InlayHarness.at(ember(), testId('meet-document'))
const CLOSED = role('list', { name: 'Closed documents' })
const closedList = () => InlayHarness.at(ember(), CLOSED)
/** The row of a closed document. These documents have the name of their kind. */
const openClosed = (title: string) => button(`Open ${title} ${title}`)

/** Waits until `read` gives `wanted`. */
async function eventually<T>(read: () => Promise<T> | T, wanted: T, what: string): Promise<void> {
  let value = await read()
  for (let tries = 0; tries < 100 && value !== wanted; tries++) {
    await new Promise(done => setTimeout(done, 50))
    value = await read()
  }
  if (value !== wanted) throw new Error(`${what}: ${String(value)}, not ${String(wanted)}`)
}

const shows = (kind: string) =>
  eventually(() => pane().self.attribute('data-kind'), kind, 'The open document')
const hasFocus = (name: string) =>
  eventually(
    () =>
      document.activeElement?.getAttribute('aria-label') ??
      document.activeElement?.textContent?.replace(/\s+/gu, ' ').trim(),
    name,
    'The focus',
  )

module('Acceptance | the meet page | close a document tab', function (hooks) {
  setupApplicationTest(hooks)

  let docs: FakeDocs

  hooks.beforeEach(function () {
    this.owner.register('service:demo-location', MeetLocation)
    this.owner.register('service:demo-media', FakeMedia)
    this.owner.register('service:meet-docs', FakeDocs)
    this.owner.register('service:meet-links', NoLinks)
    docs = this.owner.lookup('service:meet-docs') as unknown as FakeDocs
    // A test browser on a CI runner has no mouse, so Joinery takes it for a phone.
    ;(globalThis as Record<string, unknown>)['JOINERY_DEVICE_POSTURE'] = {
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
    window.localStorage.removeItem('inlay-meet-name')
    delete (globalThis as Record<string, unknown>)['JOINERY_DEVICE_POSTURE']
    window.dispatchEvent(new Event('resize'))
  })

  const recorded = (): string => {
    const handle = docs.handles.get('meeting')
    if (!handle) throw new Error('The page did not open the meeting.')
    return openDoc(handle, 'meeting')
      .documents()
      .map(({ title }) => title)
      .join(', ')
  }

  async function join() {
    await visit('/meet')
    await prejoin().self.waitFor('visible', { timeout: TIMEOUT })
    await prejoin().fillName('Ben Okafor')
    await prejoin().join()
    await call().self.waitFor('visible', { timeout: TIMEOUT })
  }

  /** Makes a Doc, a Board and a Form. The Form, the last one, is open. */
  async function makeThree() {
    await button('New doc').self.click()
    await shows('text')
    for (const [name, kind] of [
      ['board', 'board'],
      ['form', 'form'],
    ] as const) {
      await button('New document').self.click()
      await button(`New ${name}`).self.click()
      await shows(kind)
    }
  }

  test('Close opens the tab to the right, else the tab to the left, and the meeting keeps the document', async function () {
    await join()
    await makeThree()
    await tab('Board').self.click()
    await shows('board')
    await a11yAudit()
    await button('Close Board').self.click()
    await shows('form')
    await tab('Board').should.be.absent()
    await hasFocus('Form')
    await button('Close Form').self.click()
    await shows('text')
    await hasFocus('Doc')
    if (recorded() !== 'Doc, Board, Form') throw new Error(`The meeting has: ${recorded()}`)
  })

  test('Delete on a tab closes its document', async function () {
    await join()
    await makeThree()
    await tab('Form').self.press('Delete')
    await shows('board')
    await tab('Form').should.be.absent()
    await hasFocus('Board')
  })

  test('New document lists the closed documents, and opens one again', async function () {
    await join()
    await makeThree()
    await button('New document').self.click()
    await button('New map').self.waitFor('visible', { timeout: TIMEOUT })
    await closedList().should.be.absent()
    await button('New document').self.click()
    await button('Close Form').self.click()
    await shows('board')
    await button('New document').self.click()
    await closedList().self.waitFor('visible', { timeout: TIMEOUT })
    await a11yAudit('.meet-closed')
    await openClosed('Form').self.click()
    await shows('form')
    await closedList().should.be.absent()
    await button('Close Form').self.waitFor('visible', { timeout: TIMEOUT })
  })

  test('Close does not take the focus from a control that the person used after it', async function () {
    await join()
    await makeThree()
    const frame = window.requestAnimationFrame
    // A slow computer: the next frame comes after the next click of the person.
    window.requestAnimationFrame = call => window.setTimeout(() => call(performance.now()), 400)
    try {
      await button('Close Form').self.click()
      await button('New document').self.click()
      await closedList().self.waitFor('visible', { timeout: TIMEOUT })
      await new Promise(done => setTimeout(done, 800))
      await closedList().self.waitFor('visible', { timeout: 1000 })
      await tab('Form').should.be.absent()
    } finally {
      window.requestAnimationFrame = frame
    }
  })

  test('with all the tabs closed, the workspace lists the closed documents above the kinds', async function () {
    await join()
    await makeThree()
    for (const title of ['Form', 'Board', 'Doc']) await button(`Close ${title}`).self.click()
    await pane().should.be.absent()
    await closedList().self.waitFor('visible', { timeout: TIMEOUT })
    await button('New map').self.waitFor('visible', { timeout: TIMEOUT })
    await button('New document').should.be.absent()
    await hasFocus('Open Doc Doc')
    await a11yAudit('.meet-closed')
    await openClosed('Board').self.click()
    await shows('board')
    await hasFocus('Board')
    await tab('Doc').should.be.absent()
  })

  test('the panel opens a closed document, and Present brings its tab back', async function () {
    await join()
    await makeThree()
    await button('Close Form').self.click()
    await shows('board')
    await button('Close Board').self.click()
    await shows('text')
    await panel().open('Docs')
    await button('Open Board').self.click()
    await shows('board')
    await tab('Board').self.waitFor('visible', { timeout: TIMEOUT })
    await panel().present('Form')
    await shows('form')
    await tab('Form LIVE').self.waitFor('visible', { timeout: TIMEOUT })
    await bar().message.should.equal('You present Form. No other person is in the meeting.')
  })

  test('the presenter cannot close the presented document, and the control says why', async function () {
    await join()
    await makeThree()
    await panel().open('Docs')
    await panel().present('Form')
    await bar().self.waitFor('visible', { timeout: TIMEOUT })
    const close = button('Close Form')
    await eventually(() => close.self.attribute('aria-disabled'), 'true', 'aria-disabled')
    await eventually(
      () => close.self.attribute('title'),
      'Stop presenting to close this document',
      'The hint',
    )
    await a11yAudit()
    await tab('Form LIVE').self.press('Delete')
    await settled()
    await shows('form')
    await bar().stop()
    await bar().should.be.absent()
    await button('Close Form').self.click()
    await shows('board')
  })

  test('a document that did not open closes too', async function () {
    await join()
    await button('New doc').self.click()
    await shows('text')
    const handle = docs.handles.get('meeting')
    if (!handle) throw new Error('The page did not open the meeting.')
    docs.refuseNew = true
    openDoc(handle, 'meeting').openDocument({ id: 'd-x', doc: 'd-x', kind: 'board', title: 'Lost' })
    await settled()
    await button('Close Doc').self.click()
    const failed = InlayHarness.at(ember(), testId('meet-document-failed'))
    await failed.self.waitFor('visible', { timeout: TIMEOUT })
    await button('Close Lost').self.click()
    await failed.should.be.absent()
    await closedList().self.waitFor('visible', { timeout: TIMEOUT })
  })
})
