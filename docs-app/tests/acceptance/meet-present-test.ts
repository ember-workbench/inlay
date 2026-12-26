// "Present a document on the stage" of the meet page (docs/design/meet-present): the acceptance
// criteria that one page can show. The documents of the room are in memory, so the test writes
// the presentation of a different person (Ana Lima) into the meeting of the room. The call has
// no relay, so it stays in `joining`: the end-to-end tests (e2e/tests/present.spec.ts) have a
// real call between three browsers.
import { module, test } from 'qunit'
import { setupApplicationTest } from 'docs-app/tests/helpers'
import { settled, visit } from '@ember/test-helpers'
import Service from '@ember/service'
import { role, testId, text } from '@harnessed-ts/core'
import type { Selector } from '@harnessed-ts/core'
import { ember } from '@harnessed-ts/ember'
import {
  InlayHarness,
  MeetingCallHarness,
  MeetingPanelHarness,
  MeetingPrejoinHarness,
  MeetPresentMenuHarness,
  MeetPresenterBarHarness,
  MeetStageHarness,
  MeetTakeOverHarness,
} from '@inlay-ts/test-support'
import { openDoc } from '@inlay-ts/core'
import { board } from '@inlay-ts/lattice'
import { writeSheetOps } from '@inlay-ts/lattice/sheet'
import type { Meeting } from '@inlay-ts/core'
import { a11yAudit } from 'ember-a11y-testing/test-support'
import { seedDocs } from 'docs-app/components/demo/docs'
import { seedMap } from 'docs-app/components/demo/rich'
import { budgetOps } from 'docs-app/components/demo/sheet-pane'
import { seedCode, seedForm, seedOutline } from 'docs-app/components/demo/simple'
import { seedSlides } from 'docs-app/components/demo/slides'
import { seedWhiteboard } from 'docs-app/components/demo/whiteboard'
import type { DocHandle } from '@dovetail-ts/crdt'
import { yjsEngine } from '@dovetail-ts/crdt-yjs'

const TIMEOUT = 15000
const ROOM_HASH = '#room=3f0c2a4e-1b5d-4c6f-8a7b-9d0e1f2a3b4c'
const ANA = 'ana-0000'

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

/** A camera, a microphone and a screen: each one is the video track of a canvas. */
class FakeMedia extends Service {
  devices = {
    getUserMedia: () => Promise.resolve(document.createElement('canvas').captureStream(1)),
    getDisplayMedia: () => Promise.resolve(document.createElement('canvas').captureStream(1)),
    enumerateDevices: () =>
      Promise.resolve([{ deviceId: 'cam', kind: 'videoinput', label: 'Front camera' }]),
  }
}

