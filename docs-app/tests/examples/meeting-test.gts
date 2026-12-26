// The samples of kinds/meeting.md and kinds/meeting-components.md. Each region is a code block of
// a page, and tests/unit/samples-test.ts checks that the page shows the code that runs here.
//
// The fake media of the test-app stories is not in reach of the guide, so this test has its own
// small fakes: a camera that is a canvas stream, and a call in memory (NFR-B1).
import { module, test } from 'qunit'
import { setupRenderingTest } from 'ember-qunit'
import { render, settled } from '@ember/test-helpers'
import { tracked } from '@glimmer/tracking'
import { testId } from '@harnessed-ts/core'
import { ember } from '@harnessed-ts/ember'
import { createDoc, MemoryMap, registerTranscriber, transcriberAudio } from '@inlay-ts/core'
import type {
  Meeting,
  MeetingDocument,
  RecordMap,
  TranscriptionConfig,
  TranscriptText,
} from '@inlay-ts/core'
import {
  ensureBrowserTranscriber,
  MeetingCall,
  MeetingPanel,
  MeetingPrejoin,
} from '@inlay-ts/ember'
import type {
  CallLike,
  CallMediaTrack,
  CallPeerLike,
  CallRemoteTrack,
  CallTrackKind,
  MeetingDevices,
  MeetingTexts,
  PrejoinChoice,
} from '@inlay-ts/ember'
import {
  InlayHarness,
  MeetingCallHarness,
  MeetingPanelHarness,
  MeetingPrejoinHarness,
} from '@inlay-ts/test-support'

/** A document in memory with the maps of a Dovetail `DocHandle`. */
function memoryDoc() {
  const maps = new Map<string, RecordMap>()
  return {
    engine: { name: 'memory', capabilities: {} },
    map(name: string): RecordMap {
      const map = maps.get(name) ?? new MemoryMap()
      maps.set(name, map)
      return map
    },
  }
}

/** A meeting in memory: "Weekly" of the tenant "acme", with Ana as the host. */
function memoryMeeting(): Meeting {
  const meeting = createDoc(memoryDoc(), 'meeting')
  meeting.setup({ title: 'Weekly', tenant: 'acme', host: 'ana' })
  return meeting
}

/** Each fake track of a test, so the test can stop them. */
const tracks = new Set<MediaStreamTrack>()

/** A camera with no camera: the video track of a canvas. */
function canvasTrack(): MediaStreamTrack {
  const canvas = document.createElement('canvas')
  canvas.width = 160
  canvas.height = 90
  const [track] = canvas.captureStream(1).getVideoTracks()
  if (!track) throw new Error('The canvas gave no video track.')
  tracks.add(track)
  return track
}

/** A microphone with no microphone: the audio track of a silent Web Audio node. */
function silentTrack(): MediaStreamTrack {
  const [track] = new AudioContext().createMediaStreamDestination().stream.getAudioTracks()
  if (!track) throw new Error('Web Audio gave no audio track.')
  tracks.add(track)
  return track
}

/** The media devices of the browser, with one camera and no microphone. */
const fakeDevices: MeetingDevices = {
  getUserMedia: () => Promise.resolve(new MediaStream([canvasTrack()])),
  enumerateDevices: () =>
    Promise.resolve([{ deviceId: 'cam', kind: 'videoinput', label: 'Front camera' }]),
}

const NAMES: Record<string, string> = { ana: 'Ana Lima', ben: 'Ben Okafor' }

// #region call-like
/** A call in memory: a `CallLike` for tests and stories, with no network. */
class MemoryCall implements CallLike {
  state = { value: 'lobby' }
  error: string | undefined
  full = false
  peers: CallPeerLike[] = []
  remoteTracks: CallRemoteTrack[] = []
  #tracks = new Map<CallTrackKind, CallMediaTrack>()
  #listeners = new Set<() => void>()

