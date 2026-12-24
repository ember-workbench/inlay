import { module, test } from 'qunit'
import { DEFAULT_LIVERY } from '@inlay-ts/core'
import type { MeetingPreset } from '@inlay-ts/ember'
import {
  Camera,
  MeetMachine,
  MeetingDoc,
  Microphone,
  Page,
  ShareLink,
  ShareSheet,
} from '../../machines/meet-page/machine.ts'

/** The setup of a meeting, as `<MeetingSetup>` gives it to "Open the room". */
const PRESET: MeetingPreset = {
  title: 'Board review',
  tenant: 'acme-legal',
  time: { start: '2027-03-02T14:30', minutes: 60, zone: 'America/Denver' },
  agenda: [{ title: 'Budget', minutes: 5 }],
  documents: [{ id: 'd1', kind: 'slides', title: 'Budget deck', source: 'new' }],
  livery: { ...DEFAULT_LIVERY, brand: 'Acme Legal' },
}

/** A machine, and the names of the work that it emits, in order. */
function meetPage(): { m: MeetMachine; emitted: string[] } {
  const m = new MeetMachine()
  const emitted: string[] = []
  for (const work of [m.makeRoom, m.askDevices, m.openMeeting] as const)
    m.on(work, ({ type }) => emitted.push(type))
  return { m, emitted }
}

module('Unit | MeetMachine | the setup of a meeting', function () {
  test('Set up a meeting shows the setup page with no camera, and Back goes to the start', function (assert) {
    const { m, emitted } = meetPage()
    m.setUp()
    assert.true(m.matches(Page.Setup), 'the setup page shows')
    assert.true(m.matches(Microphone.Idle) && m.matches(Camera.Idle), 'no device is asked')
    assert.true(m.matches(MeetingDoc.Closed), 'no room is open')
    assert.deepEqual(emitted, [])
    m.closeSetup()
    assert.true(m.matches(Page.Home), 'the start screen shows again')
  })

  test('Open the room makes a room, and keeps the setup until the relay gives the meeting', function (assert) {
    const { m, emitted } = meetPage()
    m.setUp()
    m.openSetupRoom(PRESET)
    assert.true(m.matches(Page.Check), 'the join screen shows')
    assert.deepEqual(emitted, ['makeRoom', 'askDevices'])
    assert.strictEqual(m.preset, PRESET, 'the page writes this setup into the new room')
    m.roomChanged()
    assert.true(m.matches(MeetingDoc.Opening))
    assert.deepEqual(emitted.slice(2), ['openMeeting'])
    // The relay did not give the meeting: Retry writes the same setup.
    m.meetingFailed()
    assert.strictEqual(m.preset, PRESET, 'the setup stays for Retry')
    m.retryMeeting()
    m.meetingOpened()
    assert.true(m.matches(MeetingDoc.Ready))
    assert.strictEqual(m.preset, null, 'the room has the setup now')
  })

  test('a room of Start a room has no setup', function (assert) {
    const { m } = meetPage()
    m.setUp()
    m.openSetupRoom(PRESET)
    m.join('Ana')
    m.leave()
    m.startRoom()
    assert.strictEqual(m.preset, null)
  })

  test('the setup page opens only from the start screen', function (assert) {
    const { m } = meetPage()
    m.startRoom()
    m.setUp()
    assert.true(m.matches(Page.Check), 'the join screen stays')
    m.openSetupRoom(PRESET)
    assert.strictEqual(m.preset, null, 'Open the room needs the setup page')
  })
})

module('Unit | MeetMachine | the share link and the share sheet', function () {
  /** A machine, and each `makeShareLink` emit that it sends. */
  function sharing(): { m: MeetMachine; made: number } {
    const m = new MeetMachine()
    const out = { m, made: 0 }
    m.on(m.createCode, () => out.made++)
    return out
  }

  test('a room asks the relay for its short link once, and keeps it', function (assert) {
    const out = sharing()
    const { m } = out
    assert.true(m.matches(ShareLink.None))
    m.makeShareLink()
    assert.true(m.matches(ShareLink.Making))
    assert.strictEqual(out.made, 1, 'the page asks the relay')
    m.shareLinkMade('kqz-mwtr-pfa')
    assert.true(m.matches(ShareLink.Ready))
    assert.strictEqual(m.code, 'kqz-mwtr-pfa')
  })

  test('a refused link keeps the long link, and the page can ask again', function (assert) {
    const out = sharing()
    const { m } = out
    m.makeShareLink()
    m.shareLinkFailed()
    assert.true(m.matches(ShareLink.Failed), 'the long link stays in view')
    assert.strictEqual(m.code, null)
    m.makeShareLink()
    assert.true(m.matches(ShareLink.Making))
    assert.strictEqual(out.made, 2)
  })

  test('a page that opens with a short link knows its code, and makes no other one', function (assert) {
    const out = sharing()
    const { m } = out
    m.linkResolved('kqz-mwtr-pfa')
    assert.true(m.matches(ShareLink.Ready))
    assert.strictEqual(m.code, 'kqz-mwtr-pfa')
    assert.strictEqual(out.made, 0)
  })

  test('a new room forgets the short link of the old room', function (assert) {
    const { m } = sharing()
    m.linkResolved('kqz-mwtr-pfa')
    m.forgetShareLink()
    assert.true(m.matches(ShareLink.None))
    assert.strictEqual(m.code, null)
  })

  test('a short link that the relay does not know shows its own screen', function (assert) {
    const { m } = sharing()
    m.linkUnknown()
    assert.true(m.matches(ShareLink.Unknown))
  })

  test('the share sheet opens after Open the room, and Go to the room closes it', function (assert) {
    const { m } = sharing()
    assert.true(m.matches(ShareSheet.Closed))
    m.openShareSheet()
    assert.true(m.matches(ShareSheet.Open))
    m.closeShareSheet()
    assert.true(m.matches(ShareSheet.Closed))
  })
})

module('Unit | MeetMachine | a call that the relay does not give', function () {
  test('the page says that the call is not available, and Join again shows the join screen', function (assert) {
    const m = new MeetMachine()
    const emitted: string[] = []
    m.on(m.leaveCall, ({ type }) => emitted.push(type))
    m.openLink()
    m.microphoneReady()
    m.cameraReady()
    m.join('Dara Park')
    m.callEnded()
    assert.true(m.matches(Page.Unavailable), 'the page says that the call is not available')
    assert.true(m.matches(Microphone.Idle) && m.matches(Camera.Idle), 'the devices stop')
    assert.deepEqual(emitted, ['leaveCall'])
    m.joinAgain()
    assert.true(m.matches(Page.Check), 'the join screen shows again')
  })
})
