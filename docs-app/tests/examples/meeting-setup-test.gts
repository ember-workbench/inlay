// The samples of kinds/meeting-setup.md. Each region is a code block of that page, and
// tests/unit/samples-test.ts checks that the page shows the code that runs here.
import { module, test } from 'qunit'
import { setupRenderingTest } from 'ember-qunit'
import { render } from '@ember/test-helpers'
import { tracked } from '@glimmer/tracking'
import { testId } from '@harnessed-ts/core'
import { ember } from '@harnessed-ts/ember'
import {
  contrast,
  createDoc,
  MemoryMap,
  proposeLivery,
  roomLiveryValue,
  themeFile,
} from '@inlay-ts/core'
import type { Meeting, RecordMap } from '@inlay-ts/core'
import {
  ACME_LEGAL_LIVERY,
  liveryStyle,
  MeetingHeader,
  MeetingSetup,
  openRoom,
  RemoteSetupAgent,
  ScriptedSetupAgent,
  SetupDraft,
} from '@inlay-ts/ember'
import type { LibraryDocument, SetupAgent, SetupEntry, SetupFill } from '@inlay-ts/ember'
import { InlayHarness, MeetingHeaderHarness, MeetingSetupHarness } from '@inlay-ts/test-support'

/** A meeting document in memory. */
function memoryMeeting(): Meeting {
  const maps = new Map<string, RecordMap>()
  return createDoc(
    {
      engine: { name: 'memory', capabilities: {} },
      map: (name: string) => {
        const map = maps.get(name) ?? new MemoryMap()
        maps.set(name, map)
        return map
      },
    },
    'meeting',
  )
}

/** Text that a sample writes next to what it renders. */
class Shown {
  @tracked lines: string[] = []
}

