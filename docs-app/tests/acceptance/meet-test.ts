import { module, test } from 'qunit'
import { setupApplicationTest } from 'docs-app/tests/helpers'
import {
  currentRouteName,
  currentURL,
  fillIn,
  settled,
  triggerEvent,
  visit,
} from '@ember/test-helpers'
import Service from '@ember/service'
import { label, role, testId } from '@harnessed-ts/core'
import { ember } from '@harnessed-ts/ember'
import {
  InlayHarness,
  MeetingCallHarness,
  MeetingPrejoinHarness,
  MeetingSetupHarness,
} from '@inlay-ts/test-support'
import { createDoc, openDoc } from '@inlay-ts/core'
import { VOICE_ERRORS } from '@inlay-ts/ember'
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
  back() {}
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
  /** The names of the documents that the page opened, in order. */
  opened: string[] = []
  open(_url: string, _room: string, doc: string) {
    this.opened.push(doc)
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

/** A desktop: a wide window with a mouse. The controls of the page are then in place. */
const DESKTOP = {
  ...CLOSED_DUO,
  installed: false,
  outerWidth: 1440,
  outerHeight: 900,
  innerWidth: 1440,
  innerHeight: 900,
  screenWidth: 1440,
  screenHeight: 900,
  finePointer: true,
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

/** The room of the page, with the livery of the room in its style. */
class MeetRoomHarness extends InlayHarness {
  /** The value of `--inlay-meeting-<name>` in the style of the room, or null. */
  async livery(name: string): Promise<string | null> {
    const style = (await this.self.attribute('style')) ?? ''
    return (
      new RegExp(`(?:^|;)\\s*--inlay-meeting-${name}:\\s*([^;]+)`).exec(style)?.[1]?.trim() ?? null
    )
  }

  /** `room` when the room has the livery of its meeting. */
  async liveryFrom(): Promise<string | null> {
    return this.self.attribute('data-livery')
  }
}
const room = () => MeetRoomHarness.at(ember(), ROOM)
const brand = () => InlayHarness.at(ember(), testId('meet-brand'))
const setupPage = () => MeetingSetupHarness.at(ember(), testId('inlay-meeting-setup'), [ROOM])

const ROOM_HASH = '#room=3f0c2a4e-1b5d-4c6f-8a7b-9d0e1f2a3b4c'
const layout = () => InlayHarness.at(ember(), testId('meet-layout'), [ROOM])
const panel = () => MeetingPanelHarness.at(ember(), testId('inlay-meeting-panel'), [ROOM])
const prejoin = () => MeetingPrejoinHarness.at(ember(), testId('inlay-meeting-prejoin'), [ROOM])
const call = () => MeetingCallHarness.at(ember(), testId('inlay-meeting-call'), [ROOM])
const meetingLink = () => InlayHarness.at(ember(), label('Meeting link'))

/** Waits until the field of the link on the join screen shows `link`, with no `https://`. */
async function linkIs(full: string) {
  const link = full.replace(/^https:\/\//, '')
  await meetingLink().self.waitFor('visible', { timeout: TIMEOUT })
  for (let tries = 0; tries < 50; tries++) {
    if ((await meetingLink().self.inputValue()) === link) return
    await new Promise(done => setTimeout(done, 50))
  }
  throw new Error(`The link is ${await meetingLink().self.inputValue()}, not ${link}.`)
}
/** Waits until the URL of the app agrees with `wanted`. */
async function urlIs(wanted: RegExp) {
  for (let tries = 0; tries < 100; tries++) {
    if (wanted.test(currentURL())) return
    await new Promise(done => setTimeout(done, 50))
  }
  throw new Error(`The URL is ${currentURL()}, not ${wanted}.`)
}
const button = (name: string) => InlayHarness.at(ember(), role('button', { name }))
const textbox = (name: string) => InlayHarness.at(ember(), label(name))
const hint = () => InlayHarness.at(ember(), testId('meet-home-hint'))
const offline = () => InlayHarness.at(ember(), testId('meet-offline'), [ROOM])

const MEET = 'https://meet.inlay.ember-workbench.dev'

/** The short links of the relay, in memory: one code for each room. `failing` refuses each one. */
class FakeLinks extends Service {
  origin = MEET
  atRoot = true
  failing = false
  codes = new Map<string, string>()
  cards: { room: string; title: string }[] = []
  async create(_relay: string, card: { room: string; title: string }) {
    if (this.failing) throw new Error('The relay made no code.')
    this.cards.push(card)
    const known = [...this.codes].find(([, room]) => room === card.room)?.[0]
    if (known) return known
    const code = ['kqz-mwtr-pfa', 'bcd-fghj-kmn', 'pqr-stuv-wxy'][this.codes.size] ?? 'zzz-zzzz-zzz'
    this.codes.set(code, card.room)
    return code
  }
  async find(_relay: string, code: string) {
    const room = this.codes.get(code)
    return room ? { code, room, title: '', brand: '', colours: {}, image: false } : undefined
  }
}

/** The relay gives no document. */
class NoDocs extends Service {
  open() {
    return Promise.resolve(null)
  }
}

/** Checks the camera and joins the call of the room. The relay is dead, so the call stays in `joining`. */
async function join() {
  await prejoin().self.waitFor('visible', { timeout: TIMEOUT })
  await prejoin().fillName('Ana Lima')
  await prejoin().join()
  await call().self.waitFor('visible', { timeout: TIMEOUT })
}

module('Acceptance | the meet page', function (hooks) {
  setupApplicationTest(hooks)

  hooks.beforeEach(function () {
    this.owner.register('service:demo-location', MeetLocation)
    this.owner.register('service:demo-media', FakeMedia)
    this.owner.register('service:meet-docs', FakeDocs)
    this.owner.register('service:meet-links', FakeLinks)
    // A test browser on a CI runner has no mouse, so Joinery takes it for a phone.
    setPosture(DESKTOP)
  })

  hooks.afterEach(() => {
    setPosture(undefined)
    // The page keeps the name of the person for the next visit.
    window.localStorage.removeItem('inlay-meet-name')
  })

  test('the name is empty until the person gives it, and the page keeps it for next time', async function () {
    this.owner.lookup('service:demo-location').setHash(ROOM_HASH)
    await visit('/meet')
    await prejoin().self.waitFor('visible', { timeout: TIMEOUT })
    await prejoin().name.should.equal('')
    await prejoin().join()
    await prejoin().nameProblem.should.equal('Type your name.')
    await call().should.be.absent()
    await prejoin().fillName('Ray Kim')
    await prejoin().join()
    await call().self.waitFor('visible', { timeout: TIMEOUT })
    await visit('/')
    await visit('/meet')
    await prejoin().self.waitFor('visible', { timeout: TIMEOUT })
    await prejoin().name.should.equal('Ray Kim')
  })

  test('on the closed iPhone Duo, the rail leaves room for the island while a person is in the call', async function () {
    setPosture(CLOSED_DUO)
    this.owner.lookup('service:demo-location').setHash(ROOM_HASH)
    await visit('/meet')
    await prejoin().self.waitFor('visible', { timeout: TIMEOUT })
    await shell().railTop.should.equal('174px')
    await prejoin().fillName('Ana Lima')
    await prejoin().join()
    await call().self.waitFor('visible', { timeout: TIMEOUT })
    // the camera is on, so the system makes the island larger
    await shell().railTop.should.equal('226px')
    // the controls of the call are in the rail, not in the call view
    await button('Leave').self.click()
    await button('Join again').self.waitFor('visible', { timeout: TIMEOUT })
    await shell().railTop.should.equal('174px')
    await a11yAudit()
  })

  test('a person starts a room and gets its link, with no guide chrome', async function () {
    await visit('/meet')
    await button('Start now').self.waitFor('visible', { timeout: TIMEOUT })
    await button('Start now').self.click()
    // The field shows the short link of the room, when the relay gives it.
    await meetingLink().self.waitFor('visible', { timeout: TIMEOUT })
    await linkIs(`${MEET}/kqz-mwtr-pfa`)
    await InlayHarness.at(ember(), role('navigation', { name: 'Guide' })).should.be.absent()
    await a11yAudit()
  })

  test('a person sets up a meeting with the agent or by hand, and goes back to the start', async function () {
    await visit('/meet')
    await button('Plan one').self.waitFor('visible', { timeout: TIMEOUT })
    await button('Plan one').self.click()
    const setup = setupPage()
    await setup.self.waitFor('visible', { timeout: TIMEOUT })
    // The interview of the agent first, and no library of documents to link.
    await setup.mode.should.equal('agent')
    await setup.hasModeSwitch.should.be.true()
    await setup.hasInterview.should.be.true()
    await setup.hasForm.should.be.false()
    await setup.progress.should.equal('Still needed: the name, the time and the agenda')
    await a11yAudit()
    await setup.chooseMode('By hand')
    await setup.mode.should.equal('hand')
    await setup.hasInterview.should.be.false()
    await setup.hasLinkControl.should.be.false()
    await prejoin().should.be.absent()
    await a11yAudit()
    await button('Back').self.click()
    await setup.should.be.absent()
    await button('Start now').self.waitFor('visible', { timeout: TIMEOUT })
  })

  test('a message in the box of the start screen opens the setup with the meeting so far', async function () {
    await visit('/meet')
    const box = textbox('Or describe it')
    await box.self.waitFor('visible', { timeout: TIMEOUT })
    await box.self.fill(
      'Board review, Tuesday 2 March at 14:30 for an hour. Agenda: budget, questions 10',
    )
    await button('Send to the agent').self.click()
    const setup = setupPage()
    await setup.self.waitFor('visible', { timeout: TIMEOUT })
    await setup.mode.should.equal('agent')
    await setup.summary.should.contain('Name Board review')
    await setup.summaryItems.should.deep.equal(['Budget 5 min', 'Questions 10 min'])
    await setup.progress.should.equal('Ready to check')
    await a11yAudit()
  })

  test('Enter that ends a word of an input method does not send the box of the start screen', async function (assert) {
    await visit('/meet')
    const box = document.querySelector<HTMLTextAreaElement>('#meet-home-message')!
    await fillIn(box, '会議')
    await triggerEvent(box, 'keydown', { key: 'Enter', isComposing: true })
    // Safari ends the word before this event, and gives it the key code of an input method.
    await triggerEvent(box, 'keydown', { key: 'Enter', keyCode: 229 })
    assert.dom('#meet-home-message').hasValue('会議')
  })

  test('the microphone of the start screen says so when the browser gives it no microphone', async function () {
    await visit('/meet')
    const speak = button('Speak')
    await speak.self.waitFor('visible', { timeout: TIMEOUT })
    await hint().text.should.equal('Type, or select the microphone and talk. Enter sends.')
    // The fake camera has no audio track: the page has no microphone.
    await speak.self.click()
    await hint().text.should.equal(VOICE_ERRORS.microphone)
    await button('Send to the agent').self.waitFor('visible', { timeout: TIMEOUT })
    await a11yAudit()
  })

  test('"Open the room" writes the setup into a new room, and a guest of the link sees it', async function () {
    const docs = this.owner.lookup('service:meet-docs')
    if (!(docs instanceof FakeDocs)) throw new Error('The test has no documents in memory.')
    const links = this.owner.lookup('service:meet-links') as unknown as FakeLinks
    await visit('/meet')
    await button('Plan one').self.waitFor('visible', { timeout: TIMEOUT })
    await button('Plan one').self.click()
    const setup = setupPage()
    await setup.self.waitFor('visible', { timeout: TIMEOUT })
    await setup.chooseMode('By hand')
    await setup.fillName('Board review')
    await setup.fillDate('2027-03-02')
    await setup.fillStart('14:30')
    await setup.chooseLength('60 minutes')
    await setup.chooseZone('Denver')
    for (const item of ['Minutes of the last meeting', 'Budget', 'Questions'])
      await setup.addAgendaItem(item)
    await setup.addDocument('Slides', 'Budget deck')
    await setup.fillBrand('Acme Legal')
    await setup.pasteColours('#1e3a5f #fbf8f3')
    await setup.chooseCorners('Round, 14 px')
    await setup.chooseFont('Georgia, serif')
    await setup.openRoom()

    // The host: the join screen of the new room, with the name, the time and the livery.
    await prejoin().self.waitFor('visible', { timeout: TIMEOUT })
    await prejoin().meetingTitle.should.equal('Board review')
    await prejoin().meetingWhen.should.equal('Tue Mar 2, 2:30 to 3:30 PM Mountain')
    // The room has its short link, or its id until the relay gives the link.
    await urlIs(/^\/kqz-mwtr-pfa(\?|$)/)
    await room().liveryFrom.should.equal('room')
    await room().livery('accent').should.equal('#1e3a5f')
    await room().livery('radius').should.equal('14px')
    await brand().text.should.equal('Acme Legal')

    // The share sheet: the short link, the calendar, and Go to the room.
    const sheet = InlayHarness.at(ember(), testId('meet-share-sheet'))
    await sheet.self.waitFor('visible', { timeout: TIMEOUT })
    await InlayHarness.at(
      ember(),
      role('heading', { name: 'Invite to Board review' }),
    ).self.waitFor('visible')
    await InlayHarness.at(ember(), testId('meet-share-when')).text.should.equal(
      'Tue Mar 2, 2:30 to 3:30 PM Mountain',
    )
    const shared = InlayHarness.at(ember(), testId('meet-share-link'))
    for (
      let tries = 0;
      tries < 50 &&
      (await shared.self.inputValue()) !== 'meet.inlay.ember-workbench.dev/kqz-mwtr-pfa';
      tries++
    )
      await new Promise(done => setTimeout(done, 50))
    if ((await shared.self.inputValue()) !== 'meet.inlay.ember-workbench.dev/kqz-mwtr-pfa')
      throw new Error(`The sheet has no short link: ${await shared.self.inputValue()}`)
    const google = new URL(
      (await InlayHarness.at(ember(), testId('meet-share-google')).self.attribute('href')) ?? '',
    )
    if (google.searchParams.get('dates') !== '20270302T213000Z/20270302T223000Z')
      throw new Error(`The Google link has the wrong time: ${google.search}`)
    if (google.searchParams.get('location') !== `${MEET}/kqz-mwtr-pfa`)
      throw new Error(`The Google link has no short link: ${google.search}`)
    const outlook = await InlayHarness.at(ember(), testId('meet-share-outlook')).self.attribute(
      'href',
    )
    if (!outlook?.startsWith('https://outlook.office.com/calendar/0/deeplink/compose?'))
      throw new Error(`The Outlook link is wrong: ${outlook}`)
    await InlayHarness.at(ember(), testId('meet-share-ics')).self.waitFor('visible')
    // The relay got the card of the meeting.
    if (links.cards.at(-1)?.title !== 'Board review')
      throw new Error('The relay got no card of the meeting.')
    await a11yAudit()
    await button('Go to the room').self.click()
    await sheet.should.be.absent()
    // The new document of the setup is a document of the room, as the workspace makes them.
    const made = docs.opened.filter(name => name !== 'meeting')
    if (made.length !== 1 || !/^d-[a-z0-9]{8}$/.test(made[0] ?? ''))
      throw new Error(`The room has no new document: ${made.join(', ')}`)
    await a11yAudit()

    // A guest opens the link: a new page on the same room.
    await visit('/')
    await visit('/kqz-mwtr-pfa')
    await prejoin().self.waitFor('visible', { timeout: TIMEOUT })
    await prejoin().meetingTitle.should.equal('Board review')
    await prejoin().meetingWhen.should.equal('Tue Mar 2, 2:30 to 3:30 PM Mountain')
    await room().livery('background').should.equal('#fbf8f3')
    await room().livery('font').should.equal("Georgia, 'Times New Roman', serif")
    await brand().text.should.equal('Acme Legal')
    await join()
    await button('Panel').self.click()
    await panel().self.waitFor('visible', { timeout: TIMEOUT })
    await panel().open('Agenda')
    await panel().agenda.should.deep.equal([
      '[ ] Minutes of the last meeting',
      '[ ] Budget',
      '[ ] Questions',
    ])
    await panel().agendaSummary.should.equal('3 items · 15 min')
    await panel().open('Docs')
    await panel().documents.should.deep.equal(['Budget deck'])
    await a11yAudit()
  })

  test('a short link opens the room of its code, with the mode in the path', async function () {
    const links = this.owner.lookup('service:meet-links') as unknown as FakeLinks
    links.codes.set('kqz-mwtr-pfa', '3f0c2a4e-1b5d-4c6f-8a7b-9d0e1f2a3b4c')
    await visit('/kqz-mwtr-pfa')
    await linkIs(`${MEET}/kqz-mwtr-pfa`)
    await InlayHarness.at(ember(), role('navigation', { name: 'Guide' })).should.be.absent()
    await join()
    await InlayHarness.at(ember(), role('tab', { name: 'Stage' })).self.click()
    await urlIs(/^\/kqz-mwtr-pfa\/stage(\?|$)/)
    await a11yAudit()
  })

  test('the call stays when the room gets its short link and the mode changes', async function () {
    await visit('/meet?room=3f0c2a4e-1b5d-4c6f-8a7b-9d0e1f2a3b4c')
    await linkIs(`${MEET}/kqz-mwtr-pfa`)
    await urlIs(/^\/kqz-mwtr-pfa(\?|$)/)
    await join()
    await visit('/kqz-mwtr-pfa/workspace')
    await layout().state.should.equal('workspace')
    // A new page shows the join screen. The page of the call stays.
    await call().self.waitFor('visible', { timeout: TIMEOUT })
    await prejoin().should.be.absent()
    // The start has no room, so the call ends, and the link then opens a new page.
    await visit('/meet')
    await button('Start now').self.waitFor('visible', { timeout: TIMEOUT })
    await call().should.be.absent()
    await visit('/kqz-mwtr-pfa')
    await prejoin().self.waitFor('visible', { timeout: TIMEOUT })
  })

  test('Back to the address of the room before its short link keeps the call', async function () {
    await visit('/meet?room=3f0c2a4e-1b5d-4c6f-8a7b-9d0e1f2a3b4c')
    await urlIs(/^\/kqz-mwtr-pfa(\?|$)/)
    await join()
    await visit('/meet/stage?room=3f0c2a4e-1b5d-4c6f-8a7b-9d0e1f2a3b4c')
    await layout().state.should.equal('stage')
    await call().self.waitFor('visible', { timeout: TIMEOUT })
    await prejoin().should.be.absent()
    // The page knows the short link, so the address gets it again.
    await urlIs(/^\/kqz-mwtr-pfa\/stage(\?|$)/)
  })

  test('a late answer for a short link does not replace the room that the person started', async function (assert) {
    const links = this.owner.lookup('service:meet-links') as unknown as FakeLinks
    links.codes.set('kqz-mwtr-pfa', '3f0c2a4e-1b5d-4c6f-8a7b-9d0e1f2a3b4c')
    const find = links.find.bind(links)
    let answer = () => {}
    const asked = new Promise<void>(done => (answer = done))
    links.find = (relay, code) => asked.then(() => find(relay, code))
    await visit('/kqz-mwtr-pfa')
    await button('Start now').self.click()
    await linkIs(`${MEET}/bcd-fghj-kmn`)
    answer()
    await settled()
    await linkIs(`${MEET}/bcd-fghj-kmn`)
    assert.true(currentURL().startsWith('/bcd-fghj-kmn'), currentURL())
  })

  test('a room id that is not valid, or a path that is not a code, opens no room', async function () {
    await visit('/meet?room=x')
    await button('Start now').self.waitFor('visible', { timeout: TIMEOUT })
    await visit('/kinds/stage')
    await room().should.be.absent()
    if (!currentRouteName()?.startsWith('page'))
      throw new Error(`The route is ${currentRouteName()}.`)
  })

  test('the setup page has a route', async function () {
    await visit('/meet/new')
    await setupPage().self.waitFor('visible', { timeout: TIMEOUT })
    await urlIs(/^\/meet\/new(\?|$)/)
    await prejoin().should.be.absent()
  })

  test('a short link that the relay does not know says so', async function () {
    await visit('/abc-defg-hjk')
    const unknown = InlayHarness.at(ember(), testId('meet-unknown-link'))
    await unknown.self.waitFor('visible', { timeout: TIMEOUT })
    await unknown.text.should.contain('This link is not known')
    await a11yAudit()
  })

  test('a room with no short link keeps the long link', async function () {
    const links = this.owner.lookup('service:meet-links') as unknown as FakeLinks
    links.failing = true
    this.owner.lookup('service:demo-location').setHash(ROOM_HASH)
    await visit('/meet')
    await linkIs(`${MEET}/meet?${ROOM_HASH.slice(1)}`)
    await InlayHarness.at(ember(), testId('meet-share-sheet')).should.be.absent()
  })

  test('Share in the call opens the share sheet', async function () {
    this.owner.lookup('service:demo-location').setHash(ROOM_HASH)
    await visit('/meet')
    await join()
    await InlayHarness.at(ember(), testId('meet-share')).self.click()
    const sheet = InlayHarness.at(ember(), testId('meet-share-sheet'))
    await sheet.self.waitFor('visible', { timeout: TIMEOUT })
    // The person is in the room: the sheet has the link, and no way to the room.
    await sheet.text.should.contain('Invite to this meeting')
    await sheet.text.should.not.contain('The room is ready')
    await button('Go to the room').should.be.absent()
    await sheet.self.press('Escape')
    await sheet.should.be.absent()
  })

  test('a room keeps the look of the page when its livery is not valid', async function () {
    this.owner.lookup('service:demo-location').setHash(ROOM_HASH)
    const docs = this.owner.lookup('service:meet-docs') as unknown as FakeDocs
    const { handle } = await docs.open('', '', 'meeting')
    createDoc(handle, 'meeting').setup({ title: 'Board review', tenant: 'acme', host: 'ana' })
    openDoc(handle, 'meeting').infoMap.set('livery', {
      brand: 'Acme Legal',
      accent: 'red; background: url(https://example.com/x.png)',
      accentForeground: '#ffffff',
      background: '#ffffff',
      foreground: '#172026',
      tile: '#f4f7f8',
      radius: '3px',
      font: 'Georgia, serif',
    })
    await visit('/meet')
    await prejoin().self.waitFor('visible', { timeout: TIMEOUT })
    await prejoin().meetingTitle.should.equal('Board review')
    await room().liveryFrom.should.be.null()
    await room().livery('accent').should.be.null()
    await brand().should.be.absent()
  })

  test('a person joins the call, leaves to the "You left" screen and joins again', async function () {
    this.owner.lookup('service:demo-location').setHash(ROOM_HASH)
    await visit('/meet')
    await join()
    // The fake devices have a camera, no microphone and no screen share. Present is for the
    // documents of the meeting too, so it shows with no screen share.
    await call().controls.should.deep.equal([
      'Camera',
      'Present',
      'Hand',
      'React',
      'Panel',
      'More',
      'Leave',
    ])
    await call().toggleCamera()
    await call().cameraOff.should.be.true()
    await call().leave()
    await button('Join again').self.waitFor('visible', { timeout: TIMEOUT })
    await call().should.be.absent()
    await prejoin().should.be.absent()
    await a11yAudit()
    await button('Join again').self.click()
    await prejoin().self.waitFor('visible', { timeout: TIMEOUT })
  })

  test('a person who left starts a new meeting', async function () {
    this.owner.lookup('service:demo-location').setHash(ROOM_HASH)
    await visit('/meet')
    await join()
    await call().leave()
    await button('Start a new meeting').self.click()
    await prejoin().self.waitFor('visible', { timeout: TIMEOUT })
    // The new room has a new short link.
    await linkIs(`${MEET}/bcd-fghj-kmn`)
    // A new room of a person who left opens no share sheet.
    await InlayHarness.at(ember(), testId('meet-share-sheet')).should.be.absent()
  })

  test('a room starts in the grid mode, and the link keeps the mode that a person chooses', async function () {
    const location = this.owner.lookup('service:demo-location')
    location.setHash(ROOM_HASH)
    await visit('/meet')
    await layout().self.waitFor('visible', { timeout: TIMEOUT })
    await layout().state.should.equal('grid')
    await join()
    await InlayHarness.at(ember(), role('tab', { name: 'Workspace' })).self.click()
    await layout().state.should.equal('workspace')
    await layout().self.waitFor('visible', { timeout: TIMEOUT })
    // The old link had the room in its hash. The room has a short link now, so its path has both.
    await urlIs(/^\/kqz-mwtr-pfa\/workspace(\?|$)/)
  })

  test('before the call, the page has no modes, and the room link has a copy control', async function () {
    this.owner.lookup('service:demo-location').setHash(ROOM_HASH)
    await visit('/meet')
    await prejoin().self.waitFor('visible', { timeout: TIMEOUT })
    await InlayHarness.at(ember(), role('tab', { name: 'Workspace' })).should.be.absent()
    await meetingLink().self.waitFor('visible', { timeout: TIMEOUT })
    await button('Copy link').self.waitFor('visible', { timeout: TIMEOUT })
    await join()
    await InlayHarness.at(ember(), role('tab', { name: 'Workspace' })).self.waitFor('visible', {
      timeout: TIMEOUT,
    })
  })

  test('a change of mode keeps the call', async function () {
    this.owner.lookup('service:demo-location').setHash(ROOM_HASH)
    await visit('/meet')
    await join()
    await call().toggleCamera()
    await InlayHarness.at(ember(), role('tab', { name: 'Stage' })).self.click()
    await layout().state.should.equal('stage')
    await call().cameraOff.should.be.true()
    await InlayHarness.at(ember(), role('tab', { name: 'Grid' })).self.click()
    await layout().state.should.equal('grid')
    await call().cameraOff.should.be.true()
  })

  test('in the grid mode the Chat control opens the panel, and Esc closes it but keeps the call', async function () {
    this.owner.lookup('service:demo-location').setHash(ROOM_HASH)
    await visit('/meet')
    await join()
    await panel().should.be.absent()
    await button('Panel').self.click()
    await panel().self.waitFor('visible', { timeout: TIMEOUT })
    await panel().send('Hello')
    await panel().messages.should.deep.equal(['You: Hello'])
    await a11yAudit()
    await panel().self.press('Escape')
    await panel().should.be.absent()
    await call().self.waitFor('visible', { timeout: TIMEOUT })
    await layout().state.should.equal('grid')
  })

  test('the stage mode shows the meeting panel beside the call', async function () {
    this.owner.lookup('service:demo-location').setHash(`${ROOM_HASH}&mode=stage`)
    await visit('/meet')
    await join()
    await panel().self.waitFor('visible', { timeout: TIMEOUT })
    await layout().state.should.equal('stage')
    await a11yAudit()
    // The Chat control closes and opens the panel here too, as in each mode.
    await button('Panel').self.click()
    await panel().should.be.absent()
    await button('Panel').self.click()
    await panel().self.waitFor('visible', { timeout: TIMEOUT })
  })

  test('the panel has the transcript, and the notice shows while it is on', async function () {
    this.owner.lookup('service:demo-location').setHash(`${ROOM_HASH}&mode=stage`)
    await visit('/meet')
    await join()
    await panel().self.waitFor('visible', { timeout: TIMEOUT })
    await panel().tabs.should.deep.equal(['Chat', 'Hands', 'Agenda', 'Docs', 'Transcript'])
    await panel().open('Transcript')
    await panel().empty.should.equal('No transcript yet.')
    await panel().toggleTranscript()
    await panel().transcriptNotice.should.equal('This meeting writes a transcript.')
    await a11yAudit()
    await panel().toggleTranscript()
    await panel().transcriptNotice.should.be.null()
  })

  test('the workspace mode makes a board of the meeting and shows it', async function () {
    this.owner.lookup('service:demo-location').setHash(`${ROOM_HASH}&mode=workspace`)
    await visit('/meet')
    await join()
    await panel().self.waitFor('visible', { timeout: TIMEOUT })
    await button('New board').self.click()
    // A new board has "New card" in its tools and in its middle, so look for the empty board.
    const empty = InlayHarness.at(ember(), testId('doc-empty'))
    await empty.self.waitFor('visible', { timeout: TIMEOUT })
    await empty.text.should.contain('No cards yet')
    await panel().open('Docs')
    await panel().documents.should.deep.equal(['Board'])
    await a11yAudit()
  })

  test('with no meeting from the relay, the call works and the workspace is locked', async function () {
    this.owner.register('service:meet-docs', NoDocs)
    this.owner.lookup('service:demo-location').setHash(ROOM_HASH)
    await visit('/meet')
    await offline().self.waitFor('visible', { timeout: TIMEOUT })
    await join()
    await InlayHarness.at(ember(), role('tab', { name: 'Workspace' })).self.click()
    await layout().state.should.equal('grid')
    await button('Panel').should.be.absent()
    await button('Try again').self.waitFor('visible', { timeout: TIMEOUT })
    await a11yAudit()
  })
})