  local(kind: CallTrackKind) {
    return this.#tracks.get(kind)
  }
  join() {
    this.#change(() => (this.state = { value: 'connected' }))
  }
  leave() {
    this.#change(() => (this.state = { value: 'left' }))
  }
  publish(kind: CallTrackKind, track: CallMediaTrack) {
    this.#change(() => this.#tracks.set(kind, track))
  }
  replace(kind: CallTrackKind, track: CallMediaTrack) {
    this.#change(() => this.#tracks.set(kind, track))
  }
  unpublish(kind: CallTrackKind) {
    this.#change(() => this.#tracks.delete(kind))
  }
  mute(kind: CallTrackKind, muted: boolean) {
    const track = this.#tracks.get(kind)
    if (track) this.#change(() => (track.enabled = !muted))
  }
  muted(kind: CallTrackKind) {
    return !(this.#tracks.get(kind)?.enabled ?? false)
  }
  subscribe(listener: () => void) {
    this.#listeners.add(listener)
    return () => this.#listeners.delete(listener)
  }
  #change(write: () => unknown) {
    write()
    for (const listener of [...this.#listeners]) listener()
  }
}
// #endregion

/** The ids of the documents that the panel opened, as one text. */
class Opened {
  @tracked docs = ''
  add = (doc: string) => (this.docs = this.docs ? `${this.docs} ${doc}` : doc)
}

/** The text of the element `data-test-<id>`. */
const shown = (id: string) => InlayHarness.at(ember(), testId(id)).text

module('Guide | meeting', function (hooks) {
  setupRenderingTest(hooks)
  hooks.afterEach(() => {
    for (const track of tracks) track.stop()
    tracks.clear()
  })

  test('the records of a meeting document', async function () {
    const handle = memoryDoc()
    // #region create
    const meeting = createDoc(handle, 'meeting')
    meeting.setup({ title: 'Weekly', tenant: 'acme', host: 'ana' })
    // #endregion
    // #region agenda
    meeting.addAgendaItem({ id: 'a1', title: 'News' })
    meeting.addAgendaItem({ id: 'a2', title: 'Plans' })
    meeting.setAgendaDone('a1', true)
    meeting.agendaItems().map(item => item.title) // ['News', 'Plans']
    // #endregion
    // #region chat
    meeting.say({ id: 'm1', user: 'ana', name: 'Ana Lima', text: 'Hello', at: 1000 })
    meeting.messages() // [{ id: 'm1', user: 'ana', name: 'Ana Lima', text: 'Hello', at: 1000 }]
    // #endregion
    // #region transcript
    meeting.setTranscribing('ana', true)
    meeting.addLine({ id: 'l1', user: 'ana', name: 'Ana Lima', text: 'Hello all.', at: 1500 })
    meeting.transcript() // [{ id: 'l1', user: 'ana', name: 'Ana Lima', text: 'Hello all.', at: 1500 }]
    // #endregion
    // #region hands
    meeting.raiseHand({ user: 'ben', name: 'Ben Okafor', at: 2000 })
    meeting.hasHand('ben') // true
    meeting.lowerHand('ben')
    // #endregion
    // #region reactions
    meeting.react({ user: 'ben', name: 'Ben Okafor', reaction: 'clap', at: 1000 })
    meeting.reactions(5000) // [{ user: 'ben', name: 'Ben Okafor', reaction: 'clap', at: 1000 }]
    meeting.reactions(11000) // []: a reaction shows for REACTION_MS (10 s)
    // #endregion
    // #region documents
    meeting.openDocument({ id: 'd1', doc: 'plan-2027', kind: 'board', title: 'The plan' })
    meeting.documents().map(document => document.kind) // ['board']
    // #endregion
    // #region present
    meeting.present({ user: 'ana', name: 'Ana Lima', document: 'd1', at: 2500 })
    meeting.presentation() // { user: 'ana', name: 'Ana Lima', document: 'd1', at: 2500 }
    meeting.stopPresenting('ana')
    // #endregion
    // #region roles
    meeting.setRole('ana', 'ben', 'cohost')
    meeting.request('ben', { id: 'r1', type: 'mute', target: 'chi', at: 3000 })
    meeting.requestsFor('chi') // [{ id: 'r1', type: 'mute', target: 'chi', by: 'ben', at: 3000 }]
    // #endregion
    const refused = (() => {
      try {
        // #region not-a-host
        meeting.request('chi', { id: 'r2', type: 'remove', target: 'ben', at: 3000 }) // throws
        // #endregion
        return ''
      } catch (error) {
        return error instanceof Error ? error.message : ''
      }
    })()
    const summary = [
      meeting.info().title,
      meeting.info().tenant,
      meeting
        .agendaItems()
        .map(item => `${item.done ? '[x]' : '[ ]'} ${item.title}`)
        .join(', '),
      meeting
        .messages()
        .map(message => `${message.name}: ${message.text}`)
        .join(', '),
      `hands ${meeting.hands().length}`,
      `reactions ${meeting.reactions(5000).length} then ${meeting.reactions(11000).length}`,
      meeting
        .documents()
        .map(document => `${document.kind} ${document.doc}`)
        .join(', '),
      meeting
        .requestsFor('chi')
        .map(request => `${request.type} by ${request.by}`)
        .join(', '),
    ].join(' | ')
    await render(
      <template>
        <p data-test-summary>{{summary}}</p>
        <p data-test-refused>{{refused}}</p>
      </template>,
    )
    await shown('summary').should.equal(
      'Weekly | acme | [x] News, [ ] Plans | Ana Lima: Hello | hands 0 | reactions 1 then 0 | board plan-2027 | mute by ben',
    )
    await shown('refused').should.equal('Only a host or a co-host can make this request.')
  })

  test('the pre-join check publishes the tracks and joins the call', async function () {
    const call = new MemoryCall()
    const devices = fakeDevices
    // #region prejoin
    const join = (choice: PrejoinChoice) => {
      if (choice.video) call.publish('video', choice.video)
      if (choice.audio) call.publish('audio', choice.audio)
      call.join()
    }
    await render(
      <template>
        <MeetingPrejoin @devices={{devices}} @name='Ana Lima' @onJoin={{join}} />
      </template>,
    )
    // #endregion
    // #region prejoin-harness
    const check = new MeetingPrejoinHarness(ember())
    await check.state.should.equal('ready')
    await check.cameras.should.deep.equal(['Front camera'])
    await check.join()
    // #endregion
    const state = () => `${call.state.value}, ${call.local('video') ? 'video' : 'no video'}`
    await render(
      <template>
        <p data-test-call>{{state}}</p>
      </template>,
    )
    await shown('call').should.equal('connected, video')
  })

  test('the call view shows a tile for each person and the request of a host', async function () {
    const call = new MemoryCall()
    call.publish('video', { id: 'camera', kind: 'video', enabled: true })
    call.publish('audio', { id: 'microphone', kind: 'audio', enabled: true })
    call.join()
    call.peers = [{ peer: 'ben', session: 's-ben', state: 'connected' }]
    const meeting = memoryMeeting()
    meeting.setRole('ana', 'ben', 'cohost')
    // #region call
    const nameOf = (peer: string) => NAMES[peer] ?? peer
    await render(
      <template>
        <MeetingCall
          @call={{call}}
          @name='Ana Lima'
          @nameOf={{nameOf}}
          @meeting={{meeting}}
          @user='ana'
        />
      </template>,
    )
    // #endregion
    // #region call-harness
    const view = new MeetingCallHarness(ember())
    await view.state.should.equal('connected')
    await view.tiles.should.deep.equal(['Ana Lima (you)', 'Ben Okafor'])
    await view.controls.should.deep.equal([
      'Mute microphone',
      'Turn off camera',
      'Speaker view',
      'More',
      'Leave',
    ])
    // #endregion
    // #region mute-request
    meeting.request('ben', { id: 'r1', type: 'mute', target: 'ana', at: Date.now() })
    await settled()
    await view.muteRequest.should.equal('A host asks you to mute your microphone.')
    // #endregion
    await view.dismissMuteRequest()
    await view.muteRequest.should.be.null()
  })

  test('the call writes the words of the user into the transcript', async function () {
    const call = new MemoryCall()
    call.publish('audio', silentTrack())
    call.join()
    const meeting = memoryMeeting()
    let heard: ((text: TranscriptText) => void) | undefined
    // #region transcriber
    const remove = registerTranscriber('acme-speech', {
      audio: 'host',
      create: () => ({
        start(track, onText) {
          heard = onText
        },
        stop() {
          heard = undefined
        },
      }),
    })
    // #endregion
    try {
      // #region transcription
      const transcription: TranscriptionConfig = { engine: 'acme-speech', language: 'en-US' }
      await render(
        <template>
          <MeetingCall
            @call={{call}}
            @name='Ana Lima'
            @meeting={{meeting}}
            @user='ana'
            @transcription={{transcription}}
          />
          <MeetingPanel @meeting={{meeting}} @user='ana' @name='Ana Lima' />
        </template>,
      )
      // #endregion
      // #region transcription-harness
      const view = new MeetingCallHarness(ember())
      const panel = new MeetingPanelHarness(ember())
      await panel.open('Transcript')
      await panel.toggleTranscript()
      await view.transcribing.should.equal(
        'The meeting writes a transcript of your words. The audio goes to the server of the meeting.',
      )
      heard?.({ text: 'Hello all.', final: true })
      await settled()
      await panel.transcript.should.deep.equal(['Ana Lima: Hello all.'])
      // #endregion
    } finally {
      remove()
    }
    ensureBrowserTranscriber()
    // #region remote
    const remote: TranscriptionConfig = {
      engine: 'remote',
      language: 'en-US',
      options: { url: 'wss://meet.example.com/speech' },
    }
    transcriberAudio(remote) // 'host'
    // #endregion
    // #region browser
    const browser: TranscriptionConfig = { engine: 'browser', allowThirdParty: true }
    transcriberAudio(browser) // 'third-party'
    // #endregion
  })

  test('the panel has the chat, the hands, the reactions and the agenda', async function () {
    const meeting = memoryMeeting()
    // #region panel
    await render(
      <template><MeetingPanel @meeting={{meeting}} @user='ana' @name='Ana Lima' /></template>,
    )
    // #endregion
    // #region panel-harness
    const panel = new MeetingPanelHarness(ember())
    await panel.tabs.should.deep.equal([
      'Chat',
      'Hands',
      'Reactions',
      'Agenda',
      'Documents',
      'Transcript',
    ])
    await panel.send('Hello')
    await panel.messages.should.deep.equal(['Ana Lima: Hello'])
    await panel.open('Hands')
    await panel.toggleHand()
    await panel.hands.should.deep.equal(['Ana Lima'])
    // #endregion
    // #region announce
    meeting.say({ id: 'b1', user: 'ben', name: 'Ben Okafor', text: 'Hi', at: Date.now() })
    await settled()
    await panel.announcement.should.equal('Message from Ben Okafor: Hi')
    // #endregion
  })

  test('the panel opens the documents of the meeting and marks the presented one', async function () {
    const meeting = memoryMeeting()
    meeting.openDocument({ id: 'd1', doc: 'plan-2027', kind: 'board', title: 'The plan' })
    const opened = new Opened()
    // #region open-document
    const openDocument = (document: MeetingDocument) => opened.add(document.doc)
    await render(
      <template>
        <p data-test-opened>{{opened.docs}}</p>
        <MeetingPanel
          @meeting={{meeting}}
          @user='ana'
          @name='Ana Lima'
          @onOpenDocument={{openDocument}}
        />
      </template>,
    )
    // #endregion
    // #region present-harness
    const panel = new MeetingPanelHarness(ember())
    meeting.present({ user: 'ben', name: 'Ben Okafor', document: 'd1', at: Date.now() })
    await settled()
    await panel.announcement.should.equal('Ben Okafor presents The plan.')
    await panel.open('Documents')
    await panel.presenting.should.deep.equal(['The plan'])
    // #endregion
    await panel.documents.should.deep.equal(['The plan'])
    await panel.openDocument('The plan')
    await shown('opened').should.equal('plan-2027')
  })

  test('a host app with a stage decides each presentation, and disables Open', async function () {
    const meeting = memoryMeeting()
    meeting.openDocument({ id: 'd1', doc: 'plan-2027', kind: 'board', title: 'The plan' })
    const opened = new Opened()
    const openDocument = (document: MeetingDocument) => opened.add(document.doc)
    const onStage = true
    // #region stage-host
    const present = (document: MeetingDocument) => opened.add(`present ${document.title}`)
    await render(
      <template>
        <p data-test-opened>{{opened.docs}}</p>
        <MeetingPanel
          @meeting={{meeting}}
          @user='ana'
          @name='Ana Lima'
          @tab='documents'
          @onOpenDocument={{openDocument}}
          @openDisabled={{onStage}}
          @onPresent={{present}}
        />
      </template>,
    )
    // #endregion
    const panel = new MeetingPanelHarness(ember())
    await panel.canOpen('The plan').should.be.false()
    await panel.present('The plan')
    await shown('opened').should.equal('present The plan')
    await panel.presenting.should.deep.equal([])
  })

  test('the call view marks the tile of the presenter', async function () {
    const call = new MemoryCall()
    call.join()
    call.peers = [{ peer: 'ben', session: 's-ben', state: 'connected' }]
    const nameOf = (peer: string) => NAMES[peer] ?? peer
    // #region presenter-tile
    await render(
      <template>
        <MeetingCall @call={{call}} @name='Ana Lima' @nameOf={{nameOf}} @presenter='ben' />
      </template>,
    )
    const view = new MeetingCallHarness(ember())
    await view.presenting.should.deep.equal(['Ben Okafor'])
    await view.presentingMark.should.equal('Presenting')
    // #endregion
  })

  test('the livery of a host: texts and CSS custom properties', async function () {
    const meeting = memoryMeeting()
    // #region livery
    const texts: Partial<MeetingTexts> = { chat: 'Discussion', send: 'Envoyer' }
    await render(
      <template>
        <div style='--inlay-meeting-accent: rgb(10, 80, 40); --inlay-meeting-radius: 2px'>
          <MeetingPanel @meeting={{meeting}} @user='ana' @name='Ana Lima' @texts={{texts}} />
        </div>
      </template>,
    )
    // #endregion
    const panel = new MeetingPanelHarness(ember())
    await panel.tabs.should.deep.equal([
      'Discussion',
      'Hands',
      'Reactions',
      'Agenda',
      'Documents',
      'Transcript',
    ])
    // The send control is an icon, so its text is its name.
    await panel.sendName.should.equal('Envoyer')
  })
})