module('Guide | meeting setup', function (hooks) {
  setupRenderingTest(hooks)

  test('the host tells the agent about the meeting in one message', async function () {
    // #region render
    const library: LibraryDocument[] = [
      { doc: 'sheet-q4', kind: 'sheet', title: 'Q4 numbers' },
      { doc: 'slides-hiring', kind: 'slides', title: 'Hiring plan' },
    ]
    const draft = new SetupDraft({ zone: 'America/New_York' })
    const agent = new ScriptedSetupAgent({ library, today: '2026-12-17' })
    await render(
      <template><MeetingSetup @draft={{draft}} @agent={{agent}} @library={{library}} /></template>,
    )
    // #endregion
    // #region harness
    const setup = new MeetingSetupHarness(ember())
    await setup.answer(
      'Q1 planning, Thursday 14 January at 10 for 45 minutes, Eastern time.\n' +
        'Agenda: review of Q4 numbers 10 min, hiring plan 15, next steps',
    )
    await setup.summary.should.contain('Name Q1 planning')
    await setup.summaryItems.should.deep.equal([
      'Review of Q4 numbers 10 min',
      'Hiring plan 15 min',
      'Next steps 5 min',
    ])
    await setup.progress.should.equal('Ready to check')
    // The agent asks only for what is missing: the documents, then the colours.
    await setup.answer('no')
    await setup.answer('no')
    await setup.checkMeeting()
    await setup.step.should.equal('check')
    // #endregion
  })

  test('the livery: a proposal from colours, a contrast check and the theme file', async function () {
    const shown = new Shown()
    await render(
      <template>
        <ul data-test-shown>
          {{#each shown.lines as |line|}}
            <li>{{line}}</li>
          {{/each}}
        </ul>
      </template>,
    )
    // #region livery
    const proposal = proposeLivery(['#1e3a5f', '#b7791f', '#fbf8f3'], ACME_LEGAL_LIVERY)
    const roles = proposal.drops.map(drop => `${drop.hex} ${drop.role}`)
    const ratio = contrast('#ffffff', proposal.livery.accent).toFixed(1)
    const file = themeFile(proposal.livery)
    // #endregion
    shown.lines = [...roles, `white on the accent ${ratio}:1`, file]
    const text = InlayHarness.at(ember(), testId('shown'))
    await text.text.should.contain('#1e3a5f accent')
    await text.text.should.contain('#b7791f unused')
    await text.text.should.contain('#fbf8f3 background')
    await text.text.should.contain('white on the accent 11.5:1')
    await text.text.should.contain('/* livery/acme-legal.css · tenant acme-legal */')
    await text.text.should.contain('--inlay-meeting-accent: #1e3a5f;')
  })

  test('"Open the room" writes the meeting, and the room shows it', async function () {
    const draft = new SetupDraft({ zone: 'America/New_York' })
    const agent = new ScriptedSetupAgent({ today: '2026-12-17' })
    await agent.answer('Q1 planning', draft)
    await agent.answer('Thursday 14 January at 10, for 45 minutes. Eastern time.', draft)
    await agent.answer('Review of Q4 numbers, 10 min\nNext steps', draft)
    draft.newDocument('board', 'Denver office options')
    // #region open-room
    const meeting = memoryMeeting()
    await openRoom(meeting, draft.preset(), {
      host: 'ana',
      // Makes a new, empty Inlay document and gives its id. No outside file is read.
      createDocument: (kind, title) => Promise.resolve(`${kind}:${title}`),
    })
    // #endregion
    const now = () => Date.parse('2027-01-14T15:13:00Z')
    await render(
      <template>
        <MeetingHeader @meeting={{meeting}} @livery={{ACME_LEGAL_LIVERY}} @now={{now}} />
      </template>,
    )
    const header = new MeetingHeaderHarness(ember())
    await header.title.should.equal('Q1 planning')
    await header.when.should.equal('Thu Jan 14, 10:00 to 10:45 AM Eastern')
    await header.left.should.equal('32 min left')
  })

  test('the livery of a room: each guest reads it, and ignores a value that is not valid', async function () {
    const shown = new Shown()
    await render(
      <template>
        <ul data-test-shown>
          {{#each shown.lines as |line|}}
            <li>{{line}}</li>
          {{/each}}
        </ul>
      </template>,
    )
    const draft = new SetupDraft({ zone: 'America/New_York' })
    draft.dropColours([], ACME_LEGAL_LIVERY)
    const meeting = memoryMeeting()
    await openRoom(meeting, draft.preset(), {
      host: 'ana',
      createDocument: () => Promise.reject(new Error('The draft has no new document.')),
    })
    // #region room-livery
    // The page of each guest: the livery of the room, or undefined.
    const livery = meeting.livery()
    const style = livery ? liveryStyle(livery) : ''
    // #endregion
    // A person writes CSS into the meeting by hand. No page reads it.
    meeting.infoMap.set('livery', {
      ...roomLiveryValue(ACME_LEGAL_LIVERY),
      accent: 'red; background: url(x)',
    })
    shown.lines = [
      `brand ${livery?.brand ?? ''}`,
      style,
      `after a bad write ${meeting.livery()?.brand ?? 'no livery'}`,
    ]
    const text = InlayHarness.at(ember(), testId('shown'))
    await text.text.should.contain('brand Acme Legal')
    await text.text.should.contain('--inlay-meeting-accent: #1e3a5f')
    await text.text.should.contain('--background: #fbf8f3')
    await text.text.should.contain('after a bad write no livery')
  })

  test('an agent of your own fills the same draft as the form', async function () {
    // #region agent
    /**
     * An agent with one question. It fills the name, through the functions of the form. A
     * `summary` entry shows the meeting so far in the interview.
     */
    class NameAgent implements SetupAgent {
      readonly questions = 1
      @tracked answered = 0
      @tracked transcript: readonly SetupEntry[] = [
        { id: 1, from: 'agent', text: 'What is the name of the meeting?' },
      ]

      question() {
        return this.answered === 0 ? 'What is the name of the meeting?' : undefined
      }

      answer(text: string, fill: SetupFill) {
        fill.setName(text)
        this.answered = 1
        this.transcript = [
          ...this.transcript,
          { id: 2, from: 'person', text, filled: 'Filled: Name' },
          { id: 3, from: 'summary', text: '' },
        ]
        return Promise.resolve()
      }

      drop(colours: readonly string[], fill: SetupFill) {
        fill.dropColours(colours)
        return Promise.resolve()
      }
    }
    // #endregion
    const draft = new SetupDraft({ zone: 'America/New_York' })
    const agent = new NameAgent()
    await render(<template><MeetingSetup @draft={{draft}} @agent={{agent}} /></template>)
    const setup = new MeetingSetupHarness(ember())
    await setup.progress.should.equal('Still needed: the name, the time and the agenda')
    await setup.answer('Board review')
    // With an agent, the page shows the interview and no form.
    await setup.summary.should.contain('Name Board review')
  })

  test('an agent that calls a model, through the setup agent server', async function () {
    const library: LibraryDocument[] = [{ doc: 'sheet-q4', kind: 'sheet', title: 'Q4 numbers' }]
    // A fake setup agent server: it names the meeting and replies.
    const agentServer = () => {
      const events = [
        { type: 'op', op: { op: 'meeting', name: 'Q1 planning' } },
        { type: 'text', text: 'Q1 planning it is. When does it start?' },
        { type: 'done' },
      ]
      const body = events.map(event => `${JSON.stringify(event)}\n`).join('')
      return Promise.resolve(new Response(body))
    }
    // #region remote
    const agent = new RemoteSetupAgent({
      url: 'https://agent.example.com',
      library,
      // The page sends each turn with this function. The default is the fetch of the browser.
      fetch: agentServer,
    })
    // #endregion
    const draft = new SetupDraft({ zone: 'America/New_York' })
    await render(
      <template><MeetingSetup @draft={{draft}} @agent={{agent}} @library={{library}} /></template>,
    )
    const setup = new MeetingSetupHarness(ember())
    await setup.answer('Q1 planning')
    await setup.lastAgentText.should.equal('Q1 planning it is. When does it start?')
    await setup.summary.should.contain('Name Q1 planning')
    await setup.progress.should.equal('Still needed: the time and the agenda')
  })

  test('the host can talk to the agent', async function () {
    const agent = new ScriptedSetupAgent()
    const draft = new SetupDraft({ zone: 'America/New_York' })
    // #region talk
    // The engines of the transcript, in order, as the call takes them.
    const transcription = [
      { engine: 'remote', options: { url: 'wss://transcribe.example.com' } },
      { engine: 'browser', allowThirdParty: true },
    ]
    // The microphone. A page passes `navigator.mediaDevices`.
    const devices = navigator.mediaDevices
    await render(
      <template>
        <MeetingSetup
          @draft={{draft}}
          @agent={{agent}}
          @transcription={{transcription}}
          @devices={{devices}}
        />
      </template>,
    )
    // #endregion
    const setup = new MeetingSetupHarness(ember())
    await setup.canTalk.should.be.true()
  })
})
