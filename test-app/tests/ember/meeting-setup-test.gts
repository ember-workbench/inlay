import { module, test } from 'qunit'
import { setupRenderingTest } from 'ember-qunit'
import { fillIn, render, settled, triggerEvent } from '@ember/test-helpers'
import { tracked } from '@glimmer/tracking'
import { testId } from '@harnessed-ts/core'
import { ember } from '@harnessed-ts/ember'
import { contrast, mixColours } from '@inlay-ts/core'
import {
  DESIGN_ANSWERS,
  MeetingSetup,
  REMOTE_FALLBACK,
  REMOTE_INTRO,
  RemoteSetupAgent,
  ScriptedSetupAgent,
  SETUP_INTRO,
  SETUP_READY,
  SetupDraft,
} from '@inlay-ts/ember'
import type { Meeting } from '@inlay-ts/core'
import { InlayHarness, MeetingSetupHarness } from '@inlay-ts/test-support'
import { memoryMeeting } from 'test-app/stories/ember/meeting-fakes'
import {
  demoAgentReply,
  designSetup,
  fakeAgentServer,
  SETUP_LIBRARY,
} from 'test-app/stories/ember/setup-fakes'
import type { FakeReply } from 'test-app/stories/ember/setup-fakes'
import {
  ensureFakeVoice,
  FAKE_SERVICE_ENGINE,
  FAKE_VOICE_ENGINE,
  FakeSpeaker,
  refusedDevices,
  say,
  silentDevices,
  VOICE_LINES,
  voiceAgentReply,
} from 'test-app/stories/ember/voice-fakes'
import type { AgentTurn } from '@inlay-ts/core'
import { a11yAuditChecked } from '../helpers/a11y-audit-checked.ts'

const ratio = (a: string, b: string) => contrast(a, b).toFixed(1)

/** Counts the image URLs that the page releases. */
class ReleasedUrls {
  @tracked count = 0
  readonly #revoke = URL.revokeObjectURL.bind(URL)
  constructor() {
    URL.revokeObjectURL = url => {
      this.count += 1
      this.#revoke(url)
    }
  }
  end() {
    URL.revokeObjectURL = this.#revoke
  }
}

