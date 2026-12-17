import { module, test } from 'qunit'
import { setupRenderingTest } from 'ember-qunit'
import { render } from '@ember/test-helpers'
import { ember } from '@harnessed-ts/ember'
import {
  ACME_LEGAL_LIVERY,
  MeetingHeader,
  MeetingPanel,
  MeetingPrejoin,
  openRoom,
} from '@inlay-ts/ember'
import {
  MeetingHeaderHarness,
  MeetingPanelHarness,
  MeetingPrejoinHarness,
} from '@inlay-ts/test-support'
import { FakeDevices, memoryMeeting, stopFakeMedia } from 'test-app/stories/ember/meeting-fakes'
import { designSetup } from 'test-app/stories/ember/setup-fakes'
import { a11yAuditChecked } from '../helpers/a11y-audit-checked.ts'

/** 10:13 in New York on the day of the meeting of the design. */
const DURING = Date.parse('2027-01-14T15:13:00Z')

/** The meeting of the design, as "Open the room" writes it. */
async function designMeeting() {
  const { draft } = designSetup('acme')
  const meeting = memoryMeeting()
  let next = 0
  await openRoom(meeting, draft.preset(), {
    host: 'ana',
    newId: () => `r${++next}`,
    createDocument: kind => Promise.resolve(`new-${kind}`),
  })
  return meeting
}

module('Ember | the room of a meeting that the setup page wrote', function (hooks) {
  setupRenderingTest(hooks)
  hooks.afterEach(() => stopFakeMedia())

  test('the header shows the brand, the title, the time and the minutes left', async function () {
    const meeting = await designMeeting()
    const now = () => DURING
    await render(
      <template>
        <MeetingHeader @meeting={{meeting}} @livery={{ACME_LEGAL_LIVERY}} @now={{now}} />
      </template>,
    )
    const header = new MeetingHeaderHarness(ember())
    await header.brand.should.equal('Acme Legal')
    await header.title.should.equal('Q1 planning')
    await header.when.should.equal('Thursday 14 January · 10:00 to 10:45 AM Eastern')
    await header.left.should.equal('32 min left')
    meeting.infoMap.set('title', 'Q1 planning, round two')
    await header.title.should.equal('Q1 planning, round two')
    await a11yAuditChecked()
  })

  test('the header shows no minutes left before the meeting', async function () {
    const meeting = await designMeeting()
    const now = () => Date.parse('2027-01-14T14:00:00Z')
    await render(<template><MeetingHeader @meeting={{meeting}} @now={{now}} /></template>)
    const header = new MeetingHeaderHarness(ember())
    await header.title.should.equal('Q1 planning')
    await header.brand.should.be.null()
    await header.left.should.be.null()
  })

  test('the pre-join check shows the title and the time of the meeting', async function () {
    const meeting = await designMeeting()
    const devices = new FakeDevices()
    const join = () => undefined
    await render(
      <template>
        <MeetingPrejoin
          @devices={{devices}}
          @meeting={{meeting}}
          @name="Ana Lima"
          @onJoin={{join}}
        />
      </template>,
    )
    const check = new MeetingPrejoinHarness(ember())
    await check.state.should.equal('ready')
    await check.meetingTitle.should.equal('Q1 planning')
    await check.meetingWhen.should.equal('Thursday 14 January · 10:00 to 10:45 AM Eastern')
  })

  test('the pre-join check shows no meeting without one', async function () {
    const devices = new FakeDevices()
    const join = () => undefined
    await render(<template><MeetingPrejoin @devices={{devices}} @onJoin={{join}} /></template>)
    const check = new MeetingPrejoinHarness(ember())
    await check.state.should.equal('ready')
    await check.meetingTitle.should.be.null()
  })

  test('the panel shows the minutes of each agenda item, the total and the item now', async function () {
    const meeting = await designMeeting()
    const first = meeting.agendaItems()[0]!
    meeting.setAgendaDone(first.id, true)
    await render(
      <template>
        <MeetingPanel @meeting={{meeting}} @user="ana" @name="Ana Lima" @tab="agenda" />
      </template>,
    )
    const panel = new MeetingPanelHarness(ember())
    await panel.state.should.equal('agenda')
    await panel.agendaSummary.should.equal('4 items · 45 min')
    await panel.agendaMinutes.should.deep.equal(['10 min', '15 min', '15 min', '5 min'])
    await panel.currentItem.should.equal('Hiring plan')
    await panel.open('Documents')
    await panel.documents.should.deep.equal(['Q4 numbers', 'Hiring plan', 'Denver office options'])
    await a11yAuditChecked()
  })
})