/** The documents of the room, in memory. `refuse` names a document that the relay does not give. */
class FakeDocs extends Service {
  handles = new Map<string, DocHandle>()
  refuse = new Set<string>()
  open(_url: string, _room: string, doc: string) {
    if (this.refuse.has(doc)) return Promise.resolve(null)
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
const layout = () => InlayHarness.at(ember(), testId('meet-layout'), [ROOM])
const prejoin = () => MeetingPrejoinHarness.at(ember(), testId('inlay-meeting-prejoin'), [ROOM])
const call = () => MeetingCallHarness.at(ember(), testId('inlay-meeting-call'), [ROOM])
const panel = () => MeetingPanelHarness.at(ember(), testId('inlay-meeting-panel'), [ROOM])
const menu = () => MeetPresentMenuHarness.at(ember(), testId('meet-present-menu'))
const bar = () => MeetPresenterBarHarness.at(ember(), testId('meet-presenter-bar'), [ROOM])
const stage = () => MeetStageHarness.at(ember(), testId('meet-stage'), [ROOM])
const question = () => MeetTakeOverHarness.at(ember(), testId('meet-take-over'))
const button = (name: string) => InlayHarness.at(ember(), role('button', { name }))
const tab = (name: string) => InlayHarness.at(ember(), role('tab', { name }))
/** The name of the tab of a new document. A new poll has no question yet, so its tab says so. */
const tabOf = (title: string) => (title === 'Poll' ? 'Poll Draft' : title)
const part = (id: string) => InlayHarness.at(ember(), testId(id))
const presentControl = () => part('meet-present')

/** Waits until `read` gives `wanted`. A change of the meeting shows after some renders. */
async function eventually<T>(read: () => Promise<T> | T, wanted: T, what: string): Promise<void> {
  let value = await read()
  for (let tries = 0; tries < 100 && JSON.stringify(value) !== JSON.stringify(wanted); tries++) {
    await new Promise(done => setTimeout(done, 50))
    value = await read()
  }
  if (JSON.stringify(value) !== JSON.stringify(wanted))
    throw new Error(`${what}: ${JSON.stringify(value)}, not ${JSON.stringify(wanted)}`)
}

/** A kind on the stage (decision 12): a part of its content that a screen reader reads. */
interface StageKind {
  /** The name of the start control: `New <name>`. */
  name: string
  /** The title of the tab of the document. */
  title: string
  /** A part of the content, by role or by text, and the text that a screen reader reads there. */
  part: Selector
  reads: string
  /** Writes the content before the presentation: a new document has nothing in it. */
  fill?: (handle: DocHandle) => void
}

const STAGE_KINDS: readonly StageKind[] = [
  {
    name: 'doc',
    title: 'Doc',
    fill: seedDocs,
    part: role('heading', { name: 'Plan for the quarter' }),
    reads: 'Plan for the quarter',
  },
  {
    name: 'board',
    title: 'Board',
    part: text('Ship the demos'),
    reads: 'Ship the demos',
    fill: handle =>
      board(openDoc(handle, 'board'), { lane: 'status' }).add({
        id: 'c1',
        title: 'Ship the demos',
        status: 'todo',
      }),
  },
  {
    name: 'slides',
    title: 'Slides',
    fill: seedSlides,
    part: text('Two people edit this deck at the same time.'),
    reads: 'Two people edit this deck at the same time.',
  },
  {
    name: 'sheet',
    title: 'Sheet',
    // The new sheet has its rows and columns, so only the cells of the sample go in.
    fill: handle =>
      writeSheetOps(
        handle,
        budgetOps().filter(({ type }) => type !== 'addSheet'),
      ),
    part: role('gridcell', { name: 'Laptops' }),
    reads: 'Laptops',
  },
  {
    name: 'outline',
    title: 'Outline',
    fill: seedOutline,
    part: role('treeitem', { name: 'Plan the release' }),
    reads: 'Plan the release',
  },
  {
    name: 'whiteboard',
    title: 'Whiteboard',
    fill: seedWhiteboard,
    part: text('Read the bank feed each morning'),
    reads: 'Read the bank feed each morning',
  },
  {
    name: 'code',
    title: 'Code',
    fill: seedCode,
    // The colours of the syntax split a line in parts: this is the part of a string.
    part: text("'./math.js'"),
    reads: "'./math.js'",
  },
  { name: 'map', title: 'Map', fill: seedMap, part: text('Lunch'), reads: 'Lunch' },
  {
    name: 'poll',
    title: 'Poll',
    part: text('Which day for lunch?'),
    reads: 'Which day for lunch?',
    // The page makes a poll with no question.
    fill: handle =>
      openDoc(handle, 'poll').setup('Which day for lunch?', [
        { id: 'tue', label: 'Tuesday' },
        { id: 'thu', label: 'Thursday' },
      ]),
  },
  {
    name: 'form',
    title: 'Form',
    fill: seedForm,
    // The sample of a form has questions now, and not the two fields "Title" and "Place".
    part: role('textbox', { name: 'Where do we eat?' }),
    reads: 'Noodle House',
  },
]

/** The bytes of `bytes`, as text that a test can compare. */
const bytesOf = (bytes: Uint8Array) => Array.from(bytes).join(',')

module('Acceptance | the meet page | present a document on the stage', function (hooks) {
  setupApplicationTest(hooks)

  let docs: FakeDocs
  let location: MeetLocation

  hooks.beforeEach(function () {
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
    delete (globalThis as Record<string, unknown>)['JOINERY_DEVICE_POSTURE']
    window.dispatchEvent(new Event('resize'))
  })

  /** The meeting of the room, as a different person has it. */
  const meeting = (): Meeting => {
    const handle = docs.handles.get('meeting')
    if (!handle) throw new Error('The page did not open the meeting.')
    return openDoc(handle, 'meeting')
  }
  const documentOf = (title: string) => {
    const found = meeting()
      .documents()
      .find(document => document.title === title)
    if (!found) throw new Error(`The meeting has no document "${title}".`)
    return found
  }
  /** Ana Lima presents the document `title`. */
  const anaPresents = async (title: string) => {
    meeting().present({ user: ANA, name: 'Ana Lima', document: documentOf(title).id, at: 1 })
    await settled()
  }
  const anaStops = async () => {
    meeting().stopPresenting(ANA)
    await settled()
  }

  /** Joins the call of the room as Ben Okafor, in `mode`. */
  async function joinAs(name: string, mode = 'workspace') {
    location.setHash(mode === 'grid' ? ROOM_HASH : `${ROOM_HASH}&mode=${mode}`)
    await visit('/meet')
    await prejoin().self.waitFor('visible', { timeout: TIMEOUT })
    await prejoin().fillName(name)
    await prejoin().join()
    await call().self.waitFor('visible', { timeout: TIMEOUT })
  }

  /** Makes a Slides and a Board document in the workspace, and opens Slides. */
  async function makeSlidesAndBoard() {
    await button('New slides').self.click()
    await tab('Slides').self.waitFor('visible', { timeout: TIMEOUT })
    const deck = docs.handles.get(documentOf('Slides').doc)
    if (!deck) throw new Error('The page did not open Slides.')
    seedSlides(deck)
    await settled()
    await button('New document').self.click()
    await button('New board').self.click()
    await tab('Board').self.waitFor('visible', { timeout: TIMEOUT })
    await tab('Slides').self.click()
    await part('meet-document').self.waitFor('visible', { timeout: TIMEOUT })
    await eventually(() => part('meet-document').self.attribute('data-kind'), 'slides', 'The tab')
  }

  test('criteria 1 and 19: Present lists the documents and the screen, and the names are Invite and Present', async function () {
    await joinAs('Ben Okafor')
    await makeSlidesAndBoard()
    await part('meet-share').text.should.equal('Invite')
    await presentControl().text.should.equal('Present')
    await eventually(() => presentControl().self.attribute('aria-label'), 'Present', 'aria-label')
    await call().controls.should.deep.equal([
      'Camera',
      'Present',
      'Hand',
      'React',
      'Panel',
      'More',
      'Leave',
    ])
    await presentControl().self.click()
    await menu().self.waitFor('visible', { timeout: TIMEOUT })
    await menu().rows.should.deep.equal([
      'Slides: Slides, open now',
      'Board: Board',
      'Your screen: Your browser asks which window',
    ])
    await a11yAudit()
    await presentControl().self.press('Escape')
    await menu().should.be.absent()
  })

  test('with no document in the meeting, the menu has only the screen row', async function () {
    await joinAs('Ben Okafor')
    await presentControl().self.click()
    await menu().rows.should.deep.equal(['Your screen: Your browser asks which window'])
  })

  test('criterion 2: a choice of Slides writes the presentation, and shows the bar, the LIVE mark and the pressed control', async function () {
    await joinAs('Ben Okafor')
    await makeSlidesAndBoard()
    await eventually(() => presentControl().self.attribute('aria-pressed'), 'false', 'aria-pressed')
    await presentControl().self.click()
    await menu().choose('Slides')
    await menu().should.be.absent()
    await bar().self.waitFor('visible', { timeout: TIMEOUT })
    const presentation = meeting().presentation()
    if (presentation?.name !== 'Ben Okafor' || presentation.document !== documentOf('Slides').id)
      throw new Error(`The meeting has: ${JSON.stringify(presentation)}`)
    await bar().message.should.equal('You present Slides. No other person is in the meeting.')
    await bar().buttons.should.deep.equal(['Tools', 'Stop presenting'])
    await part('meet-live').text.should.equal('LIVE')
    await tab('Slides LIVE').self.waitFor('visible', { timeout: TIMEOUT })
    await eventually(() => presentControl().self.attribute('aria-pressed'), 'true', 'aria-pressed')
    // criterion 17: the tile of the presenter has the mark.
    await call().presenting.should.deep.equal(['You'])
    await call().presentingMark.should.equal('Presenting')
    await part('meet-announce').text.should.equal('You present Slides.')
    await a11yAudit()
    // The row of the presented document stops the presentation.
    await presentControl().self.click()
    await menu().rows.should.deep.equal([
      'Slides: Stop presenting',
      'Board: Board',
      'Your screen: Your browser asks which window',
    ])
    await menu().choose('Slides')
    await bar().should.be.absent()
    await part('meet-live').should.be.absent()
    await eventually(() => meeting().presentation(), null, 'The presentation')
    await part('meet-announce').text.should.equal('You stopped presenting.')
  })

  test('criteria 7 and 8: a second tab keeps the presentation, and "Present this document" changes it', async function () {
    await joinAs('Ben Okafor')
    await makeSlidesAndBoard()
    await panel().open('Docs')
    await panel().present('Slides')
    await bar().self.waitFor('visible', { timeout: TIMEOUT })
    await tab('Board').self.click()
    await eventually(
      () => bar().message(),
      'You present Slides. No other person is in the meeting.',
      'The bar of the presenter',
    )
    await bar().buttons.should.deep.equal(['Present Board', 'Stop presenting'])
    if (meeting().presentation()?.document !== documentOf('Slides').id)
      throw new Error('A different tab changed the presentation.')
    await a11yAudit()
    await bar().presentThis()
    await eventually(
      () => meeting().presentation()?.document,
      documentOf('Board').id,
      'The presented document',
    )
    await bar().message.should.equal('You present Board. No other person is in the meeting.')
    await bar().buttons.should.deep.equal(['Tools', 'Stop presenting'])
    await bar().stop()
    await bar().should.be.absent()
  })

  test('criteria 3, 18 and 20: a presentation of a different person puts the page on the stage', async function () {
    await joinAs('Ben Okafor')
    await makeSlidesAndBoard()
    await anaPresents('Slides')
    await stage().self.waitFor('visible', { timeout: TIMEOUT })
    await eventually(() => stage().state(), 'shown', 'The stage')
    await stage().title.should.equal('Ana is presenting Slides.')
    await stage().place.should.equal('Slide 1 of 3.')
    await stage().mark.should.equal('You can look, not edit.')
    await stage().kind.should.equal('slides')
    await stage().slideTitle.should.equal('Intro')
    // The document tabs and the tools do not show.
    await tab('Board').should.be.absent()
    await button('New document').should.be.absent()
    await button('New slide').should.be.absent()
    await stage().controls.should.equal(0)
    // The modes do not show: Look around is the way out.
    for (const name of ['Grid', 'Stage', 'Workspace']) await tab(name).should.be.absent()
    await layout().state.should.equal('workspace')
    // In the Docs tab of the panel, the Open buttons are disabled.
    await panel().open('Docs')
    await panel().canOpen('Slides').should.be.false()
    await panel().canOpen('Board').should.be.false()
    await panel().canPresent('Board').should.be.true()
    await part('meet-announce').text.should.equal('Ana Lima presents Slides.')
    // The page has no Follow control.
    const names = await InlayHarness.at(ember(), ROOM).self.text()
    if (/follow/iu.test(names)) throw new Error('The page has a text with "Follow".')
    await panel().hasFollow.should.be.false()
    await a11yAudit()
    await anaStops()
    await stage().should.be.absent()
    await part('meet-announce').text.should.equal('Ana Lima stopped presenting.')
    // The workspace has its document and no Follow control of the deck.
    await tab('Slides').self.waitFor('visible', { timeout: TIMEOUT })
    const workspace = await InlayHarness.at(ember(), ROOM).self.text()
    if (/follow/iu.test(workspace)) throw new Error('The workspace has a text with "Follow".')
  })

  test('criteria 4 and 6: the stage is read-only, and a change of the presenter shows', async function () {
    await joinAs('Ben Okafor')
    await makeSlidesAndBoard()
    await anaPresents('Slides')
    await eventually(() => stage().state(), 'shown', 'The stage')
    await stage().kind.should.equal('slides')
    const title = InlayHarness.at(ember(), role('textbox', { name: 'Slide title' }), [ROOM])
    if ((await title.self.attribute('readonly')) === null)
      throw new Error('A person can change the title of the slide on the stage.')
    const text = InlayHarness.at(ember(), role('textbox', { name: 'Slide of Ben Okafor' }), [ROOM])
    await eventually(() => text.self.attribute('contenteditable'), 'false', 'contenteditable')
    await eventually(() => text.self.attribute('aria-readonly'), 'true', 'aria-readonly')
    // The presenter changes the title of the slide: the stage shows it.
    const slides = docs.handles.get(documentOf('Slides').doc)
    if (!slides) throw new Error('The page did not open the slides.')
    openDoc(slides, 'slides').patch('intro', { title: 'The plan of Ana' })
    await settled()
    await eventually(() => stage().slideTitle(), 'The plan of Ana', 'The title on the stage')
  })

  test('criterion 9: the end of a presentation puts back the grid mode', async function () {
    await joinAs('Ben Okafor')
    await makeSlidesAndBoard()
    await tab('Grid').self.click()
    await layout().state.should.equal('grid')
    await button('Panel').self.click()
    await panel().should.be.absent()
    await anaPresents('Board')
    await stage().self.waitFor('visible', { timeout: TIMEOUT })
    await layout().state.should.equal('workspace')
    await anaStops()
    await stage().should.be.absent()
    await layout().state.should.equal('grid')
    await panel().should.be.absent()
    for (const name of ['Grid', 'Stage', 'Workspace'])
      if ((await tab(name).self.attribute('aria-disabled')) === 'true')
        throw new Error(`The mode tab ${name} is disabled after the stage.`)
  })

  test('criterion 9: the end of a presentation puts back the workspace and its open document', async function () {
    await joinAs('Ben Okafor')
    await makeSlidesAndBoard()
    await tab('Board').self.click()
    await eventually(() => part('meet-document').self.attribute('data-kind'), 'board', 'The tab')
    await anaPresents('Slides')
    await eventually(() => stage().state(), 'shown', 'The stage')
    await anaStops()
    await stage().should.be.absent()
    await layout().state.should.equal('workspace')
    await eventually(() => part('meet-document').self.attribute('data-kind'), 'board', 'data-kind')
    await eventually(() => tab('Board').self.attribute('aria-selected'), 'true', 'aria-selected')
  })

  test('criteria 10 and 11: the take-over question, Cancel, Esc, the end of the presentation, and "Present Board"', async function () {
    await joinAs('Ben Okafor')
    await makeSlidesAndBoard()
    await anaPresents('Slides')
    await eventually(() => stage().state(), 'shown', 'The stage')
    await presentControl().self.click()
    await menu().rows.should.deep.equal([
      'Slides: Slides',
      'Board: Board',
      'Your screen: Your browser asks which window',
    ])
    await menu().choose('Board')
    await question().self.waitFor('visible', { timeout: TIMEOUT })
    await question().title.should.equal('Ana Lima presents now')
    await question().question.should.equal(
      'If you present Board, the presentation of Ana stops. Each person then sees Board.',
    )
    await question().buttons.should.deep.equal(['Cancel', 'Present Board'])
    await a11yAudit()
    // Cancel keeps the stage.
    await question().cancel()
    await question().should.be.absent()
    await stage().title.should.equal('Ana is presenting Slides.')
    if (meeting().presentation()?.user !== ANA) throw new Error('Cancel changed the presenter.')
    // Esc closes the question, and the person stays on the stage.
    await panel().open('Docs')
    await panel().present('Board')
    await question().self.waitFor('visible', { timeout: TIMEOUT })
    await question().self.press('Escape')
    await question().should.be.absent()
    await stage().self.waitFor('visible', { timeout: TIMEOUT })
    // The screen row asks about "your screen".
    await presentControl().self.click()
    await menu().chooseScreen()
    await question().question.should.equal(
      'If you present your screen, the presentation of Ana stops. Each person then sees your screen.',
    )
    // criterion 11: the presentation stops while the question shows, so the question closes.
    await anaStops()
    await question().should.be.absent()
    await stage().should.be.absent()
    // "Present Board" makes this person the presenter.
    await anaPresents('Slides')
    await eventually(() => stage().state(), 'shown', 'The stage')
    await presentControl().self.click()
    await menu().choose('Board')
    await question().confirm()
    await question().should.be.absent()
    await stage().should.be.absent()
    await bar().self.waitFor('visible', { timeout: TIMEOUT })
    await bar().message.should.equal('You present Board. No other person is in the meeting.')
    const presentation = meeting().presentation()
    if (presentation?.name !== 'Ben Okafor' || presentation.document !== documentOf('Board').id)
      throw new Error(`The meeting has: ${JSON.stringify(presentation)}`)
    await eventually(() => part('meet-document').self.attribute('data-kind'), 'board', 'The tab')
    // Ana takes the presentation back: this page goes to the stage.
    await anaPresents('Slides')
    await stage().self.waitFor('visible', { timeout: TIMEOUT })
    await bar().should.be.absent()
  })

  test('criterion 13: a person who joins during a presentation is on the stage', async function () {
    await joinAs('Ben Okafor')
    await makeSlidesAndBoard()
    await anaPresents('Slides')
    await eventually(() => stage().state(), 'shown', 'The stage')
    // Chidi opens the link of the room in the grid mode, and joins.
    await visit('/')
    await joinAs('Chidi Mensah', 'grid')
    await stage().self.waitFor('visible', { timeout: TIMEOUT })
    await eventually(() => stage().state(), 'shown', 'The stage')
    await stage().title.should.equal('Ana is presenting Slides.')
    await layout().state.should.equal('workspace')
    await anaStops()
    await layout().state.should.equal('grid')
  })

  test('Look around leaves the stage, keeps the presentation, and has a way back', async function () {
    await joinAs('Ben Okafor')
    await makeSlidesAndBoard()
    await tab('Board').self.click()
    await anaPresents('Slides')
    await eventually(() => stage().state(), 'shown', 'The stage')
    await stage().lookAround()
    await stage().should.be.absent()
    await part('meet-around').text.should.contain('Ana is presenting Slides.')
    // The modes and the documents are there again. The presentation goes on.
    await tab('Workspace').self.waitFor('visible', { timeout: TIMEOUT })
    await eventually(() => part('meet-document').self.attribute('data-kind'), 'board', 'The tab')
    if (meeting().presentation()?.user !== ANA) throw new Error('The presentation stopped.')
    // The presented document cannot change here: the page says where to see it.
    await tab('Slides').self.click()
    await part('meet-document').should.be.absent()
    await a11yAudit()
    // Ana presents a different document: the person stays where they are.
    await anaPresents('Board')
    await part('meet-around').text.should.contain('Ana is presenting Board.')
    await stage().should.be.absent()
    await button('Back to the presentation').self.click()
    await eventually(() => stage().state(), 'shown', 'The stage')
    await stage().title.should.equal('Ana is presenting Board.')
    await stage().lookAround()
    await anaStops()
    await part('meet-around').should.be.absent()
  })

  test('criterion 14: a screen share stops the presentation of the same person', async function () {
    await joinAs('Ben Okafor')
    await makeSlidesAndBoard()
    await presentControl().self.click()
    await menu().choose('Slides')
    await bar().self.waitFor('visible', { timeout: TIMEOUT })
    await presentControl().self.click()
    await menu().chooseScreen()
    await bar().should.be.absent()
    await eventually(() => meeting().presentation(), null, 'The presentation')
    await eventually(() => presentControl().self.attribute('aria-pressed'), 'true', 'aria-pressed')
    await presentControl().self.click()
    await menu().rows.should.deep.equal([
      'Slides: Slides, open now',
      'Board: Board',
      'Your screen: Stop sharing',
    ])
  })

  test('criterion 15: the relay does not give the presented document, and Retry opens it', async function () {
    await joinAs('Ben Okafor')
    await makeSlidesAndBoard()
    // A second visit: the page has no open document, and the relay refuses the slides.
    await visit('/')
    docs.refuse.add(documentOf('Slides').doc)
    await joinAs('Chidi Mensah', 'grid')
    await anaPresents('Slides')
    await stage().self.waitFor('visible', { timeout: TIMEOUT })
    await eventually(() => stage().state(), 'failed', 'The stage')
    await stage().message.should.equal('The relay did not give the document. Retry')
    await stage().title.should.equal('Ana is presenting Slides.')
    await a11yAudit()
    docs.refuse.clear()
    await stage().retry()
    await eventually(() => stage().state(), 'shown', 'The stage')
    await stage().kind.should.equal('slides')
  })

  test('criterion 16: each of the 10 kinds shows on the stage with no tools, and a person cannot change it', async function () {
    await joinAs('Ben Okafor')
    const KINDS = [
      ['doc', 'Doc', 'text'],
      ['board', 'Board', 'board'],
      ['slides', 'Slides', 'slides'],
      ['sheet', 'Sheet', 'sheet'],
      ['outline', 'Outline', 'outline'],
      ['whiteboard', 'Whiteboard', 'whiteboard'],
      ['code', 'Code', 'code'],
      ['map', 'Map', 'map'],
      ['poll', 'Poll', 'poll'],
      ['form', 'Form', 'form'],
    ] as const
    for (const [index, [name, title]] of KINDS.entries()) {
      if (index > 0) await button('New document').self.click()
      await button(`New ${name}`).self.click()
      await tab(tabOf(title)).self.waitFor('visible', { timeout: TIMEOUT })
    }
    for (const [, title, kind] of KINDS) {
      await anaPresents(title)
      await eventually(() => stage().kind(), kind, `The stage of ${title}`)
      await stage().title.should.equal(`Ana is presenting ${title}.`)
      await stage().mark.should.equal('You can look, not edit.')
      // The sheet loads in a worker after the stage shows: count its controls after the load.
      if (kind === 'sheet')
        await eventually(
          async () => (await stage().reads(role('grid'))).length > 0,
          true,
          'The grid of Sheet on the stage',
        )
      await eventually(() => stage().controls(), 0, `The controls of ${title} on the stage`)
    }
    await a11yAudit()
  })

  // Decision 12: a screen reader reads the content of each kind on the stage, and the keyboard
  // and the pointer of the audience do not change the shared document.
  for (const kind of STAGE_KINDS) {
    test(`decision 12: a screen reader reads ${kind.title} on the stage, and the audience cannot change it`, async function () {
      await joinAs('Ben Okafor')
      await button(`New ${kind.name}`).self.click()
      await tab(tabOf(kind.title)).self.waitFor('visible', { timeout: TIMEOUT })
      const handle = docs.handles.get(documentOf(kind.title).doc)
      if (!handle) throw new Error(`The page did not open ${kind.title}.`)
      kind.fill?.(handle)
      await anaPresents(kind.title)
      await eventually(() => stage().state(), 'shown', 'The stage')
      await eventually(() => stage().reads(kind.part), [kind.reads], `The content of ${kind.title}`)
      // The stray write of a person in the audience goes to each person: the document is the same.
      const before = bytesOf(handle.encodeStateVector())
      await stage().tryToChange()
      await settled()
      await stage().state.should.equal('shown')
      if (bytesOf(handle.encodeStateVector()) !== before)
        throw new Error(`The audience changed ${kind.title} on the stage.`)
    })
  }
})