module('Ember | <Inlay::MeetingSetup>', function (hooks) {
  setupRenderingTest(hooks)

  async function showDesign(sample = 'acme', mode: 'agent' | 'hand' = 'agent') {
    const { draft, agent } = designSetup(sample)
    await render(
      <template>
        <MeetingSetup
          @draft={{draft}}
          @agent={{agent}}
          @library={{SETUP_LIBRARY}}
          @sample={{sample}}
          @mode={{mode}}
          @hostName="Ana Lima"
        />
      </template>,
    )
    return { draft, setup: new MeetingSetupHarness(ember()) }
  }

  test('with the agent, the page shows the interview and the summary, and no form', async function () {
    const { setup } = await showDesign()
    await setup.state.should.equal('draft')
    await setup.step.should.equal('talk')
    await setup.hasForm.should.be.false()
    await setup.progress.should.equal('Ready to check')
    await setup.sample.should.equal('acme')
    await setup.summary.should.deep.equal([
      'Name Q1 planning',
      'When Thu Jan 14, 10:00 to 10:45 AM Eastern',
      'Agenda Review of Q4 numbers 10 min Hiring plan 15 min Budget for the Denver office 15 min Next steps 5 min 45 of 45 min planned',
      'Documents Sheet: Q4 numbers Linked Slides: Hiring plan Linked Board: Denver office options New',
      'Colours Acme Legal',
    ])
    // The interview shows the summary once, after the last answer that filled a field.
    await setup.summaryItems.should.have.length(4)
    await a11yAuditChecked()
  })

  test('"Check the meeting" shows the summary and the preview of the guest, and Back the interview', async function () {
    const { setup } = await showDesign()
    await setup.checkMeeting()
    await setup.step.should.equal('check')
    await setup.hasInterview.should.be.false()
    await setup.hasForm.should.be.false()
    await setup.summaryDocuments.should.deep.equal([
      'Sheet: Q4 numbers Linked',
      'Slides: Hiring plan Linked',
      'Board: Denver office options New',
    ])
    await setup.tab.should.equal('Browser tab: Q1 planning · Acme Legal')
    await setup.when.should.equal('Thu Jan 14, 10:00 to 10:45 AM Eastern')
    await setup.previewAgenda.should.equal('4 items · 45 min')
    await a11yAuditChecked()
    await setup.backToConversation()
    await setup.step.should.equal('talk')
    await setup.hasInterview.should.be.true()
  })

  test('by hand, it shows the meeting of the design, with the Acme Legal livery', async function () {
    const { setup } = await showDesign('acme', 'hand')
    await setup.step.should.be.null()
    await setup.name.should.equal('Q1 planning')
    await setup.date.should.equal('2027-01-14')
    await setup.start.should.equal('10:00')
    await setup.length.should.equal('45 minutes')
    await setup.zone.should.equal('Eastern, New York')
    await setup.total.should.equal('45 of 45 min planned')
    await setup.fit.should.equal('fits')
    await setup.documents.should.deep.equal([
      'Sheet Q4 numbers, Linked',
      'Slides Hiring plan, Linked',
      'Board Denver office options, New',
    ])
    await setup.tokens.should.deep.equal(['#1e3a5f', '#ffffff', '#fbf8f3', '#1b2430', '#ece6da'])
    await setup.corners.should.equal('Slight, 3 px')
    await setup.font.should.equal('Georgia, serif')
    await setup.checks.should.deep.equal([
      'Text on accent 11.5:1 passes',
      'Text on background 14.8:1 passes',
    ])
    await setup.drops.should.deep.equal([
      '#1e3a5f Accent: buttons and marks',
      '#b7791f Not used. White text on it is 3.6:1, under 4.5:1.',
      '#fbf8f3 Background',
    ])
    await setup.tab.should.equal('Browser tab: Q1 planning · Acme Legal')
    await setup.brand.should.equal('Acme Legal')
    await setup.when.should.equal('Thu Jan 14, 10:00 to 10:45 AM Eastern')
    await setup.previewAgenda.should.equal('4 items · 45 min')
    await setup.previewDocuments.should.deep.equal([
      'Q4 numbers Sheet',
      'Hiring plan Slides',
      'Denver office options Board',
    ])
    await setup.themeFile.should.deep.equal([
      '/* livery/acme-legal.css · tenant acme-legal */',
      ':root {',
      '--inlay-meeting-accent: #1e3a5f;',
      '--inlay-meeting-accent-foreground: #ffffff;',
      '--inlay-meeting-background: #fbf8f3;',
      '--inlay-meeting-foreground: #1b2430;',
      '--inlay-meeting-tile: #ece6da;',
      '--inlay-meeting-radius: 3px;',
      '--inlay-meeting-font: Georgia, serif;',
      '}',
    ])
    await a11yAuditChecked()
  })

  test('each sample drop changes the tokens, the pills, the preview and the theme file', async function () {
    const { setup } = await showDesign()
    await setup.pickSample('Tidewater Clinic')
    await setup.sample.should.equal('tidewater')
    await setup.summary.should.contain('Colours Tidewater Clinic')
    await setup.lastAgentText.should.equal(
      'I read 2 colours. #0e7490 is the accent, because white text on it passes the contrast check. I made the text and tile colours from these. Change each one in the form.',
    )
    await setup.chooseMode('By hand')
    await setup.tokens.should.deep.equal(['#0e7490', '#ffffff', '#0b1720', '#e6f1f4', '#13242f'])
    await setup.corners.should.equal('Round, 14 px')
    await setup.font.should.equal('The system sans')
    await setup.checks.should.deep.equal([
      `Text on accent ${ratio('#ffffff', '#0e7490')}:1 passes`,
      `Text on background ${ratio('#e6f1f4', '#0b1720')}:1 passes`,
    ])
    await setup.drops.should.deep.equal(['#0e7490 Accent: buttons and marks', '#0b1720 Background'])
    await setup.previewToken('--inlay-meeting-accent').should.equal('#0e7490')
    await setup.previewToken('--inlay-meeting-radius').should.equal('14px')
    await setup.tab.should.equal('Browser tab: Q1 planning · Tidewater Clinic')
    await setup.themeFile.should.contain(
      '/* livery/tidewater-clinic.css · tenant tidewater-clinic */',
    )

    await setup.chooseMode('With the agent')
    await setup.pickSample('No colours')
    await setup.sample.should.equal('default')
    await setup.lastAgentText.should.equal(
      'No colours, so the meeting keeps the default livery: plain, with no brand. You can give colours later. The meeting does not change.',
    )
    await setup.chooseMode('By hand')
    await setup.tokens.should.deep.equal(['#047857', '#ffffff', '#ffffff', '#172026', '#f4f7f8'])
    await setup.drops.should.deep.equal([])
    await setup.brand.should.equal('Inlay')
    await setup.themeFile.should.contain('--inlay-meeting-font: system-ui, sans-serif;')

    await setup.chooseMode('With the agent')
    const notes = (await setup.agentTexts()).length
    await setup.pickSample('Acme Legal')
    // One note after the drops: a new drop replaces it.
    await setup.agentTexts.should.have.length(notes)
    await setup.chooseMode('By hand')
    await setup.tokens.should.deep.equal(['#1e3a5f', '#ffffff', '#fbf8f3', '#1b2430', '#ece6da'])
  })

  test('by hand: the livery card changes the brand, the colours, the corners and the font', async function () {
    const { setup } = await showDesign()
    await setup.mode.should.equal('agent')
    await setup.chooseMode('By hand')
    await setup.mode.should.equal('hand')
    await setup.hasInterview.should.be.false()
    await setup.brandName.should.equal('Acme Legal')

    await setup.fillBrand('Harbour Dental')
    await setup.sample.should.be.null()
    await setup.tab.should.equal('Browser tab: Q1 planning · Harbour Dental')
    await setup.themeFile.should.contain('/* livery/harbour-dental.css · tenant harbour-dental */')

    await setup.setColour('Accent', '#b7791f')
    await setup.checks.should.deep.equal([
      `Text on accent ${ratio('#ffffff', '#b7791f')}:1 fails`,
      'Text on background 14.8:1 passes',
    ])
    await setup.drops.should.contain(`#1e3a5f Not used. The livery has one accent only.`)
    await setup.drops.should.contain('#b7791f Accent: buttons and marks')
    await setup.previewToken('--inlay-meeting-accent').should.equal('#b7791f')

    await setup.chooseCorners('Square, 0 px')
    await setup.chooseFont('The system sans')
    await setup.themeFile.should.contain('--inlay-meeting-radius: 0px;')
    await setup.themeFile.should.contain('--inlay-meeting-font: system-ui, sans-serif;')
    await setup.previewToken('--inlay-meeting-radius').should.equal('0px')

    await setup.pasteColours('#0e7490, #0b1720')
    await setup.tokens.should.deep.equal([
      '#0e7490',
      '#ffffff',
      '#0b1720',
      '#e6f1f4',
      mixColours('#0b1720', '#e6f1f4', 0.08),
    ])
    await setup.drops.should.deep.equal(['#0e7490 Accent: buttons and marks', '#0b1720 Background'])

    await setup.resetLivery()
    await setup.tokens.should.deep.equal(['#047857', '#ffffff', '#ffffff', '#172026', '#f4f7f8'])
    await setup.brandName.should.equal('Inlay')
    await setup.drops.should.deep.equal([])

    await setup.chooseMode('With the agent')
    await setup.hasInterview.should.be.true()
    await a11yAuditChecked()
  })

  test('by hand, the host links an existing document of the library', async function () {
    const draft = new SetupDraft({ zone: 'America/New_York' })
    await render(<template><MeetingSetup @draft={{draft}} @library={{SETUP_LIBRARY}} /></template>)
    const setup = new MeetingSetupHarness(ember())
    await setup.hasLinkControl.should.be.true()
    await setup.linkOptions.should.deep.equal(['Sheet: Q4 numbers', 'Slides: Hiring plan'])
    await setup.linkDocument('Slides: Hiring plan')
    await setup.documents.should.deep.equal(['Slides Hiring plan, Linked'])
    await setup.previewDocuments.should.deep.equal(['Hiring plan Slides'])
    // A document that is in the meeting is not in the list again.
    await setup.linkOptions.should.deep.equal(['Sheet: Q4 numbers'])
    await a11yAuditChecked()
  })

  test('without a library, the form has no link control', async function () {
    const draft = new SetupDraft({ zone: 'America/New_York' })
    await render(<template><MeetingSetup @draft={{draft}} /></template>)
    const setup = new MeetingSetupHarness(ember())
    await setup.hasLinkControl.should.be.false()
  })

  test('with @maxDocuments, the form takes no more documents than a room keeps', async function () {
    const draft = new SetupDraft({ zone: 'America/New_York' })
    await render(<template><MeetingSetup @draft={{draft}} @maxDocuments={{2}} /></template>)
    const setup = new MeetingSetupHarness(ember())
    await setup.documentLimit.should.be.null()
    await setup.addDocument('Board', 'Plans')
    await setup.canAddDocument.should.be.true()
    await setup.addDocument('Poll', 'Lunch')
    await setup.canAddDocument.should.be.false()
    await setup.documentLimit.should.equal('A room keeps up to 2 documents.')
    await setup.canOpenRoom.should.be.true()
    // An agent can add one more through the draft: the room does not open with it.
    draft.newDocument('sheet', 'Numbers')
    await setup.canOpenRoom.should.be.false()
    await setup.removeDocument('Numbers')
    await setup.removeDocument('Lunch')
    await setup.canAddDocument.should.be.true()
    await setup.canOpenRoom.should.be.true()
    await a11yAuditChecked()
  })

  test('with @onBack, the header shows Back in place of the brand, for a page that has its own', async function (assert) {
    const draft = new SetupDraft({ zone: 'America/New_York' })
    let left = 0
    const back = () => left++
    await render(<template><MeetingSetup @draft={{draft}} @onBack={{back}} /></template>)
    const setup = new MeetingSetupHarness(ember())
    await setup.hasBrand.should.be.false()
    await setup.leave()
    assert.strictEqual(left, 1, 'Back calls @onBack once')
    await a11yAuditChecked()
  })

  test('in the check step, Back goes to the interview and keeps the setup', async function (assert) {
    const { draft, agent } = designSetup('acme')
    let left = 0
    const back = () => left++
    await render(
      <template>
        <MeetingSetup @draft={{draft}} @agent={{agent}} @sample="acme" @onBack={{back}} />
      </template>,
    )
    const setup = new MeetingSetupHarness(ember())
    await setup.checkMeeting()
    await setup.step.should.equal('check')
    await setup.leave()
    await setup.step.should.equal('talk')
    await setup.barName.should.equal('Q1 planning')
    assert.strictEqual(left, 0, 'Back in the check step does not leave the page')
    await setup.leave()
    assert.strictEqual(left, 1, 'Back in the interview leaves the page')
  })

  test('without @onBack, the header shows the brand and no Back', async function () {
    const draft = new SetupDraft({ zone: 'America/New_York' })
    await render(<template><MeetingSetup @draft={{draft}} /></template>)
    const setup = new MeetingSetupHarness(ember())
    await setup.hasBrand.should.be.true()
  })

  test('the bar has one main action, and it follows the step and the mode', async function () {
    const { draft, agent } = designSetup('acme')
    await render(
      <template>
        <MeetingSetup @draft={{draft}} @agent={{agent}} @library={{SETUP_LIBRARY}} @sample="acme" />
      </template>,
    )
    const setup = new MeetingSetupHarness(ember())
    await setup.mainAction.should.equal('Check the meeting')
    await setup.checkMeeting()
    await setup.mainAction.should.equal('Open the room')
    await setup.chooseMode('By hand')
    await setup.mainAction.should.equal('Open the room')
    await setup.chooseMode('With the agent')
    await setup.mainAction.should.equal('Check the meeting')
    await a11yAuditChecked()
  })

  test('the bar shows the name of the meeting and the status of the room', async function () {
    const { draft, agent } = designSetup('acme')
    await render(<template><MeetingSetup @draft={{draft}} @agent={{agent}} /></template>)
    const setup = new MeetingSetupHarness(ember())
    await setup.barName.should.equal('Q1 planning')
    await setup.roomStatus.should.equal('Draft')
  })

  test('Save the draft shows only when the host gives @onSaveDraft', async function () {
    const draft = new SetupDraft({ zone: 'America/New_York' })
    const save = () => {}
    await render(<template><MeetingSetup @draft={{draft}} /></template>)
    const setup = new MeetingSetupHarness(ember())
    await setup.hasSaveDraft.should.be.false()
    await render(<template><MeetingSetup @draft={{draft}} @onSaveDraft={{save}} /></template>)
    await setup.hasSaveDraft.should.be.true()
  })

  test('with no agent, the page works by hand only', async function () {
    const draft = new SetupDraft({ zone: 'America/New_York' })
    await render(<template><MeetingSetup @draft={{draft}} /></template>)
    const setup = new MeetingSetupHarness(ember())
    await setup.mode.should.equal('hand')
    await setup.hasModeSwitch.should.be.false()
    await setup.hasInterview.should.be.false()
    await setup.fillName('Standup')
    await setup.fillDate('2027-01-14')
    await setup.fillStart('09:30')
    await setup.addAgendaItem('News')
    await setup.pasteColours('#0e7490 #0b1720')
    await setup.tokens.should.contain('#0e7490')
    await setup.sample.should.be.null()
    await setup.previewTitle.should.equal('Standup')
    await setup.when.should.equal('Thu Jan 14, 9:30 to 10:00 AM Eastern')
    await setup.total.should.equal('5 of 30 min planned')
    await a11yAuditChecked()
  })

  test('the form changes the agenda, the documents and the length, and the preview follows', async function () {
    const { setup } = await showDesign('acme', 'hand')
    await setup.addAgendaItem('Questions')
    await setup.agenda.should.deep.equal([
      'Review of Q4 numbers, 10 min',
      'Hiring plan, 15 min',
      'Budget for the Denver office, 15 min',
      'Next steps, 5 min',
      'Questions, 5 min',
    ])
    await setup.total.should.equal('50 of 45 min, 5 over')
    await setup.fit.should.equal('over')
    await setup.previewAgenda.should.equal('5 items · 50 min')
    await setup.chooseLength('60 minutes')
    await setup.total.should.equal('50 of 60 min planned')
    await setup.fit.should.equal('free')
    await setup.when.should.equal('Thu Jan 14, 10:00 to 11:00 AM Eastern')
    await setup.removeAgendaItem('Hiring plan')
    await setup.total.should.equal('35 of 60 min planned')
    await setup.previewItems.should.have.length(4)

    await setup.addDocument('Poll', 'Where to meet')
    await setup.documents.should.contain('Poll Where to meet, New')
    await setup.previewDocuments.should.contain('Where to meet Poll')
    await setup.removeDocument('Q4 numbers')
    await setup.documents.should.deep.equal([
      'Slides Hiring plan, Linked',
      'Board Denver office options, New',
      'Poll Where to meet, New',
    ])

    await setup.fillName('Q1 planning, second round')
    await setup.previewTitle.should.equal('Q1 planning, second round')
    await setup.tab.should.equal('Browser tab: Q1 planning, second round · Acme Legal')
    await setup.chooseZone('Los Angeles')
    await setup.when.should.equal('Thu Jan 14, 10:00 to 11:00 AM Pacific')
  })

  test('an agenda item and a document with the same title have remove buttons with different names', async function () {
    // The design has an agenda item and a document that are both "Hiring plan".
    const { setup } = await showDesign('acme', 'hand')
    await setup.removeDocument('Hiring plan')
    await setup.documents.should.deep.equal([
      'Sheet Q4 numbers, Linked',
      'Board Denver office options, New',
    ])
    await setup.agenda.should.contain('Hiring plan, 15 min')
    await setup.removeAgendaItem('Hiring plan')
    await setup.agenda.should.deep.equal([
      'Review of Q4 numbers, 10 min',
      'Budget for the Denver office, 15 min',
      'Next steps, 5 min',
    ])
    await a11yAuditChecked()
  })

  test('the interview and the form write the same draft', async function () {
    const draft = new SetupDraft({ zone: 'America/New_York' })
    const agent = new ScriptedSetupAgent({ library: SETUP_LIBRARY, today: '2026-12-17' })
    await render(
      <template>
        <MeetingSetup @draft={{draft}} @agent={{agent}} @library={{SETUP_LIBRARY}} />
      </template>,
    )
    const setup = new MeetingSetupHarness(ember())
    await setup.progress.should.equal('Still needed: the name, the time and the agenda')
    await setup.agentTexts.should.deep.equal([SETUP_INTRO])
    await setup.summary.should.deep.equal([])
    for (const answer of DESIGN_ANSWERS) await setup.answer(answer)
    await setup.progress.should.equal('Ready to check')
    await setup.summary.should.contain('Name Q1 planning')
    await setup.summaryItems.should.have.length(4)
    await setup.summaryDocuments.should.have.length(3)
    await setup.answer('#1e3a5f #b7791f #fbf8f3')
    await setup.progress.should.equal('Ready to check')
    await setup.lastAgentText.should.equal(SETUP_READY)
    // A change in the form is a change of the same draft.
    await setup.chooseMode('By hand')
    await setup.name.should.equal('Q1 planning')
    await setup.date.should.equal('2027-01-14')
    await setup.length.should.equal('45 minutes')
    await setup.tokens.should.contain('#1e3a5f')
    await setup.fillName('Q1 review')
    await setup.previewTitle.should.equal('Q1 review')
    await setup.chooseMode('With the agent')
    await setup.summary.should.contain('Name Q1 review')
  })

  test('the agent reads a whole meeting from one message', async function () {
    const draft = new SetupDraft({ zone: 'America/New_York' })
    const agent = new ScriptedSetupAgent({ today: '2026-12-19' })
    await render(<template><MeetingSetup @draft={{draft}} @agent={{agent}} /></template>)
    const setup = new MeetingSetupHarness(ember())
    await setup.answer(
      "Joe's test meeting, 9 pm today for an hour. Agenda: intros 10 min, the demo 30, questions 20. Open a board for notes.",
    )
    await setup.progress.should.equal('Ready to check')
    await setup.summary.should.deep.equal([
      "Name Joe's test meeting",
      'When Sat Dec 19, 9:00 to 10:00 PM Eastern',
      'Agenda Intros 10 min The demo 30 min Questions 20 min 60 of 60 min planned',
      'Documents Board: Notes New',
      'Colours Inlay',
    ])
    await setup.lastAgentText.should.equal(
      'Do you have brand colours? Drop a logo, paste hex codes, or give the address of your site.',
    )
    await setup.answer('no')
    await setup.lastAgentText.should.equal(SETUP_READY)
    await a11yAuditChecked()
  })

  test('"Open the room" says so when the room did not open, and opens it at the next click', async function () {
    const { draft, agent } = designSetup('acme')
    const meeting = memoryMeeting()
    const opened = new Written()
    const onOpenRoom = () => opened.add('opened')
    let fails = 1
    const createDocument = (kind: string) =>
      fails-- > 0 ? Promise.reject(new Error('The relay is down.')) : Promise.resolve(`new-${kind}`)
    await render(
      <template>
        <MeetingSetup
          @draft={{draft}}
          @agent={{agent}}
          @meeting={{meeting}}
          @user="ana"
          @createDocument={{createDocument}}
          @onOpenRoom={{onOpenRoom}}
        />
        <ol data-test-written>
          {{#each opened.lines as |line|}}
            <li data-test-written-line>{{line}}</li>
          {{/each}}
        </ol>
      </template>,
    )
    const setup = new MeetingSetupHarness(ember())
    // The check comes before the room.
    await setup.checkMeeting()
    await setup.openRoom()
    await setup.state.should.equal('failed')
    await setup.openError.should.equal('The room did not open. Try again.')
    await setup.openRoom()
    await setup.state.should.equal('open')
    await setup.openError.should.equal('')
    const lines = InlayHarness.at(ember(), testId('written'))
    await lines.text.should.equal('opened')
  })

  test('Back is off while the room opens, and on again when the room did not open', async function () {
    const { draft, agent } = designSetup('acme')
    const meeting = memoryMeeting()
    let fail: (error: Error) => void = () => {}
    const createDocument = () =>
      new Promise<string>((_resolve, reject) => {
        fail = reject
      })
    const back = () => {}
    await render(
      <template>
        <MeetingSetup
          @draft={{draft}}
          @agent={{agent}}
          @meeting={{meeting}}
          @user="ana"
          @createDocument={{createDocument}}
          @onBack={{back}}
        />
      </template>,
    )
    const setup = new MeetingSetupHarness(ember())
    await setup.checkMeeting()
    await setup.canLeave.should.be.true()
    // The relay does not answer yet: the room stays in the opening state.
    await setup.openRoom()
    await setup.state.should.equal('opening')
    await setup.canLeave.should.be.false()
    fail(new Error('The relay is down.'))
    await settled()
    await setup.state.should.equal('failed')
    await setup.canLeave.should.be.true()
  })

  test('"Open the room" writes the meeting before the first person joins', async function () {
    const { draft, agent } = designSetup('acme')
    const meeting = memoryMeeting()
    const written = new Written()
    const onOpenRoom = () => written.read(meeting)
    const createDocument = (kind: string) => Promise.resolve(`new-${kind}`)
    let next = 0
    const newId = () => `r${++next}`
    await render(
      <template>
        <MeetingSetup
          @draft={{draft}}
          @agent={{agent}}
          @meeting={{meeting}}
          @user="ana"
          @createDocument={{createDocument}}
          @newId={{newId}}
          @onOpenRoom={{onOpenRoom}}
        />
        <ol data-test-written>
          {{#each written.lines as |line|}}
            <li data-test-written-line>{{line}}</li>
          {{/each}}
        </ol>
      </template>,
    )
    const setup = new MeetingSetupHarness(ember())
    // The check comes before the room.
    await setup.checkMeeting()
    await setup.openRoom()
    await setup.state.should.equal('open')
    const lines = InlayHarness.at(ember(), testId('written'))
    await lines.text.should.contain(
      'info Q1 planning acme-legal 2027-01-14T10:00 45 America/New_York',
    )
    await lines.text.should.contain('host ana')
    await lines.text.should.contain(
      'agenda Review of Q4 numbers 10, Hiring plan 15, Budget for the Denver office 15, Next steps 5',
    )
    await lines.text.should.contain(
      'documents sheet-q4 Q4 numbers, slides-hiring Hiring plan, new-board Denver office options',
    )
  })

  /** What the fake server got in each turn, one line each: `roles | name | images`. */
  class TurnLog {
    @tracked lines: string[] = []
    add = (turn: AgentTurn) => {
      const images = turn.images.map(
        image => `${image.name} ${image.mediaType} ${image.colours.join(' ')}`,
      )
      const roles = turn.messages.map(message => message.role).join(' ')
      this.lines = [...this.lines, `${roles} | ${turn.draft.name} | ${images.join(', ')}`]
    }
    get text() {
      return this.lines.join(' / ')
    }
  }
  const turnLog = () => InlayHarness.at(ember(), testId('log'))

  /** A PNG of one colour, as a person drops it. */
  async function png(name: string, colour: string): Promise<File> {
    const canvas = document.createElement('canvas')
    canvas.width = 40
    canvas.height = 20
    const context = canvas.getContext('2d')!
    context.fillStyle = colour
    context.fillRect(0, 0, 40, 20)
    const blob = await new Promise<Blob>(resolve => canvas.toBlob(b => resolve(b!), 'image/png'))
    return new File([blob], name, { type: 'image/png' })
  }

  async function showModelAgent(reply: (turn: AgentTurn) => FakeReply, hold?: Promise<void>) {
    const draft = new SetupDraft({ zone: 'America/New_York' })
    const received = new TurnLog()
    const server = fakeAgentServer(turn => {
      received.add(turn)
      return reply(turn)
    }, hold)
    const agent = new RemoteSetupAgent({
      url: 'https://agent.example',
      library: SETUP_LIBRARY,
      today: '2026-12-17',
      zone: 'America/New_York',
      fetch: server.fetch,
    })
    await render(
      <template>
        <MeetingSetup @draft={{draft}} @agent={{agent}} @library={{SETUP_LIBRARY}} />
        <p data-test-log>{{received.text}}</p>
      </template>,
    )
    return { draft, setup: new MeetingSetupHarness(ember()) }
  }

  test('a model agent streams its reply, and its changes fill the draft', async function () {
    const { setup } = await showModelAgent(demoAgentReply)
    await setup.agentTexts.should.deep.equal([REMOTE_INTRO])
    await setup.progress.should.equal('Still needed: the name, the time and the agenda')
    await setup.answer('Q1 planning on Thursday 14 January at 5pm, make it 45 minuters')
    await setup.lastAgentText.should.equal(
      'Q1 planning is on Thursday 14 January at 5 PM for 45 minutes. Do you want brand colours? Give the address of your site.',
    )
    await setup.progress.should.equal('Ready to check')
    // The meeting has what the room needs, so "Check the meeting" is the main action.
    await setup.reviewIsMain.should.be.true()
    await setup.summary.should.contain('Name Q1 planning')
    await setup.summaryItems.should.have.length(3)
    await setup.answers.should.deep.equal([
      'Q1 planning on Thursday 14 January at 5pm, make it 45 minuters',
    ])
    await setup.answer('Use the livery of https://www.throughline.run/')
    await setup.summary.should.contain('Colours Throughline')
    // The second turn sends the whole conversation again, with the draft as it is now.
    await turnLog().text.should.equal('agent host |  |  / agent host agent host | Q1 planning |')
    await a11yAuditChecked()
  })

  test('while the agent works, the page shows what it does and takes no other message', async function () {
    let release = () => {}
    const hold = new Promise<void>(resolve => (release = resolve))
    const { setup } = await showModelAgent(demoAgentReply, hold)
    await setup.send('Use the livery of www.throughline.run')
    await setup.shownAgentStatus.should.equal('Reading www.throughline.run')
    await setup.busy.should.be.true()
    release()
    await setup.agentDone()
    await setup.busy.should.be.false()
    await setup.agentStatus.should.equal('')
    await setup.lastAgentText.should.equal(
      'I used the blue of the Throughline site as the accent, on a light background.',
    )
  })

  test('an image goes with the next message, with the colours that the page counted', async function () {
    const { setup } = await showModelAgent(() => [
      { type: 'text', text: 'Thanks.' },
      { type: 'done' },
    ])
    await setup.attachImages(await png('brand.png', '#6d28d9'))
    // The page reads the image after the change event.
    await setup.attachments.should.deep.equal(['brand.png'])
    await setup.answer('Make it look like this')
    await setup.attachments.should.deep.equal([])
    await setup.attachedTo.should.deep.equal(['brand.png'])
    await turnLog().text.should.equal('agent host |  | brand.png image/png #6d28d9')
    await a11yAuditChecked()
  })

  test('an image can be removed before the message goes, and an image over 5 MB is refused', async function () {
    const { setup } = await showModelAgent(() => [{ type: 'done' }])
    await setup.attachImages(await png('a.png', '#0e7490'))
    await setup.attachments.should.deep.equal(['a.png'])
    await setup.removeAttachment('a.png')
    await setup.attachments.should.deep.equal([])
    const large = new File([new Uint8Array(6 * 1024 * 1024)], 'large.png', { type: 'image/png' })
    await setup.attachImages(large)
    await setup.imageError.should.equal('large.png is larger than 5 MB.')
  })

  test('a message takes four images, also when the person drops them in two parts', async function () {
    const { setup } = await showModelAgent(() => [{ type: 'done' }])
    const names = ['a', 'b', 'c', 'd', 'e', 'f']
    const files = await Promise.all(names.map(name => png(`${name}.png`, '#0e7490')))
    // The page reads the first part while the second part comes.
    await Promise.all([setup.attachImages(files.slice(0, 3)), setup.attachImages(files.slice(3))])
    await setup.imageError.should.equal('A message has 4 images or fewer.')
    await setup.attachments.should.have.length(4)
  })

  test('the page releases the images of a message that the person did not send', async function () {
    const released = new ReleasedUrls()
    try {
      const { setup } = await showModelAgent(() => [{ type: 'done' }])
      await setup.attachImages(await png('a.png', '#0e7490'))
      await setup.attachments.should.deep.equal(['a.png'])
      await render(
        <template>
          <p data-test-log>{{released.count}}</p>
        </template>,
      )
      await turnLog().text.should.equal('1')
    } finally {
      released.end()
    }
  })

  test('Enter that ends a word of an input method does not send the message', async function () {
    const { setup } = await showModelAgent(() => [
      { type: 'text', text: 'Thanks.' },
      { type: 'done' },
    ])
    const composer = document.querySelector<HTMLTextAreaElement>(
      '[data-test-inlay-setup-composer]',
    )!
    await fillIn(composer, '会議')
    await triggerEvent(composer, 'keydown', { key: 'Enter', isComposing: true })
    // Safari ends the word before this event, and gives it the key code of an input method.
    await triggerEvent(composer, 'keydown', { key: 'Enter', keyCode: 229 })
    await setup.answers.should.deep.equal([])
    await triggerEvent(composer, 'keydown', { key: 'Enter' })
    await setup.answers.should.deep.equal(['会議'])
  })

  test('when the server fails, the agent continues with the scripted rules', async function () {
    const { setup } = await showModelAgent(() => 'fail')
    await setup.answer('Q1 planning')
    await setup.agentTexts.should.contain(REMOTE_FALLBACK)
    await setup.lastAgentText.should.equal('When does it start, and how long is it?')
    await setup.summary.should.contain('Name Q1 planning')
  })

  test('each step of the agent shows while it works, and "Stop" ends the turn', async function () {
    const hold = new Promise<void>(() => {})
    const { setup } = await showModelAgent(demoAgentReply, hold)
    await setup.activity.should.equal('')
    await setup.send('Use the livery of www.throughline.run')
    await setup.shownStep('Reading www.throughline.run')
    await setup.steps.should.deep.equal([{ text: 'Reading www.throughline.run', done: false }])
    await setup.activity.should.equal('Working')
    await setup.canStop.should.be.true()
    await setup.stop()
    await setup.agentDone()
    await setup.lastAgentText.should.equal('Stopped.')
    await setup.steps.should.deep.equal([{ text: 'Reading www.throughline.run', done: true }])
    await setup.canStop.should.be.false()
    await setup.activity.should.equal('')
    await a11yAuditChecked()
  })

  /** What the microphones of a test did, in order, as one line. */
  class OpenedMicrophones {
    @tracked lines: readonly string[] = []
    add(line: string) {
      this.lines = [...this.lines, line]
    }
    get text(): string {
      return this.lines.join(' / ')
    }
  }

  async function showVoice(
    devices: {
      getUserMedia: (constraints: MediaStreamConstraints) => Promise<MediaStream>
      enumerateDevices?: () => Promise<{ deviceId: string; kind: string; label: string }[]>
    } = silentDevices,
    extra: {
      speakers?: { label: string; speaker: FakeSpeaker; audio?: 'host' }[]
      onChooseMicrophone?: (id: string) => void
      opened?: OpenedMicrophones
      /** The fake agent server waits for it before it answers. */
      hold?: Promise<void>
      /** The engine of the transcript. Default: the fake engine of the host. */
      transcription?: { engine: string; allowThirdParty?: boolean }
    } = {},
  ) {
    ensureFakeVoice()
    const draft = new SetupDraft({ zone: 'America/New_York' })
    const speaker = new FakeSpeaker()
    const speakers = extra.speakers
    const onChooseMicrophone = extra.onChooseMicrophone
    const heard = () =>
      (speakers ?? []).map(choice => `${choice.label}: ${choice.speaker.said.length}`).join(' / ')
    const agent = new RemoteSetupAgent({
      url: 'https://agent.example',
      library: SETUP_LIBRARY,
      today: '2026-12-19',
      zone: 'America/New_York',
      fetch: fakeAgentServer(voiceAgentReply, extra.hold).fetch,
    })
    const transcription = extra.transcription ?? { engine: FAKE_VOICE_ENGINE }
    const read = () => speaker.said.join(' / ')
    await render(
      <template>
        <MeetingSetup
          @draft={{draft}}
          @agent={{agent}}
          @transcription={{transcription}}
          @devices={{devices}}
          @speaker={{speaker}}
          @speakers={{speakers}}
          @onChooseMicrophone={{onChooseMicrophone}}
        />
        <p data-test-log>{{(read)}}</p>
        <p data-test-voices>{{(heard)}}</p>
        <p data-test-opened>{{extra.opened.text}}</p>
      </template>,
    )
    return { setup: new MeetingSetupHarness(ember()) }
  }

  test('"Talk" says when a speech service hears the voice', async function () {
    const { setup } = await showVoice(silentDevices, {
      transcription: { engine: FAKE_SERVICE_ENGINE, allowThirdParty: true },
    })
    await setup.talk()
    await setup.voiceState.should.equal('listening')
    await setup.voiceAudio.should.equal('A speech service hears your voice.')
  })

  test('"Talk": the host talks, the agent gets it after a pause, and reads its reply aloud', async function () {
    const { setup } = await showVoice()
    await setup.canTalk.should.be.true()
    await setup.voiceState.should.equal(null)
    await setup.talk()
    await setup.voiceState.should.equal('listening')
    await setup.hasVoiceBar.should.be.true()
    await setup.activity.should.equal('Listening')
    await setup.orbLabel.should.equal('Mute')
    await setup.voiceLine.should.equal('Talk naturally. Pause, and the agent answers.')
    await setup.voiceAudio.should.equal('Your voice goes to the transcript server of this site.')
    await a11yAuditChecked()

    await say(VOICE_LINES[0])
    await setup.hearing.should.equal(VOICE_LINES[0])
    await setup.voiceIn('speaking')
    await setup.answers.should.deep.equal([VOICE_LINES[0]])
    await setup.summary.should.contain('Name Throughline weekly')
    // The big button mutes in each state; Stop skips the rest of the reply.
    await setup.orbLabel.should.equal('Mute')
    await setup.stopLabel.should.equal('Skip the rest')
    // The microphone is off while the agent answers, so the agent does not hear itself.
    await setup.microphoneNote.should.equal('Microphone paused while the agent answers')
    await setup.voiceLevel.should.equal(0)
    await turnLog().text.should.equal(
      'Thursday the 24th, 10:00 to 10:45, with three items that fill the slot. Do you want colours from your site?',
    )
    await setup.pressStop()
    await setup.voiceIn('listening')
    await setup.stopLabel.should.equal('')
    await setup.microphoneNote.should.equal('')
    await setup.voiceBarCount.should.equal(32)

    // Reading aloud can be off; the reply still shows.
    await setup.readsAloud.should.be.true()
    await setup.toggleReadAloud()
    await setup.readsAloud.should.be.false()
    await say(VOICE_LINES[1])
    await setup.shownStep('Reading throughline.run')
    await setup.agentDone()
    await setup.voiceIn('listening')
    await setup.summary.should.contain('Colours Throughline')
    await setup.steps.should.deep.equal([{ text: 'Reading throughline.run', done: true }])

    // Mute: the agent does not hear the person.
    await setup.pressOrb()
    await setup.orbLabel.should.equal('Unmute')
    await setup.activity.should.equal('Muted')
    await say('Not this.')
    await setup.hearing.should.equal('')

    await setup.endVoice()
    await setup.hasVoiceBar.should.be.false()
    await setup.voiceState.should.equal('off')
  })

  test('"Talk": the bars make a slow wave while the agent works, and the microphone is paused', async function () {
    let answer: () => void = () => undefined
    const hold = new Promise<void>(resolve => (answer = resolve))
    const { setup } = await showVoice(silentDevices, { hold })
    await setup.talk()
    await setup.barsWave.should.be.false()
    await say(VOICE_LINES[0])
    await setup.voiceIn('working')
    await setup.barsWave.should.be.true()
    await setup.microphoneNote.should.equal('Microphone paused while the agent answers')
    answer()
    await setup.voiceIn('speaking')
    await setup.barsWave.should.be.false()
  })

  test('"Talk": the big button mutes while the agent works: the agent does not speak, and the microphone stays off after the reply', async function () {
    let answer: () => void = () => undefined
    const hold = new Promise<void>(resolve => (answer = resolve))
    const { setup } = await showVoice(silentDevices, { hold })
    await setup.talk()
    await say(VOICE_LINES[0])
    await setup.voiceIn('working')
    await setup.orbLabel.should.equal('Mute')
    await setup.stopLabel.should.equal('Stop the agent')
    await setup.pressOrb()
    await setup.orbLabel.should.equal('Unmute')
    answer()
    await setup.voiceIn('listening')
    await setup.activity.should.equal('Muted')
    await say('Not this.')
    await setup.hearing.should.equal('')
    await setup.pressOrb()
    await setup.orbLabel.should.equal('Mute')
  })

  test('"Talk": the big button mutes the conversation while the agent speaks', async function () {
    const { setup } = await showVoice(silentDevices)
    await setup.talk()
    await say(VOICE_LINES[0])
    await setup.voiceIn('speaking')
    await setup.pressOrb()
    await setup.orbLabel.should.equal('Unmute')
    await setup.voiceIn('listening')
    await setup.activity.should.equal('Muted')
  })

  test('"Talk" lists the microphones, and opens the one that the host chooses', async function () {
    const opened = new OpenedMicrophones()
    const devices = {
      getUserMedia: (constraints: MediaStreamConstraints) => {
        const audio = constraints.audio as MediaTrackConstraints
        opened.add(
          `opened ${(audio.deviceId as { exact: string } | undefined)?.exact ?? 'default'}`,
        )
        return silentDevices.getUserMedia()
      },
      enumerateDevices: () =>
        Promise.resolve([
          { deviceId: 'desk', kind: 'audioinput', label: 'Desk microphone' },
          { deviceId: 'cam', kind: 'videoinput', label: 'Camera' },
          { deviceId: 'headset', kind: 'audioinput', label: 'Headset' },
        ]),
    }
    const { setup } = await showVoice(devices, {
      onChooseMicrophone: id => opened.add(`chose ${id}`),
      opened,
    })
    await setup.talk()
    await setup.microphones.should.deep.equal(['Desk microphone', 'Headset'])
    await setup.chooseMicrophone('Headset')
    await setup.voiceIn('listening')
    await InlayHarness.at(ember(), testId('opened')).text.should.equal(
      'opened default / chose headset / opened headset',
    )
    await a11yAuditChecked()
  })

  test('"Read replies aloud" shows when it is off, and the host chooses the voice', async function () {
    const natural = new FakeSpeaker()
    const browser = new FakeSpeaker()
    const { setup } = await showVoice(silentDevices, {
      speakers: [
        { label: 'Natural (this site)', speaker: natural, audio: 'host' },
        { label: 'Browser', speaker: browser },
      ],
    })
    await setup.talk()
    await setup.voices.should.deep.equal(['Natural (this site)', 'Browser'])
    await setup.voiceAudio.should.equal(
      'Your voice and the replies go to the transcript server of this site.',
    )
    await setup.chooseVoice('Browser')
    await setup.voiceAudio.should.equal('Your voice goes to the transcript server of this site.')
    await say(VOICE_LINES[0])
    await setup.voiceIn('speaking')
    await InlayHarness.at(ember(), testId('voices')).text.should.equal(
      'Natural (this site): 0 / Browser: 1',
    )
    await setup.pressStop()
    await setup.voiceIn('listening')
    await setup.toggleReadAloud()
    await setup.readsAloud.should.be.false()
    // Off: no voice menu, and the button says that it is off.
    await setup.voices.should.deep.equal([])
    await a11yAuditChecked()
  })

  test('"Talk" says so when the page cannot use the microphone, and the composer stays', async function () {
    const { setup } = await showVoice(refusedDevices)
    await setup.talk()
    await setup.voiceState.should.equal('failed')
    await setup.voiceError.should.equal(
      'The page cannot use your microphone. Allow it in the browser, or type instead.',
    )
    await setup.hasVoiceBar.should.be.false()
    await setup.canTalk.should.be.true()
  })

  test('without the engines of the transcript, the page has no "Talk"', async function () {
    const { setup } = await showModelAgent(demoAgentReply)
    await setup.canTalk.should.be.false()
  })

  test('the scripted agent takes the colours of an image', async function () {
    const draft = new SetupDraft({ zone: 'America/New_York' })
    const agent = new ScriptedSetupAgent({ today: '2026-12-17' })
    await render(<template><MeetingSetup @draft={{draft}} @agent={{agent}} /></template>)
    const setup = new MeetingSetupHarness(ember())
    await setup.attachImages(await png('logo.png', '#1e3a5f'))
    await setup.attachments.should.deep.equal(['logo.png'])
    await setup.answer('')
    await setup.chooseMode('By hand')
    await setup.tokens.should.contain('#1e3a5f')
  })
})

/** What the meeting has, line by line, after "Open the room". */
class Written {
  @tracked lines: string[] = []

  add(line: string) {
    this.lines = [...this.lines, line]
  }

  read(meeting: Meeting) {
    const { title, tenant, start, minutes, zone } = meeting.info()
    this.lines = [
      `info ${title} ${tenant} ${start ?? ''} ${minutes ?? ''} ${zone ?? ''}`,
      `host ${meeting
        .roles()
        .map(role => role.user)
        .join(' ')}`,
      `agenda ${meeting
        .agendaItems()
        .map(item => `${item.title} ${item.minutes ?? ''}`)
        .join(', ')}`,
      `documents ${meeting
        .documents()
        .map(document => `${document.doc} ${document.title}`)
        .join(', ')}`,
    ]
  }
}
