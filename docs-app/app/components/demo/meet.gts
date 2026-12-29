// The meet page (meet.inlay.ember-workbench.dev): one person in each browser. "Start now" makes
// a new room, and the link of the page is then the link to send. A person with the
// link checks the camera, then joins the call of the room on the relay. "Plan one" shows
// the setup page first: "Open the room" writes its name, time, agenda, documents and livery into
// the meeting of the new room, so each guest of the link sees them.
//
// The page runs `MeetMachine` (machines/meet-page): the machine decides which screen shows, the
// mode, the panel and the state of each control. This component sends it the clicks and the
// results of the call, the relay and the browser, and does the work of each emit of the machine.
//
// The URL has the place of the person: the mode, the document and the panel (services/meet-url.ts).
// The page writes it after each change of the machine, and the machine follows Back and Forward.
import Component from '@glimmer/component'
import { blurEngine, refuseMetrics } from '@inlay-ts/effects'
import blurModel from '@inlay-ts/effects/models/selfie_segmenter_landscape.tflite?url'
import wasmLoaderPath from '@mediapipe/tasks-vision/wasm/vision_wasm_internal.js?url'
import wasmBinaryPath from '@mediapipe/tasks-vision/wasm/vision_wasm_internal.wasm?url'
import { tracked } from '@glimmer/tracking'
import { isDestroying, registerDestructor } from '@ember/destroyable'
import { fn } from '@ember/helper'
import { on } from '@ember/modifier'
import { htmlSafe } from '@ember/template'
import type { SafeString } from '@ember/template'
import type Owner from '@ember/owner'
import { service } from '@ember/service'
import { Alert, AppShell, Button, Empty, Icon, Input, Label, RailTabs } from '@ember-joinery/ember'
import type { TOC } from '@ember/component/template-only'
import { throwConfetti } from './confetti.ts'
import type { DocHandle } from '@dovetail-ts/crdt'
import {
  CHAT_LIMIT,
  DEFAULT_LIVERY,
  FALLBACK_COLOR,
  Meeting,
  PERSON_COLOURS,
  Poll,
  REACTIONS,
  REACTION_MS,
  createDoc,
  hasDefaultLook,
  openDoc,
  peopleHere,
} from '@inlay-ts/core'
import type {
  AudioPlace,
  JsonObject,
  Livery,
  MeetingDocument,
  MeetingInfo,
  MeetingTime,
  ReactionId,
} from '@inlay-ts/core'
import { board } from '@inlay-ts/lattice'
import { registerWhisperTranscriber } from '@inlay-ts/whisper'
import {
  SHARE_CODE,
  googleCalendarUrl,
  inviteIcs,
  outlookCalendarUrl,
  shareUrl,
  Dictation,
  deviceOptions,
  MeetingCall,
  MeetingPanel,
  remoteUnfurl,
  MeetingPrejoin,
  PollDraft,
  REACTION_SYMBOLS,
  callStatus,
  cameraSize,
  isCameraQuality,
  liveryStyle,
  meetingTexts,
  openRoom,
  roomWhen,
  startInstant,
} from '@inlay-ts/ember'
import type {
  DeviceMenuChoice,
  Invite,
  MeetingCallControls,
  MeetingCallMark,
  MeetingDevices,
  MeetingPreset,
  TranscriberState,
  PrejoinChoice,
} from '@inlay-ts/ember'
import { machine, send } from '@switchyard-ts/ember'
import { hasSample, newRoomId, relayHttpUrl, relayUrl, roomName } from '../../demos/room.ts'
import { paneCall } from '../../demos/call.ts'
import { saveScheme } from '../../color-scheme.ts'
import type { PaneCall } from '../../demos/call.ts'
import {
  Camera,
  Document,
  Link,
  MeetMachine,
  MeetingDoc,
  Menu,
  Scheme,
  Microphone,
  Mode,
  MuteRequest,
  Page,
  Panel,
  Presentation,
  Screen,
  StageDocument,
  ShareLink,
  ShareSheet as Sheet,
} from '../../../machines/meet-page/machine.ts'
import type { ModeName } from '../../../machines/meet-page/machine.ts'
import { CallBar, MORE_ID, QUALITY_OPTIONS } from './meet-bar.gts'
import { CallState, HeaderTitle, SchemeControl } from './meet-header.gts'
import { MeetHome } from './meet-home.gts'
import { ICONS, MODES } from './meet-icons.ts'
import { Notices } from './meet-notices.gts'
import { ClosedDocuments, DocumentTabs } from './meet-tabs.gts'
import type { MoreRow } from './meet-devices.gts'
import { ShareSheet } from './meet-share-sheet.gts'
import { CallNotice, Trouble } from './meet-trouble.gts'
import { cardWhen, shareCard } from './meet-share.ts'
import type MeetLinksService from '../../services/meet-links.ts'
import { GRID, isMove, PANEL_TABS, same, START } from '../../services/meet-url.ts'
import type { MeetPlace, MeetUrl, PanelParam } from '../../services/meet-url.ts'
import type MeetUrlService from '../../services/meet-url.ts'
import { PresenterBar, Stage, TakeOver, namesOf } from './meet-present.gts'
import type { PresentRow, Staged } from './meet-present.gts'
import { MeetDocument, MeetStart, kindTitle, meetKind } from './meet-document.gts'
import { meetAgentUrl, MeetSetup, newInterview } from './meet-setup.gts'
import type { MeetInterview } from './meet-setup.gts'
import { showInMeeting } from './app-window.gts'
import { Left, roomEnd, roomNote } from './meet-left.gts'
import { meetTranscription } from './meet-transcription.ts'
import type DemoLocationService from '../../services/demo-location.ts'
import type DemoMediaService from '../../services/demo-media.ts'
import type MeetDocsService from '../../services/meet-docs.ts'
import type { RoomDoc } from '../../services/meet-docs.ts'
import '@ember-joinery/ember/tokens.css'
import '@ember-joinery/ember/themes/zinc.css'
import '@ember-joinery/ember/joinery.css'
import './demo.css'

/** The same width as the wide layout of the styles (`meet.css`). */
const NARROW = window.matchMedia('(max-width: 860px)')
/** A wide and low window, for example a phone that is open flat (`meet.css`). */
const LOW = window.matchMedia('(min-width: 861px) and (max-height: 700px)')

// The previews of the links of the chat come from the setup agent server (`/unfurl`). Without
// that server, a link has no preview card.
const CHAT_AGENT = meetAgentUrl()
const CHAT_UNFURL = CHAT_AGENT ? remoteUnfurl(CHAT_AGENT) : undefined

/** The engines of the transcript, from the build variables and the link. */
registerWhisperTranscriber()
const TRANSCRIPTION = meetTranscription(import.meta.env, window.location.search)

/** The texts of the call on this page. */
const CALL_TEXTS = {
  hideSelf: 'Hide my picture',
  you: 'You',
  hostMark: 'host',
  // Below "Your words go into the transcript": who reads them, and where the voice goes.
  transcribingDevice: 'Everyone in the call can read it. The audio stays on this device.',
  transcribingHost:
    'Everyone in the call can read it. The audio goes to the server of the meeting.',
  transcribingThirdParty:
    'Everyone in the call can read it. The audio goes to a service outside the meeting.',
}

/** The call keeps the choices of the person here, for the next meeting on this device. */
const VIEW_STORE = window.localStorage

const USER_KEY = 'inlay-meet-user'

/**
 * The id of the person. The tab keeps it, so a person who loads the page again keeps their votes,
 * the control of their polls and the role of host.
 * shortcut: a tab that the browser duplicates has the same id. Use an account when Meet has one.
 */
function personId(): string {
  const id = window.sessionStorage.getItem(USER_KEY) ?? crypto.randomUUID()
  window.sessionStorage.setItem(USER_KEY, id)
  return id
}

/** The place of the document tabs that the person closed in `room`. A reload keeps them closed. */
const closedKey = (room: string) => `inlay-meet-closed:${room}`

function keptClosed(room: string): ReadonlySet<string> {
  try {
    const ids: unknown = JSON.parse(window.sessionStorage.getItem(closedKey(room)) ?? '[]')
    return new Set(Array.isArray(ids) ? ids.map(String) : [])
  } catch {
    return new Set()
  }
}

function keepClosed(room: string, closed: ReadonlySet<string>): void {
  try {
    window.sessionStorage.setItem(closedKey(room), JSON.stringify([...closed]))
  } catch {
    // A browser that blocks its store keeps the tabs closed until the page goes.
  }
}

const NAME_KEY = 'inlay-meet-name'

/** The name that the person joined with last time. It stays in this browser. */
function keptName(): string {
  try {
    return VIEW_STORE.getItem(NAME_KEY) ?? ''
  } catch {
    return ''
  }
}

/** Keeps the name for next time. A browser that blocks its store asks again. */
function keepName(name: string): void {
  try {
    VIEW_STORE.setItem(NAME_KEY, name)
  } catch {
    // The person can join without the store.
  }
}

// MediaPipe sends usage metrics to Google. The page refuses them (ADR 0014).
globalThis.fetch = refuseMetrics(globalThis.fetch)

/** The background blur: MediaPipe in the browser, with its files from this site (ADR 0014). */
const BLUR = blurEngine({ wasmLoaderPath, wasmBinaryPath, model: blurModel })

/** The texts of the panel of this page. */
const PANEL_TEXTS = {
  ownMessageName: 'You',
  documents: 'Docs',
  noTranscript: 'No transcript yet.',
  writeMessage: 'Message',
  current: 'Now',
  // The page says who presents in its own live region, also while the panel is closed.
  presenting: '',
}

/**
 * How long the presenter can be out of the people of the call before the page clears the
 * presentation. A person who joins gets the people of the call some time after the meeting.
 */
const PRESENTER_GRACE_MS = 3000

const TEXTS = meetingTexts(undefined)
const HAND_MARK: MeetingCallMark = {
  symbol: '✋',
  label: 'Hand raised',
  icon: ICONS.hand,
  text: 'Hand up',
}

/** A reaction that goes up the screen. */
interface Float {
  key: number
  symbol: string
  name: string
  style: SafeString
}
const between = (from: number, to: number) => from + Math.random() * (to - from)

/** The document that the workspace shows. */
interface Shown {
  document: MeetingDocument
  handle: DocHandle
}

/** What the page needs of the app shell: the room for the island while the app captures. */
interface ShellCapture {
  captureStarted: () => void
  captureStopped: () => void
}

/** The name of the meeting document of a room on the relay. */
const MEETING_DOC = 'meeting'

/** The title of the meeting of a room that has no setup. */
const PLAIN_TITLE = 'Meeting'

/** The most documents of a setup: the relay keeps 16 documents in a room, with its meeting. */
const SETUP_DOCUMENTS = 15

/** The time of a meeting with a start, a length and a zone. */
function timeOf({ start, minutes, zone }: MeetingInfo): MeetingTime | undefined {
  return start && minutes && zone ? { start, minutes, zone } : undefined
}

/** The name of the page, and the name that a room of before 2026-12-26 has: the host named no brand. */
const DEFAULT_BRANDS: readonly string[] = [DEFAULT_LIVERY.brand, 'Meetings']

/** `no cards`, `1 card`, `5 cards`. */
const counted = (count: number, thing: string) =>
  `${count === 0 ? 'no' : count} ${thing}${count === 1 ? '' : 's'}`

/** The title that a person gave to the meeting, or an empty text. */
const ownTitle = ({ title }: MeetingInfo) => (title === PLAIN_TITLE ? '' : title)

/** Where the voice goes, after the line of the box. */
function audioHint(audio: AudioPlace | undefined): string {
  switch (audio) {
    case 'device':
      return ' Your voice stays on this device.'
    case 'host':
      return ' Your voice goes to the transcript server of this site.'
    case 'third-party':
      return ' A speech service hears your voice.'
    default:
      return ''
  }
}

/** The key code of a key that an input method takes. */
const INPUT_METHOD_KEY = 229

/**
 * True for a key that an input method uses to end a word. Safari ends the word before it sends the
 * key, so `isComposing` is false there, and only the key code tells it.
 */
const endsWord = (event: KeyboardEvent) => event.isComposing || event.keyCode === INPUT_METHOD_KEY

/** The texts of the join screen of this page. */
const JOIN_TEXTS = { prejoinTitle: 'Your meeting' }

/** The most people in a call (the relay refuses the next one). */
const MOST_PEOPLE = 4

/** The link of the room with its copy control, for the person who made the room. */
const RoomLink: TOC<{
  Args: { link: string; making: boolean; copied: boolean; label: string; onCopy: () => void }
}> = <template>
  <div class='meet-link'>
    <Label for='meet-room-link'>Meeting link</Label>
    <div class='meet-link-row'>
      <Input id='meet-room-link' readonly aria-busy={{if @making 'true'}} @value={{@link}} />
      <Button
        @variant='outline'
        @size='icon'
        type='button'
        aria-label={{@label}}
        title={{@label}}
        data-test-meet-copy-room-link
        {{on 'click' @onCopy}}
      >
        <Icon @icon={{if @copied ICONS.check ICONS.copy}} @size={{18}} />
      </Button>
    </div>
  </div>
</template>

/**
 * Ends the focus in the document that shows, before its view goes. Else the browser ends it when the
 * render removes the view: the cursor of the person then changes during the render, which is an error.
 */
function leaveDocument(): void {
  const field = document.activeElement
  if (field instanceof HTMLElement && field.closest('.meet-document')) field.blur()
}

export default class MeetRoom extends Component {
  @service('demo-location') declare location: DemoLocationService
  @service('demo-media') declare media: DemoMediaService
  @service('meet-docs') declare docs: MeetDocsService
  @service('meet-links') declare links: MeetLinksService
  @service('meet-url') declare url: MeetUrlService

  readonly m = new MeetMachine()
  /** False until the machine runs. The page reads the machine only after that. */
  get ready(): boolean {
    return this.m.status === 'active'
  }
  /** What the transcriber of this person hears, and if it failed. The panel shows it. */
  @tracked transcriber: TranscriberState | undefined
  setTranscriber = (state: TranscriberState) => (this.transcriber = state)

  @tracked room: string | null = null
  @tracked meeting: Meeting | undefined
  @tracked shown: Shown | null = null
  /** The documents that this person closed. The meeting does not know them (ADR 0020). */
  @tracked private closed: ReadonlySet<string> = new Set()
  /** The presented document of the stage, when the relay gave it. */
  @tracked staged: Staged | null = null
  @tracked current: PaneCall | null = null
  /** Changes when a plain field of the machine changes (`people`, `presenterName`). */
  @tracked private changes = 0
  /** Changes at each change of the meeting: a hand, a reaction or a document. */
  @tracked private meetingChanges = 0
  /** The time now, for how long the meeting has run. */
  @tracked now = Date.now()
  /** The tab of the panel that the person used last. */
  @tracked panelTab: string = 'chat'
  /** A narrow window (a phone): one column, and the panel is a sheet above the controls. */
  @tracked narrow = NARROW.matches
  /** A wide and low window: the rail has the small controls of a phone. */
  @tracked low = LOW.matches

  /** The id of the person in the call and in the meeting. Each tab of a browser has its own. */
  readonly user = personId()

  /** The open documents of the room, by name. */
  readonly #docs = new Map<string, RoomDoc>()
  /** The documents that the relay did not give yet: a second request waits for the first one. */
  readonly #opening = new Map<string, Promise<RoomDoc | null>>()
  /** The polls that the tabs count, by the name of the document, with the function that stops it. */
  readonly #polls = new Map<string, () => void>()
  /** The drafts of the polls of this person, by the id of the document. */
  readonly #pollDrafts = new Map<string, PollDraft>()
  /** Changes at each change of a poll, or of the people in it. */
  @tracked pollChanges = 0
  #room: string | null = null
  #load = 0
  /** What the person chose on the join screen. */
  #choice: PrejoinChoice | undefined
  #screen: MediaStreamTrack | undefined
  #shell: ShellCapture | undefined
  /** The request of a host that the page shows, and the presentation that it told the machine. */
  #request: string | undefined
  #presented = ''
  /** The timer of the page while the presenter is not among the people of the call. */
  #presenterTimer: ReturnType<typeof setTimeout> | undefined
  /** The page looked if this person is the first one in the call. */
  #clocked = false
  /** The call started, and the page opened the first document of the meeting for it. */
  #started = false
  /** The document of the link, or of the screen after the call. It shows when the call starts. */
  #asked: string | undefined
  /** The panel of the link, until the relay gives the meeting. */
  #askedPanel: PanelParam | null | undefined
  /** The place of the person in the room. Out of the call it does not change. */
  #place: MeetPlace = GRID
  /** The person did something, so the next change of the place is a new entry in the history. */
  #pushes = false
  /** The page writes its place soon. */
  #writes = false
  /** The person closed the setup page. Without it, the start screen shows while a link loads. */
  #leftSetup = false
  /** On a phone, the sheet of the panel has an entry in the history. This is the entry before it. */
  #under: MeetUrl | undefined
  #stopMeeting: (() => void) | undefined
  #stopCall: (() => void) | undefined

  constructor(owner: Owner, args: object) {
    super(owner, args)
    // The machine starts after the render of the component. At its start and at each event it
    // reads its state in the guards and then changes it, and Ember permits that only out of a
    // render.
    void Promise.resolve().then(() => this.#start())
    registerDestructor(this, () => {
      window.removeEventListener('keydown', this.keydown, true)
      clearTimeout(this.#presenterTimer)
      this.dictation?.stop()
      this.#leaveCall()
      this.#close()
    })
  }

  #start(): void {
    if (isDestroying(this)) return
    machine(this, this.m)
    this.m.name = keptName()
    this.#work()
    this.#read(this.url.current)
    registerDestructor(
      this,
      this.url.onChange(url => this.#read(url)),
    )
    registerDestructor(
      this,
      this.location.onHashChange(() => this.url.readOldHash()),
    )
    // Esc is for the page, not for one element: the drawer has no focus when the tiles have it.
    // The page gets the key first, so the machine closes the top layer and nothing else.
    window.addEventListener('keydown', this.keydown, true)
    const narrow = () => {
      this.narrow = NARROW.matches
      if (this.narrow) void this.#addSheetEntry()
      this.m.windowResized(NARROW.matches)
    }
    narrow()
    NARROW.addEventListener('change', narrow)
    registerDestructor(this, () => NARROW.removeEventListener('change', narrow))
    const low = () => (this.low = LOW.matches)
    LOW.addEventListener('change', low)
    registerDestructor(this, () => LOW.removeEventListener('change', low))
    // The app follows the system and the saved choice (color-scheme.ts). The machine follows it.
    const root = document.documentElement
    const scheme = () =>
      root.classList.contains('dark') ? this.m.schemeIsDark() : this.m.schemeIsLight()
    scheme()
    const schemes = new MutationObserver(scheme)
    schemes.observe(root, { attributes: true, attributeFilter: ['class'] })
    registerDestructor(this, () => schemes.disconnect())
    const clock = setInterval(() => (this.now = Date.now()), 10_000)
    registerDestructor(this, () => clearInterval(clock))
  }

  // ------------------------------------------------------------------ what the template reads

  get devices(): MeetingDevices | undefined {
    return this.media.devices
  }

  get mode(): ModeName {
    if (this.m.matches(Mode.Stage)) return 'stage'
    return this.m.matches(Mode.Workspace) ? 'workspace' : 'grid'
  }

  get atHome(): boolean {
    return this.m.matches(Page.Home)
  }

  get atCheck(): boolean {
    return this.m.matches(Page.Check)
  }

  /** The header reads this before the machine runs, and a read must not start the machine. */
  get atSetup(): boolean {
    return this.ready && this.m.matches(Page.Setup)
  }

  /** "Open the room" of the setup page: the page makes the room and writes the setup into it. */
  openSetupRoom = (preset: MeetingPreset) => {
    this.m.openSetupRoom(preset)
    this.m.openShareSheet()
  }

  /** The text of the box of the start screen: the first message to the agent. */
  @tracked homeMessage = ''
  /** The agent and the draft of the setup page. "Plan one" makes new ones. */
  @tracked interview: MeetInterview | undefined

  setHomeMessage = (event: Event) => {
    this.homeMessage = (event.target as HTMLTextAreaElement).value
  }

  // Speak into the box of the start screen: the words show in the box as the host talks, and
  // nothing goes to the agent before Send. The engines are those of the transcript of the call.

  /** The dictation of the box, made at the first click of the microphone. */
  @tracked dictation: Dictation | undefined
  /** The text of the box before the dictation started: the new words come after it. */
  #beforeSpeech = ''

  get speaking(): boolean {
    return this.dictation?.on === true
  }

  /** The text in the box: while the host talks, the text before it and the words so far. */
  get homeBox(): string {
    const dictation = this.dictation
    if (!dictation?.on) return this.homeMessage
    return [this.#beforeSpeech.trim(), dictation.text].filter(part => part !== '').join(' ')
  }

  /** The line under the box. */
  get homeHint(): string {
    const dictation = this.dictation
    if (dictation?.state === 'failed') return dictation.error
    if (dictation?.state === 'starting') return 'Starting the microphone.'
    if (dictation?.state === 'listening')
      return `Listening. Stop keeps the words, and you can fix them before you send.${audioHint(dictation.audio)}`
    return this.devices ? 'Type, or select the microphone and talk. Enter sends.' : ''
  }

  get homeHintFailed(): boolean {
    return this.dictation?.state === 'failed'
  }

  /** The microphones of the browser. Their names show after the first permission. */
  @tracked microphones: { id: string; label: string }[] = []
  /** The microphone of the box, or the default one. */
  @tracked microphoneId: string | undefined

  /** The heights of the four bars of the level, from the level of the microphone. */
  get levelBars(): SafeString[] {
    const level = this.dictation?.level ?? 0
    return [0.55, 1, 0.75, 0.4].map(weight =>
      htmlSafe(
        `transform: scaleY(${Math.max(0.15, Math.min(1, level * weight * 1.6)).toFixed(2)})`,
      ),
    )
  }

  async #listMicrophones(): Promise<void> {
    const devices = this.devices
    if (!devices) return
    try {
      this.microphones = deviceOptions(
        await devices.enumerateDevices(),
        'audioinput',
        'Microphone {number}',
      )
    } catch {
      this.microphones = []
    }
  }

  speak = async () => {
    const devices = this.devices
    if (!devices) return
    this.dictation ??= new Dictation({
      transcription: TRANSCRIPTION,
      microphone: deviceId =>
        devices.getUserMedia({
          audio: {
            ...(deviceId ? { deviceId: { exact: deviceId } } : {}),
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
        }),
    })
    this.#beforeSpeech = this.homeMessage
    await this.dictation.start(this.microphoneId)
    // The names of the microphones show only after the browser gave a microphone.
    await this.#listMicrophones()
  }

  /** Another microphone: while the host talks, the dictation goes on with the new one. */
  chooseMicrophone = async (id: string) => {
    this.microphoneId = id
    if (!this.dictation?.on) return
    this.homeMessage = this.homeBox
    this.#beforeSpeech = this.homeMessage
    await this.dictation.start(id)
  }

  /** The microphone that the host chose in "Talk": the start screen uses it next. */
  rememberMicrophone = (id: string) => {
    this.microphoneId = id
  }

  /** Stop: the box keeps the words, and the microphone closes. */
  stopSpeaking = () => {
    if (!this.dictation?.on) return
    this.homeMessage = this.homeBox
    this.dictation.stop()
  }

  /** "Plan one": a new interview, from its first question. */
  setUp = async () => {
    this.stopSpeaking()
    this.#showSetup(await newInterview())
  }

  closeSetup = () => {
    this.#leftSetup = true
    this.m.closeSetup()
  }

  #showSetup(interview: MeetInterview): void {
    if (isDestroying(this)) return
    // Forward opens this page from the start screen, and the Stop control goes with that screen.
    this.stopSpeaking()
    this.#leftSetup = false
    this.interview = interview
    this.url.interview = interview
    this.m.setUp()
  }

  /** The box of the start screen: a new interview, and the agent reads the message first. */
  tellAgent = async (event: Event) => {
    event.preventDefault()
    this.stopSpeaking()
    const message = this.homeMessage.trim()
    if (message === '') return
    this.homeMessage = ''
    this.#showSetup(await newInterview(message))
  }

  /** Enter sends the message; Shift and Enter make a new line. */
  tellOnEnter = (event: KeyboardEvent) => {
    // An Enter of an input method ends a word, for example in Japanese: it does not send.
    if (event.key !== 'Enter' || event.shiftKey || endsWord(event)) return
    void this.tellAgent(event)
  }

  /**
   * The livery of the room, from its meeting. Undefined when the meeting has none, or when a
   * value is not valid: each person can write the meeting, so `Meeting.livery` checks each value.
   */
  get roomLivery(): Livery | undefined {
    void this.meetingChanges
    return this.meeting?.livery()
  }

  /** The style of the room in its livery: the meeting tokens and the Joinery tokens. */
  get roomStyle(): SafeString | undefined {
    const livery = this.roomLivery
    // With the default look, the room follows the light and the dark mode of the page.
    return livery && !hasDefaultLook(livery) ? htmlSafe(liveryStyle(livery)) : undefined
  }

  /** The brand that the host named, in place of the Inlay mark of the header. Else an empty text. */
  get brand(): string {
    const brand = this.roomLivery?.brand.trim() ?? ''
    return DEFAULT_BRANDS.includes(brand) ? '' : brand
  }

  /** The meeting of a room with a setup, so the join screen shows its name and its time. */
  get setUpMeeting(): Meeting | undefined {
    void this.meetingChanges
    const meeting = this.meeting
    const info = meeting?.info()
    if (!meeting || !info) return undefined
    return info.start !== undefined || (info.title !== '' && info.title !== PLAIN_TITLE)
      ? meeting
      : undefined
  }

  /** Changes when a person comes into the meeting, or goes. */
  @tracked hereChanges = 0

  /** The names of the other people in the call. This page can be out of the call. */
  get here(): string[] {
    void this.hereChanges
    void this.meetingChanges
    const doc = this.meeting && this.#docs.get(MEETING_DOC)
    if (!doc) return []
    return peopleHere(doc.handle.awareness)
      .filter(({ id }) => id !== this.user)
      .map(({ name }) => name)
  }

  /** Who is in the meeting now, for a person on the join screen. */
  get joinNote(): string {
    const { here } = this
    if (!this.meeting) return ''
    const who =
      here.length === 0
        ? 'No one is here yet'
        : `${namesOf(here)} ${here.length === 1 ? 'is' : 'are'} here`
    if (this.narrow) return who
    return here.length < MOST_PEOPLE ? `${who}. Up to ${MOST_PEOPLE} people can join.` : `${who}.`
  }

  /** The colour that this person gets in the call, for the initials on the join screen. */
  get joinColour(): string {
    void this.meetingChanges
    return this.meeting?.colourToBe(this.user) ?? PERSON_COLOURS[0] ?? FALLBACK_COLOR
  }

  /** The time of the meeting that the header shows on the join screen. */
  get meetingWhen(): string {
    const info = this.setUpMeeting?.info()
    return info ? roomWhen(info) : ''
  }

  /** The agenda in two lines: `3 items, 15 min`, and the titles. */
  get joinAgenda(): { summary: string; titles: string } | undefined {
    void this.meetingChanges
    const items = this.meeting?.agendaItems() ?? []
    if (items.length === 0) return undefined
    const minutes = items.reduce((sum, item) => sum + (item.minutes ?? 0), 0)
    const count = items.length === 1 ? '1 item' : `${items.length} items`
    return {
      summary: minutes > 0 ? `${count}, ${minutes} min` : count,
      titles: items.map(({ title }) => title).join(', '),
    }
  }

  /** This person made the room, so the join screen has its link to send. */
  get hasLinkToSend(): boolean {
    void this.meetingChanges
    return !this.meeting || this.meeting.isHost(this.user)
  }

  /**
   * The header reads this before the machine runs. A read starts a machine that does not run, and
   * a machine that starts in a render changes a value that the render already used.
   */
  get inCall(): boolean {
    return this.ready && this.m.inCall
  }

  /** The header reads this too, so it must not start the machine. */
  get hasLeft(): boolean {
    return this.ready && (this.m.matches(Page.Left) || this.unavailable)
  }

  /** The call ended by itself: the relay gave no call to this page. */
  get unavailable(): boolean {
    return this.m.matches(Page.Unavailable)
  }

  /** The name of the meeting that the person left. Empty for a room with no name of its own. */
  get leftTitle(): string {
    void this.meetingChanges
    const info = this.meeting?.info()
    return this.hasLeft && info ? ownTitle(info).trim() : ''
  }

  /** The time at which the relay closes the room, or undefined when the page cannot know it. */
  get closesAt(): number | undefined {
    void this.meetingChanges
    void this.changes
    const { meeting } = this
    const time = meeting && timeOf(meeting.info())
    const start = time && startInstant(time)
    // The relay learns the planned end with the short link of the room.
    const planned = this.m.matches(ShareLink.Ready) && time && start !== undefined
    return roomEnd(
      {
        opened: meeting?.openedAt(),
        plannedEnd: planned ? start + time.minutes * 60_000 : undefined,
      },
      this.now,
    )
  }

  /** The relay closed the room: nobody can join it again, and its documents are gone. */
  get roomClosed(): boolean {
    return this.closesAt !== undefined && this.now >= this.closesAt
  }

  /** The documents of the room that the person left, while the room is open. */
  get leftDocuments(): MeetingDocument[] {
    return this.unavailable || this.roomClosed ? [] : this.documents
  }

  get leftNote(): string {
    return roomNote(this.closesAt, this.roomClosed)
  }

  /** What is in a document: the cards of a board, and the votes of a poll. */
  sizeOf = ({ kind, doc: name }: MeetingDocument): string => {
    void this.pollChanges
    const doc = this.#docs.get(name)
    if (!doc) return ''
    if (kind === 'board')
      return counted(board(openDoc(doc.handle, 'board'), { lane: 'status' }).items().length, 'card')
    if (kind === 'poll') return counted(new Poll(doc.handle).turnout([]).voted, 'vote')
    return ''
  }

  /** The person joins the room again, and the workspace then shows this document. */
  openAgain = (document: MeetingDocument) => {
    this.#asked = document.id
    this.#place = { ...this.#place, mode: 'workspace', document: document.id }
    this.#byPerson()
    this.m.joinAgain()
  }

  /** A host stops the transcript for each person. A different person has no such control. */
  get stopTranscript(): (() => void) | undefined {
    void this.meetingChanges
    const { meeting, user } = this
    return meeting?.isHost(user) ? () => meeting.setTranscribing(user, false) : undefined
  }

  get reconnecting(): boolean {
    return this.ready && this.m.matches(Page.Reconnecting)
  }

  get isFull(): boolean {
    return this.m.matches(Page.Full)
  }

  /** The name of the person. It is a plain field of the machine, so the page reads it here. */
  get name(): string {
    void this.changes
    return this.m.name
  }

  get quality(): string {
    void this.changes
    return this.m.quality
  }

  chooseQuality = (quality: string) => this.m.chooseQuality(quality)

  /** The camera of the call changes its picture size. A camera that cannot keeps its size. */
  #applyQuality(quality: unknown): void {
    if (!isCameraQuality(quality)) return
    void this.#choice?.video?.applyConstraints(cameraSize(quality)).catch(() => undefined)
  }

  get people(): number {
    void this.changes
    return this.m.people
  }

  get presenterName(): string {
    void this.changes
    return this.m.presenterName ?? ''
  }

  get presentedTitle(): string {
    void this.changes
    return this.m.presentedTitle
  }

  /** The text of the live region: who presents, and who stopped. */
  get announcement(): string {
    void this.changes
    return this.m.announcement
  }

  /** The id of the presenter in the meeting, or an empty text. */
  get presenterUser(): string {
    void this.meetingChanges
    return this.meeting?.presentation()?.user ?? ''
  }

  /** The tile of the presenter in the call: `local` for this person, else the id of the peer. */
  get presenterTile(): string | undefined {
    void this.changes
    const user = this.presenterUser
    if (user === '') return undefined
    if (user === this.user) return 'local'
    return this.current?.call.peers.find(({ peer }) => this.current?.userOf(peer) === user)?.peer
  }

  /** This person presents a document. */
  get presents(): boolean {
    return this.m.presents
  }

  /** The title of the open tab, when the presenter looks at a different document. */
  get lookingAt(): string | undefined {
    return this.m.matches(Presentation.MineAway) ? this.shown?.document.title : undefined
  }

  /** The names of the other people in the call, for the bar of the presenter. */
  get audience(): string[] {
    void this.changes
    const current = this.current
    return current ? current.call.peers.map(({ peer }) => current.nameOf(peer)).sort() : []
  }

  /** A different person presents: the stage is in the place of the workspace. */
  get onStage(): boolean {
    return this.m.onStage
  }

  /** `opening`, `shown` or `failed`. */
  get stageState(): string {
    if (this.m.matches(StageDocument.Shown) && this.staged) return 'shown'
    return this.m.matches(StageDocument.Failed) ? 'failed' : 'opening'
  }

  /** The stage document, while the machine shows it. */
  get stagedShown(): Staged | null {
    return this.m.matches(StageDocument.Shown) ? this.staged : null
  }

  get takeOverAsked(): boolean {
    return this.m.matches(Presentation.TakeOverAsked)
  }

  /** What the take-over question is about: the title of a document, or `your screen`. */
  get takeOverTarget(): string {
    void this.changes
    const target = this.m.takeOver
    return target === 'screen' ? 'your screen' : (target?.title ?? '')
  }

  get presentOpen(): boolean {
    return this.m.matches(Menu.Present)
  }

  /** The Present control is pressed while this person presents a document or shares the screen. */
  get presentPressed(): boolean {
    return this.presents || this.sharing
  }

  /** The rows of the Present menu: the open document first, then the others in their order. */
  get presentRows(): PresentRow[] {
    void this.changes
    const presented = this.presents ? this.m.presentedDocument : null
    const rows = this.documents.map(document => {
      const open = document.id === this.tabId && !this.onStage
      const mine = document.id === presented
      return {
        document,
        open,
        presented: mine,
        note: mine ? 'Stop presenting' : `${kindTitle(document.kind)}${open ? ', open now' : ''}`,
      }
    })
    return [...rows.filter(row => row.open), ...rows.filter(row => !row.open)]
  }

  /** The tools of the document show below the bar of the presenter. Each presentation hides them. */
  @tracked presenterTools = false
  togglePresenterTools = () => (this.presenterTools = !this.presenterTools)

  /** A different person presents, and this person looks around. */
  get looksAround(): boolean {
    return this.m.matches(Presentation.LookingAround)
  }

  /** This person looks around, and the open tab is the presented document: only a look is right. */
  get looksAtPresented(): boolean {
    return this.looksAround && this.shownId === (this.m.presentedDocument ?? '')
  }

  /** A person who looks at a presentation: the header of a phone says who presents. */
  get presenterFirstName(): string {
    return this.presenterName.trim().split(/\s+/u)[0] ?? ''
  }

  /** The colour of the presenter, for the frame and the face of the stage. */
  get presenterStyle(): SafeString | undefined {
    void this.meetingChanges
    const colour = this.meeting?.colourOf(this.presenterUser)
    return colour === undefined ? undefined : htmlSafe(`--meet-presenter: ${colour}`)
  }

  /** A row of the Present menu, or Present in the Documents tab of the panel. */
  present = (document: MeetingDocument) => {
    this.presenterTools = false
    this.#byPerson()
    this.m.choose({ id: document.id, title: document.title })
  }

  confirmTakeOver = () => {
    this.#byPerson()
    this.m.confirmTakeOver()
  }

  presentScreen = () => this.m.choose('screen')

  /** The question closed with Cancel or Esc. Esc is possibly done: the page gets the key first. */
  cancelTakeOver = () => {
    if (this.m.can.cancelTakeOver) this.m.cancelTakeOver()
  }

  isPresented = (id: string): boolean => {
    void this.changes
    return this.presents && this.m.presentedDocument === id
  }

  /** The name of the meeting, for the header. The code of the room is in Invite only. */
  get meetingTitle(): string {
    void this.meetingChanges
    return this.meeting?.info().title.trim() || PLAIN_TITLE
  }

  /** The words of the people go into the transcript now. The header says it in each mode. */
  get transcribing(): boolean {
    void this.meetingChanges
    return this.meeting?.transcribing() ?? false
  }

  /** Changes when a person says that a camera or a microphone is on or off. */
  @tracked mediaChanges = 0

  /** What a person says about the camera and the microphone. The call view reads it in its render. */
  mediaOf = (peer: string) => {
    void this.mediaChanges
    return this.current?.mediaOf(peer)
  }

  /** How long the meeting has run: `12 min`, or `1 h 5 min`. Every computer shows the time of day. */
  get runTime(): string {
    void this.meetingChanges
    const began = this.meeting?.startedAt()
    if (began === undefined) return ''
    const minutes = Math.max(0, Math.floor((this.now - began) / 60_000))
    return minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h ${minutes % 60} min`
  }

  setPanelTab = (tab: string) => {
    this.panelTab = tab
    this.#writeSoon()
  }

  /** The picture quality, in the menu of the camera. */
  get qualityChoice(): DeviceMenuChoice {
    return {
      heading: 'Picture quality',
      options: QUALITY_OPTIONS,
      value: this.quality,
      choose: this.chooseQuality,
    }
  }

  /** The colour of a person: one in the tiles and in each document. `local` is this person. */
  colourOf = (tile: string): string | undefined => {
    void this.meetingChanges
    const user = tile === 'local' ? this.user : this.current?.userOf(tile)
    return user === undefined ? undefined : this.meeting?.colourOf(user)
  }

  /** The link of the room: the short link when the page has it, else the long link. */
  get link(): string {
    void this.changes
    const code = this.m.code
    if (code) return shareUrl(this.links.origin, code)
    return this.room ? this.url.roomLink(this.room) : ''
  }

  /** The link as the fields show it: with no `https://`, so the code at its end shows. */
  get shownLink(): string {
    return this.link.replace(/^https:\/\//, '')
  }

  /** The relay is making the short link of the room. */
  get makingLink(): boolean {
    return this.m.matches(ShareLink.Making)
  }

  /** The page opened with a short link that the relay does not know. */
  get unknownLink(): boolean {
    return this.m.matches(ShareLink.Unknown)
  }

  get sheetOpen(): boolean {
    return this.m.matches(Sheet.Open)
  }

  /** What the invite needs: the short link, and the name, time, agenda and documents. */
  get invite(): Invite | undefined {
    void this.meetingChanges
    void this.changes
    const code = this.m.code
    const info = this.meeting?.info()
    if (!code || !info) return undefined
    return {
      code,
      url: shareUrl(this.links.origin, code),
      title: ownTitle(info) || 'Inlay Meet',
      time: timeOf(info),
      note: '',
      agenda: (this.meeting?.agendaItems() ?? []).map(item => ({
        title: item.title,
        minutes: item.minutes ?? 0,
      })),
      documents: (this.meeting?.documents() ?? []).map(doc => ({
        kind: doc.kind as Invite['documents'][number]['kind'],
        title: doc.title,
      })),
    }
  }

  get sheetTitle(): string {
    return this.invite?.title ?? 'Inlay Meet'
  }

  /** The name of the meeting in Invite. A room with no name of its own is "this meeting". */
  get inviteTo(): string {
    void this.meetingChanges
    const info = this.meeting?.info()
    return (info && ownTitle(info)) || 'this meeting'
  }

  get sheetWhen(): string {
    const invite = this.invite
    if (!invite?.time || !this.room) return ''
    return cardWhen(shareCard(this.room, { title: '', time: invite.time }, DEFAULT_LIVERY))
  }

  get googleLink(): string | undefined {
    const invite = this.invite
    return invite && googleCalendarUrl(invite)
  }

  get outlookLink(): string | undefined {
    const invite = this.invite
    return invite && outlookCalendarUrl(invite)
  }

  get hasIcs(): boolean {
    return this.invite?.time !== undefined
  }

  /** True when the browser has a share sheet of its own (`navigator.share`). */
  get canShareLink(): boolean {
    return typeof navigator.share === 'function'
  }

  /** Saves the .ics file of the invite. */
  downloadIcs = () => {
    const invite = this.invite
    const ics = invite && inviteIcs(invite, { stamp: Date.now(), sequence: 0 })
    if (!invite || !ics) return
    const url = URL.createObjectURL(new Blob([ics], { type: 'text/calendar' }))
    const a = document.createElement('a')
    a.href = url
    a.download = `${invite.code}.ics`
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  /** Opens the share sheet of the system with the link. */
  shareSystem = () => {
    void navigator.share({ title: this.sheetTitle, url: this.link }).catch(() => undefined)
  }

  openShareSheet = () => this.m.openShareSheet()
  closeShareSheet = () => this.m.closeShareSheet()

  get copyLabel(): string {
    return this.m.matches(Link.Copied) ? 'Copied' : 'Copy link'
  }

  get copied(): boolean {
    return this.m.matches(Link.Copied)
  }

  get copyFailed(): boolean {
    return this.m.matches(Link.Failed)
  }

  /**
   * A screen share is the large tile in each mode. The stage has a large tile always. So has the
   * workspace: its call is a narrow column, and a grid there makes each tile too small.
   */
  get callLayout(): 'grid' | 'speaker' {
    return this.spotlight || !this.m.matches(Mode.Grid) ? 'speaker' : 'grid'
  }

  get spotlight(): boolean {
    return this.m.matches(Screen.Mine) || this.m.matches(Screen.Theirs)
  }

  get isGrid(): boolean {
    return this.m.matches(Mode.Grid)
  }

  get panelOpen(): boolean {
    return this.m.matches(Panel.Open)
  }

  /** The Chat control opens and closes the panel, in each mode. */
  get panelInView(): boolean {
    return this.m.hasMeeting && this.panelOpen
  }

  get hasMeeting(): boolean {
    return this.m.hasMeeting
  }

  /** A menu of a control opens above the bar of controls, and beside the rail of the workspace. */
  get reactionsSide(): 'top' | 'right' {
    return this.m.matches(Mode.Workspace) && !this.narrow ? 'right' : 'top'
  }

  get dark(): boolean {
    return this.m.matches(Scheme.Dark)
  }

  /** The mode control goes to the other mode. */
  toggleScheme = () => (this.dark ? this.m.showLight() : this.m.showDark())

  get reactionsOpen(): boolean {
    return this.m.matches(Menu.Reactions)
  }

  get startOpen(): boolean {
    return this.m.matches(Menu.Start)
  }

  /** The call has a new microphone or camera: the page keeps its track, to stop it at the end. */
  setDevice = (kind: 'audio' | 'video', track: MediaStreamTrack) => {
    if (this.#choice) this.#choice = { ...this.#choice, [kind]: track }
  }

  get moreOpen(): boolean {
    return this.m.matches(Menu.More)
  }

  get devicesOpen(): boolean {
    return this.m.matches(Menu.Devices)
  }

  /**
   * A phone, and a window that is as low as one: a control has no arrow for its devices, because
   * a finger cannot hit it. The devices are in the More menu.
   */
  get smallBar(): boolean {
    return this.narrow || this.low
  }

  /**
   * The rows that only a phone has in More: the way out of a presentation, and the light or the
   * dark mode, which is in the header of a wide window.
   */
  get phoneRows(): MoreRow[] {
    const scheme = this.dark
      ? { label: 'Light mode', icon: ICONS.sun, run: this.toggleScheme }
      : { label: 'Dark mode', icon: ICONS.moon, run: this.toggleScheme }
    if (!this.narrow) return []
    return this.onStage
      ? [{ label: 'Look around', icon: ICONS.look, run: () => this.m.lookAround() }, scheme]
      : [scheme]
  }

  /** The picture quality for the More menu, for example `720p`. Empty with no camera. */
  get qualityLabel(): string {
    const label = QUALITY_OPTIONS.find(({ id }) => id === this.quality)?.label
    return this.hasCamera && label ? label : ''
  }

  get offline(): boolean {
    return this.m.matches(MeetingDoc.Unavailable)
  }

  get hasMicrophone(): boolean {
    return this.m.matches(Microphone.On) || this.m.matches(Microphone.Muted)
  }

  get microphoneMuted(): boolean {
    return this.m.matches(Microphone.Muted)
  }

  get hasCamera(): boolean {
    return this.m.matches(Camera.On) || this.m.matches(Camera.Off)
  }

  get cameraOff(): boolean {
    return this.m.matches(Camera.Off)
  }

  get canShare(): boolean {
    return this.devices?.getDisplayMedia !== undefined
  }

  get sharing(): boolean {
    return this.m.matches(Screen.Mine)
  }

  get shareRefused(): boolean {
    return this.m.matches(Screen.Refused)
  }

  get muteAsked(): boolean {
    return this.m.matches(MuteRequest.Asked)
  }

  get documentFailed(): boolean {
    return this.m.matches(Document.Failed)
  }

  get handRaised(): boolean {
    void this.meetingChanges
    return this.meeting?.hasHand(this.user) ?? false
  }

  /** The documents of the meeting, also the ones that this person closed. */
  get documents(): MeetingDocument[] {
    void this.meetingChanges
    return this.meeting?.documents() ?? []
  }

  /** The tabs of the workspace: the documents that this person did not close. */
  get tabs(): MeetingDocument[] {
    return this.documents.filter(({ id }) => !this.closed.has(id))
  }

  get closedDocuments(): MeetingDocument[] {
    return this.documents.filter(({ id }) => this.closed.has(id))
  }

  /** The tab that Close closes: the selected one, or the first one that did not open. */
  get closable(): MeetingDocument | undefined {
    void this.changes
    const id = this.tabId || this.m.wantedDocument?.id
    return this.tabs.find(document => document.id === id)
  }

  get shownId(): string {
    return this.shown?.document.id ?? ''
  }

  /** The document that the person chose and that the relay did not give yet. */
  get openingId(): string | undefined {
    void this.changes
    return this.m.matches(Document.Opening) ? this.m.wantedDocument?.id : undefined
  }

  /** The selected tab. It changes at the click, before the document comes. */
  get tabId(): string {
    return this.openingId ?? this.shownId
  }

  /** The raised hand and the reaction of a person, on their tile. */
  marksOf = (tile: string): MeetingCallMark[] => {
    void this.meetingChanges
    const meeting = this.meeting
    const user = tile === 'local' ? this.user : this.current?.userOf(tile)
    if (!meeting || !user) return []
    const reaction = meeting.reactions(Date.now()).find(shown => shown.user === user)?.reaction
    return [
      ...(meeting.hasHand(user) ? [HAND_MARK] : []),
      ...(reaction ? [{ symbol: REACTION_SYMBOLS[reaction], label: TEXTS[reaction] }] : []),
    ]
  }

  /**
   * The shown document as a list of zero or one item: a different document makes a new view. While
   * a different document opens, the list is empty, so no person writes in the wrong document.
   */
  get shownList(): Shown[] {
    return this.shown && !this.openingId ? [this.shown] : []
  }

  /** The call as a list of zero or one item: a new call makes a new view. */
  get calls(): PaneCall[] {
    return this.current ? [this.current] : []
  }

  // ------------------------------------------------------------------ the clicks

  setMode = (value: string | undefined) => {
    this.#byPerson()
    this.#showMode(value)
  }

  #showMode(value: string | undefined): void {
    if (value === 'grid') this.m.showGrid()
    else if (value === 'stage') this.m.showStage()
    else if (value === 'workspace') {
      this.m.showWorkspace()
      this.#openFirst()
    }
  }

  /** The join screen gives the devices and the name. The machine gets the devices first. */
  join = (shell: ShellCapture, choice: PrejoinChoice) => {
    const m = this.m
    this.#shell = shell
    this.#choice = choice
    if (choice.audio) m.microphoneReady()
    else m.microphoneBlocked()
    if (choice.audio && !choice.microphone) m.muteMicrophone()
    if (choice.video) m.cameraReady()
    else m.cameraBlocked()
    if (choice.video && !choice.camera) m.stopCamera()
    m.chooseQuality(choice.quality)
    m.join(choice.name)
  }

  toggleMicrophone = () =>
    this.microphoneMuted ? this.m.unmuteMicrophone() : this.m.muteMicrophone()

  /** The controls of the call: the camera goes through them, so the blur and its camera follow. */
  #callControls: MeetingCallControls | undefined

  toggleCamera = (controls?: MeetingCallControls) => {
    this.#callControls = controls
    if (this.cameraOff) this.m.startCamera()
    else this.m.stopCamera()
  }

  react = (reaction: ReactionId) => this.m.react(reaction)

  /**
   * A menu of the page tells the machine that its control, a press out of it or Esc changed it.
   * Each menu uses this, so each one opens and closes the same way.
   */
  /** The panel that a row of the More menu opens, when the menu is gone. */
  #afterMore: 'reactions' | 'present' | 'devices' | undefined

  /**
   * A row of the More menu opens `menu`. While the menu closes, it still takes the focus, and a
   * panel closes when the focus goes out of it. So the panel opens after the menu is gone.
   */
  openAfterMore = (menu: 'reactions' | 'present' | 'devices') => (this.#afterMore = menu)

  /** The More menu is gone, and is going to give the focus back to its control. */
  moreClosed = (event: Event) => {
    const menu = this.#afterMore
    this.#afterMore = undefined
    if (!menu) return
    event.preventDefault()
    // The menu goes in a render, and the panel changes a value of that render.
    void Promise.resolve().then(() => {
      if (!isDestroying(this)) this.setMenu(menu, true)
    })
  }

  /** A panel with no control of its own closed: the focus goes to More, which opened it. */
  focusMore = (event: Event) => {
    if (!this.smallBar) return
    event.preventDefault()
    // The person can have gone to an other control: then the focus stays there.
    if (document.activeElement === document.body) document.getElementById(MORE_ID)?.focus()
  }

  setMenu = (menu: 'reactions' | 'start' | 'more' | 'present' | 'devices', open: boolean) => {
    const shown = {
      reactions: this.reactionsOpen,
      start: this.startOpen,
      more: this.moreOpen,
      present: this.presentOpen,
      devices: this.devicesOpen,
    }
    if (open === shown[menu]) return
    if (!open) return this.m.closeMenu()
    if (menu === 'reactions') return this.m.toggleReactions()
    if (menu === 'start') return this.m.toggleStart()
    if (menu === 'more') return this.m.toggleMore()
    if (menu === 'devices') return this.m.toggleDevices()
    this.m.togglePresent()
  }

  /** The reactions that go up the screen now, each with the name of its person. */
  @tracked floats: Float[] = []
  #floatKey = 0
  /** The time of the last reaction of each other person that the page showed. */
  readonly #shown = new Map<string, number>()

  /**
   * Sends one reaction up the screen. Each one has its own place, path, size and time, so many
   * clicks give a cloud of reactions and not one pile.
   */
  #float(reaction: ReactionId, name: string): void {
    const key = this.#floatKey++
    const life = between(3, 4.5)
    const style = htmlSafe(
      `inset-inline-start: ${between(3, 38).toFixed(1)}%; font-size: ${between(0.85, 1.3).toFixed(2)}em; ` +
        `--meet-sway: ${between(-3, 3).toFixed(2)}rem; --meet-turn: ${between(-18, 18).toFixed(0)}deg; ` +
        `--meet-life: ${life.toFixed(2)}s`,
    )
    if (reaction === 'party') throwConfetti()
    this.floats = [...this.floats, { key, symbol: REACTION_SYMBOLS[reaction], name, style }]
    setTimeout(() => {
      if (!isDestroying(this)) this.floats = this.floats.filter(float => float.key !== key)
    }, life * 1000)
  }

  /** Shows each new reaction of an other person. The person's own ones show at the click. */
  #floatOthers(meeting: Meeting): void {
    for (const { user, name, reaction, at } of meeting.reactions(Date.now())) {
      if (user === this.user || this.#shown.get(user) === at) continue
      this.#shown.set(user, at)
      this.#float(reaction, name)
    }
  }

  get peopleLabel(): string {
    return this.people === 1 ? '1 person' : `${this.people} people`
  }

  startDocument = (kind: string) => this.m.newDocument(kind)

  /** A tab of the workspace opens its document. */
  chooseDocument = (id: string) => {
    const document = this.documents.find(found => found.id === id)
    if (document && id !== this.tabId) this.openDocument(document)
  }

  /** Asks the relay for a document before the person opens it, so it is here at the click. */
  prepareDocument = (id: string) => {
    const document = this.documents.find(found => found.id === id)
    if (document) void this.#open(document.doc)
  }

  /**
   * Closes the tab of `document` for this person. The open document gives its place to the tab to
   * the right, or else to the left. The machine refuses it on the stage and while a document opens.
   * The connection of the document stays until the person leaves the room.
   */
  closeTab = (document: MeetingDocument) => {
    const { m, tabs } = this
    if (m.onStage || this.isPresented(document.id)) return
    if (document.id !== this.closable?.id) {
      if (m.makesDocument && document.id === this.shownId) return
      return this.#setClosed(document.id, true)
    }
    if (!m.can.closeTab) return
    const index = tabs.findIndex(({ id }) => id === document.id)
    const next = tabs[index + 1] ?? tabs[index - 1]
    m.closeTab()
    this.shown = null
    this.#setClosed(document.id, true)
    if (next) this.#showDocument(next)
    this.#focusWorkspace()
  }

  /** Delete on a tab. */
  closeKey = (document: MeetingDocument, event: KeyboardEvent) => {
    if (event.key === 'Delete') this.closeTab(document)
  }

  /** A middle click on a tab. The press must not start the scroll mode of the browser. */
  closeMiddle = (document: MeetingDocument, event: MouseEvent) => {
    if (event.button !== 1) return
    event.preventDefault()
    if (event.type === 'auxclick') this.closeTab(document)
  }

  /** A row of "Closed documents" in the empty workspace. The row goes, so its tab gets the focus. */
  openClosed = (document: MeetingDocument) => {
    this.openDocument(document)
    this.#focusWorkspace()
  }

  #setClosed(id: string, closed: boolean): void {
    if (this.closed.has(id) === closed) return
    const ids = new Set(this.closed)
    if (closed) ids.add(id)
    else ids.delete(id)
    this.closed = ids
    if (this.#room) keepClosed(this.#room, ids)
  }

  /**
   * After the next render, the focus goes to the wanted tab, or to the first closed document. The
   * person can have gone to a different control: then the focus stays there.
   */
  #focusWorkspace(): void {
    const from = document.activeElement
    requestAnimationFrame(() => {
      const now = document.activeElement
      if (now !== from && now !== document.body) return
      const id = this.closable?.id
      const place = id
        ? `[data-document='${CSS.escape(id)}']`
        : '.meet-doc-empty .meet-closed button'
      document.querySelector<HTMLElement>(`.meet-doc ${place}`)?.focus()
    })
  }

  /** The document that has a field for its name in the place of the text of its tab. */
  @tracked renaming: MeetingDocument | undefined

  /** A second click on an open tab, or F2, changes the name of its document. */
  rename = (document: MeetingDocument, event: Event) => {
    if (event instanceof KeyboardEvent && event.key !== 'F2') return
    event.preventDefault()
    this.renaming = document
  }

  endRename = (keep: boolean, event: Event) => {
    const { renaming } = this
    // The field goes after Enter, and then it loses the focus too.
    if (!renaming) return
    this.renaming = undefined
    const title = (event.currentTarget as HTMLInputElement).value.trim()
    if (!keep || title === '' || title === renaming.title) return
    this.meeting?.renameDocument(renaming.id, title)
  }

  renameKey = (event: KeyboardEvent) => {
    if (event.key !== 'Enter' && event.key !== 'Escape') return
    // Esc is for this field only: the page has a use for it too.
    event.stopPropagation()
    if (!endsWord(event)) this.endRename(event.key === 'Enter', event)
  }

  keydown = (event: KeyboardEvent) => {
    if (this.renaming) return
    if (event.key === 'Escape') this.m.pressEscape()
  }

  /** A tab or the panel opens a document of the meeting. On the stage the machine does nothing. */
  openDocument = (document: MeetingDocument) => {
    this.#byPerson()
    this.#showDocument(document)
  }

  #showDocument({ id, title }: MeetingDocument): void {
    this.m.openDocument({ id, title })
  }

  // ------------------------------------------------------------------ the work of each emit

  /** Listens to each emit of the machine. A listener runs before the state of the event changes. */
  #work(): void {
    const m = this.m
    const stops = [
      m.on(m.makeRoom, () => queueMicrotask(() => this.#newRoom())),
      m.on(m.openMeeting, () => void this.#openRoom(this.#room)),
      m.on(m.joinCall, () => this.#joinCall()),
      m.on(m.leaveCall, () => {
        this.#leaveCall()
        // The screen after the call says how many cards a board has.
        if (this.meeting) void this.#count(this.meeting, 'board')
      }),
      m.on(m.setMicrophone, ({ muted }) => this.current?.call.mute('audio', muted === true)),
      m.on(m.setCamera, ({ off }) => {
        const controls = this.#callControls
        if (!controls) return this.current?.call.mute('video', off === true)
        if (controls.cameraOff !== (off === true)) controls.toggleCamera()
      }),
      m.on(m.askScreen, () => void this.#askScreen()),
      m.on(m.stopScreen, () => this.#stopScreen()),
      m.on(m.sendReaction, ({ reaction }) => this.#sendReaction(reaction)),
      m.on(m.flipHand, () => this.#flipHand()),
      m.on(m.applyQuality, ({ quality }) => this.#applyQuality(quality)),
      m.on(m.saveScheme, ({ scheme }) => saveScheme(scheme === 'light' ? 'light' : 'dark')),
      m.on(m.createDocument, ({ kind }) => void this.#createDocument(String(kind))),
      m.on(m.loadDocument, ({ document }) => void this.#loadDocument(String(document))),
      m.on(m.writeLink, () => void this.#writeLink()),
      m.on(m.createCode, () => void this.#createCode()),
      m.on(m.writePresentation, ({ document }) =>
        this.meeting?.present({
          user: this.user,
          name: this.m.name,
          document: String(document),
          at: Date.now(),
        }),
      ),
      m.on(m.clearPresentation, ({ mine }) => {
        const user = mine === true ? this.user : this.meeting?.presentation()?.user
        if (user) this.meeting?.stopPresenting(user)
      }),
      m.on(m.openStageDocument, ({ document }) => void this.#openStage(String(document))),
      m.on(m.restoreView, ({ document }) => this.#restoreView(document)),
      m.on(m.resolveMuteRequest, () => {
        // Two clicks of a host are one request for the person.
        for (const { id, type } of this.meeting?.requestsFor(this.user) ?? [])
          if (type === 'mute') this.meeting?.resolveRequest(id)
        this.#request = undefined
      }),
      m.subscribe(() => {
        this.changes++
        this.#tellMedia()
        this.#writeSoon()
      }),
    ]
    registerDestructor(this, () => stops.forEach(stop => stop()))
  }

  /** Tells the other people if the camera and the microphone are on: a track does not say it. */
  #tellMedia(): void {
    if (!this.inCall) return
    this.current?.tell({
      camera: this.m.matches(Camera.On),
      microphone: this.m.matches(Microphone.On),
    })
  }

  /** Opens the room of the short link `code`, from the relay. */
  async #resolveCode(code: string): Promise<void> {
    const before = this.#room
    const relay = relayHttpUrl(relayUrl(this.location.search))
    const info = SHARE_CODE.test(code)
      ? await this.links.find(relay, code).catch(() => undefined)
      : undefined
    // The person can start a room while the relay answers.
    if (isDestroying(this) || this.#room !== before) return
    if (!info) return this.m.linkUnknown()
    this.m.linkResolved(code)
    this.#changeRoom(info.room)
  }

  /** Asks the relay for the short link of the room, with the card of its meeting. */
  async #createCode(): Promise<void> {
    const room = this.#room
    const info = this.meeting?.info()
    if (!room) return this.m.shareLinkFailed()
    const meeting = { title: info ? ownTitle(info) : '', time: info && timeOf(info) }
    const livery = this.roomLivery ?? { ...DEFAULT_LIVERY, brand: 'Inlay Meet' }
    const card = shareCard(room, meeting, livery)
    try {
      const relay = relayHttpUrl(relayUrl(this.location.search))
      const code = await this.links.create(relay, card, livery.font)
      if (isDestroying(this) || room !== this.#room) return
      this.m.shareLinkMade(code)
    } catch {
      if (!isDestroying(this)) this.m.shareLinkFailed()
    }
  }

  // ------------------------------------------------------------------ the place in the URL

  /** Goes to the place of `url`: the page opened, or the person used Back, Forward or a link. */
  #read(url: MeetUrl): void {
    this.#under = undefined
    if (url.screen === 'room') this.#readRoom(url)
    else if (url.screen === 'setup') void this.#readSetup()
    else if (this.m.matches(Page.Setup)) this.m.closeSetup()
  }

  #readRoom({ code, room, mode, document, panel }: MeetUrl): void {
    const { m } = this
    this.#place = { mode, document, panel }
    if (!code && room) this.#changeRoom(room)
    else if (code && code !== m.code) void this.#resolveCode(code)
    // An entry of before the short link has the id of the room: it gets the short link.
    this.#writeSoon()
    this.#askedPanel = panel
    // A different person presents: this is then the place after the stage.
    if (m.onStage) this.#goToAfterStage(mode, document)
    else this.#goTo(mode, document)
    this.#openPanel()
  }

  #goToAfterStage(mode: ModeName, document: string | null): void {
    this.m.changePlace(mode, document)
    // The person did not join yet: the call then starts at this place.
    if (!this.#started) this.#asked = document ?? undefined
  }

  #goTo(mode: ModeName, document: string | null): void {
    if (mode !== this.mode) this.#showMode(mode)
    this.#asked = document ?? undefined
    if (document) this.#openAsked(document)
  }

  /** The setup page of a link, or of Back and Forward: the draft of before, when there is one. */
  async #readSetup(): Promise<void> {
    if (this.m.matches(Page.Setup)) return
    const interview = this.url.interview ?? (await newInterview())
    // The person can go back while the agent loads.
    if (this.url.current.screen === 'setup') this.#showSetup(interview)
  }

  /** Opens the document of the URL. Before the person joins, it waits (`#openFirst`). */
  #openAsked(id: string): void {
    const document = this.documents.find(found => found.id === id)
    if (!this.#started && !(document && this.m.inCall)) return
    this.#asked = undefined
    if (document) this.#showOther(document)
  }

  /** The panel shows beside the call when the URL does not say it. */
  get #opensPanel(): boolean {
    // The stage of a presenter is in the workspace, and the place of the person comes after it.
    const mode = this.m.onStage ? this.#place.mode : this.mode
    return mode !== 'grid' && !this.narrow
  }

  /** Opens or closes the panel as the URL says. It waits for the meeting. */
  #openPanel(): void {
    const { m } = this
    const panel = this.#askedPanel
    if (panel === undefined || !m.hasMeeting) return
    this.#askedPanel = undefined
    if (panel === 'closed' || (panel === null && !this.#opensPanel)) {
      if (this.panelOpen) m.closePanel()
      return
    }
    this.panelTab = panel ?? 'chat'
    m.openPanel('chat')
  }

  /** The panel as the URL has it. */
  get #panelParam(): PanelParam | null {
    if (this.#askedPanel !== undefined) return this.#askedPanel
    if (!this.m.hasMeeting) return this.#place.panel
    const opens = this.#opensPanel
    if (!this.panelOpen) return opens ? 'closed' : null
    const tab = PANEL_TABS.find(name => name === this.panelTab) ?? 'chat'
    return opens && tab === 'chat' ? null : tab
  }

  /** The place that the page shows. On the stage of a presenter it is the place after the stage. */
  #shownPlace(): MeetPlace {
    const { m, mode } = this
    if (!m.inCall || m.onStage) return this.#place
    const document =
      mode === 'workspace'
        ? ((m.wantedDocument ?? m.shownDocument)?.id ?? this.#asked ?? null)
        : null
    return { mode, document, panel: this.#panelParam }
  }

  /** The URL of the page. Undefined while the page has no room yet, or does not know its link. */
  #shownUrl(): MeetUrl | undefined {
    const { m } = this
    if (m.matches(Page.Home)) return this.#leftSetup ? START : undefined
    if (m.matches(Page.Setup)) return { ...START, screen: 'setup' }
    if (!this.#room) return undefined
    const code = this.links.atRoot ? m.code : null
    this.#place = this.#shownPlace()
    return { screen: 'room', code, room: this.#room, ...this.#place }
  }

  /** The person did something: when the place changes, Back goes to the place of before. */
  #byPerson(): void {
    this.#pushes = true
    this.#writeSoon()
  }

  /** Writes the URL after all the changes of this moment, so one click is one entry. */
  #writeSoon(): void {
    if (this.#writes) return
    this.#writes = true
    queueMicrotask(() => {
      this.#writes = false
      if (!isDestroying(this)) this.#write()
    })
  }

  #write(): void {
    const byPerson = this.#pushes
    this.#pushes = false
    const now = this.#shownUrl()
    if (!now) return
    const before = this.url.current
    if (now.screen !== before.screen || (byPerson && isMove(before, now))) {
      this.#under = undefined
      this.url.write(now, true)
    } else if (this.#under && same(this.#under, now)) {
      this.#under = undefined
      this.url.back(now)
    } else this.#replace(before, now)
  }

  /** Writes the place in the current entry. A sheet that opens gets a new entry, so Back closes it. */
  #replace(before: MeetUrl, now: MeetUrl): void {
    const opens = this.narrow && now.panel !== null && before.panel === null
    if (opens) this.#under = before
    else if (now.panel === null) this.#under = undefined
    this.url.write(now, opens)
  }

  /**
   * The window became narrow, so the open panel is now a sheet. It gets an entry of its own, as after
   * a click. Else Back leaves the room.
   */
  async #addSheetEntry(): Promise<void> {
    const { m } = this
    const now = this.url.current
    if (!m.inCall || m.onStage || !this.panelOpen || this.#under || now.panel === null) return
    // The router drops the first write when the second one starts, so the page waits.
    this.#writes = true
    await this.url.write({ ...now, panel: null }, false)?.catch(() => undefined)
    this.#writes = false
    if (!isDestroying(this)) this.#write()
  }

  /** The person started a room. The page keeps its mode. */
  #newRoom(): void {
    if (isDestroying(this)) return
    this.#place = { ...GRID, mode: this.m.onStage ? this.#place.mode : this.mode }
    this.#asked = undefined
    this.#changeRoom(newRoomId())
    this.#byPerson()
  }

  #changeRoom(room: string): void {
    if (room === this.#room) return
    // The new room gets a short link of its own.
    const linked = [ShareLink.Making, ShareLink.Ready, ShareLink.Failed].some(state =>
      this.m.matches(state),
    )
    if (this.#room && linked) this.m.forgetShareLink()
    this.m.forgetDocument()
    this.#room = room
    this.room = room
    if (this.m.matches(Page.Home)) this.m.openLink()
    this.m.roomChanged()
  }

  /** Joins the call of the room with the tracks of the join screen. */
  #joinCall(): void {
    const choice = this.#choice
    if (!this.#room || !choice) return
    keepName(choice.name)
    for (const doc of this.#docs.values()) this.#introduce(doc)
    this.meeting?.join(this.user)
    const user = { id: this.user, name: choice.name, color: this.#colour }
    const current = paneCall(
      { relay: relayUrl(this.location.search), room: roomName(this.#room) },
      user,
    )
    const { call } = current
    if (choice.audio) call.publish('audio', choice.audio)
    if (choice.video) call.publish('video', choice.video)
    call.mute('audio', !choice.microphone)
    call.mute('video', !choice.camera)
    // The state of a camera is in the presence, and a change of it is no change of the call.
    const stops = [
      call.subscribe(() => this.#callChanged(current)),
      current.onPresence(() => this.mediaChanges++),
    ]
    this.#stopCall = () => stops.forEach(stop => stop())
    call.join()
    this.current = current
    this.#tellMedia()
    if (choice.audio || choice.video) this.#shell?.captureStarted()
  }

  /** Tells the machine each change of the call: its state, its people and a screen share. */
  #callChanged(current: PaneCall): void {
    if (this.current !== current || isDestroying(this)) return
    const m = this.m
    const { call } = current
    const status = callStatus(call)
    if (status === 'full') return m.callFull()
    // The call ended by itself: the relay gives no call signals to this page.
    if (status === 'left') return m.callEnded()
    if (status === 'connected' && !m.matches(Page.Connected)) {
      m.callConnected()
      this.#openFirst()
    }
    if (status === 'reconnecting' && m.matches(Page.Connected)) m.connectionDropped()
    if (!m.matches(Page.Connected) && !m.matches(Page.Reconnecting)) return
    this.#countPeople(call.peers.length + 1)
    this.#followShare(call.remoteTracks.some(({ kind }) => kind === 'screen'))
    this.#watchPresenter()
  }

  /**
   * Opens the first document when the call starts, so the workspace is not an empty page. The call
   * of a meeting that the host set up with documents starts in the workspace, when the link names
   * no mode. Later, the workspace opens a document that an other person made, when it shows none.
   */
  #openFirst(): void {
    const m = this.m
    const meeting = this.meeting
    if (!meeting || !m.matches(Page.Connected) || !m.hasMeeting) return
    const starts = !this.#started
    this.#started = true
    const wanted = starts ? this.#asked : undefined
    if (starts) this.#asked = undefined
    if (!meeting.documents().length) return
    if (m.onStage) {
      // The document of the link shows after the stage.
      if (starts) m.changePlace(this.#place.mode, this.#place.document)
      return
    }
    const asked = meeting.documents().find(({ id }) => id === wanted)
    if (asked) return this.#openLinked(asked)
    if (starts && this.setUpMeeting && this.#place.mode === 'grid') m.showWorkspace()
    if (starts || m.matches(Mode.Workspace)) this.#openFirstTab()
  }

  /**
   * Opens `document`, when it is not the one that the page shows or opens. A document that did not
   * open is still the wanted one, and its tab is not the open tab.
   */
  #showOther(document: MeetingDocument): void {
    if (document.id !== (this.m.wantedDocument?.id ?? this.tabId)) this.#showDocument(document)
  }

  /** Opens the document of the link, in the workspace. */
  #openLinked(document: MeetingDocument): void {
    if (!this.m.matches(Mode.Workspace)) this.m.showWorkspace()
    this.#showOther(document)
  }

  /** Opens the first tab when no document is open. A document that this person closed stays closed. */
  #openFirstTab(): void {
    const [first] = this.tabs
    if (first && this.m.matches(Document.None) && !this.shown) this.#showDocument(first)
  }

  /**
   * The first person in an empty call starts the clock of the meeting. The people of the call come
   * some time after the connection, so the page waits before it says that this person is alone.
   */
  #startClock(): void {
    this.#clocked = true
    const at = Date.now()
    if (this.meeting?.startedAt() === undefined) return this.meeting?.startClock(at)
    const call = this.current
    setTimeout(() => {
      if (isDestroying(this) || this.current !== call || this.people > 1) return
      this.meeting?.startClock(at)
    }, PRESENTER_GRACE_MS)
  }

  /** Tells the machine each person who came or left. */
  #countPeople(people: number): void {
    const m = this.m
    // A person who is alone, and who was not in the call with others, is the first one.
    if (!this.#clocked) this.#startClock()
    for (let count = m.people; count < people; count++) m.personJoined()
    for (let count = m.people; count > people; count--) m.personLeft()
  }

  /** Tells the machine that a different person started or stopped a screen share. */
  #followShare(shared: boolean): void {
    const m = this.m
    if (shared && !m.matches(Screen.Theirs) && !m.matches(Screen.Mine)) m.shareStarted()
    if (!shared && m.matches(Screen.Theirs)) m.shareEnded()
  }

  /** True when a different person presents and is not among the people of the call. */
  #presenterMissing(): boolean {
    const presentation = this.meeting?.presentation()
    const current = this.current
    return (
      presentation !== null &&
      presentation !== undefined &&
      presentation.user !== this.user &&
      current !== null &&
      this.m.othersPresent &&
      this.m.matches(Page.Connected) &&
      !current.users().includes(presentation.user)
    )
  }

  /**
   * Tells the machine when the presenter is no longer in the call (the browser closed). The
   * page waits a short time first: the people of the call come after the meeting, and a
   * connection can drop for a moment.
   */
  #watchPresenter(): void {
    if (!this.#presenterMissing()) {
      clearTimeout(this.#presenterTimer)
      this.#presenterTimer = undefined
      return
    }
    this.#presenterTimer ??= setTimeout(() => {
      this.#presenterTimer = undefined
      if (!isDestroying(this) && this.#presenterMissing()) this.m.presenterLeft()
    }, PRESENTER_GRACE_MS)
  }

  /** Leaves the call and stops each track of this person. */
  #leaveCall(): void {
    this.#callControls = undefined
    this.#started = false
    this.#clocked = false
    this.#stopScreen()
    this.#stopCall?.()
    this.#stopCall = undefined
    this.current?.stop()
    this.current = null
    const choice = this.#choice
    choice?.audio?.stop()
    choice?.video?.stop()
    this.#choice = undefined
    for (const doc of this.#docs.values()) this.#introduce(doc)
    this.#shell?.captureStopped()
  }

  async #askScreen(): Promise<void> {
    const current = this.current
    try {
      const stream = await this.devices?.getDisplayMedia?.({ video: true, audio: false })
      const track = stream?.getVideoTracks()[0]
      if (!track) throw new Error('The screen gave no video track.')
      if (isDestroying(this) || this.current !== current || !current) return track.stop()
      this.#screen = track
      // The browser ends the track when the person stops the share in its own bar.
      track.addEventListener('ended', () => {
        if (this.#screen === track && !isDestroying(this)) this.m.stopShare()
      })
      current.call.publish('screen', track)
      this.m.screenGranted()
    } catch {
      if (!isDestroying(this)) this.m.screenRefused()
    }
  }

  #stopScreen(): void {
    if (this.#screen) this.current?.call.unpublish('screen')
    this.#screen?.stop()
    this.#screen = undefined
  }

  /** Raises the hand of the person in the meeting, or lowers a raised hand. */
  #flipHand(): void {
    const { meeting, user } = this
    if (!meeting) return
    if (meeting.hasHand(user)) meeting.lowerHand(user)
    else meeting.raiseHand({ user, name: this.m.name, at: Date.now() })
  }

  /** Shows a reaction on the tile of the person for 10 seconds. */
  #sendReaction(chosen: unknown): void {
    const { meeting, user } = this
    const reaction = REACTIONS.find(id => id === chosen)
    if (!meeting || !reaction) return
    const at = Date.now()
    this.#float(reaction, 'You')
    meeting.react({ user, name: this.m.name, reaction, at })
    setTimeout(() => {
      // A newer reaction of the person stays.
      if (meeting.reactions(at).some(shown => shown.user === user && shown.at === at))
        meeting.clearReaction(user)
    }, REACTION_MS)
  }

  async #writeLink(): Promise<void> {
    try {
      await navigator.clipboard.writeText(this.link)
      if (!isDestroying(this)) this.m.linkCopied()
    } catch {
      // The browser refused the clipboard. The link shows in a field, to copy by hand.
      if (!isDestroying(this)) this.m.copyFailed()
    }
  }

  /**
   * Makes a new document of `kindId` in the room, with nothing in it, and gives its name
   * (`d-<id>`) and its handle. Null when the relay does not give it.
   */
  async #newDocument(
    kindId: string,
    title: string,
  ): Promise<{ id: string; handle: DocHandle } | null> {
    const found = meetKind(kindId)
    if (!found) return null
    // shortcut: the relay keeps 16 documents in a room, and refuses the next one. The page then
    // shows the failed state of the document.
    const id = `d-${crypto.randomUUID().slice(0, 8)}`
    const doc = await this.#open(id)
    if (!doc || isDestroying(this)) return null
    found.seed(doc.handle, title)
    return { id, handle: doc.handle }
  }

  /** Makes a document of `kind` in the meeting, and shows it. */
  async #createDocument(kindId: string): Promise<void> {
    const meeting = this.meeting
    const found = meetKind(kindId)
    if (!meeting || !found) return this.m.documentFailed()
    const kind = found.id
    // A second document of a kind gets a number: "Board 2".
    const same = meeting.documents().filter(document => document.kind === kind).length
    const title = same ? `${found.title} ${same + 1}` : found.title
    const made = await this.#newDocument(kind, title)
    if (isDestroying(this)) return
    if (!made) return this.m.documentFailed()
    const { id, handle } = made
    if (kind === 'poll') this.#pollDrafts.set(id, new PollDraft({ writing: true }))
    meeting.openDocument({ id, doc: id, kind, title })
    this.shown = { document: { id, rank: '', doc: id, kind, title }, handle }
    this.#byPerson()
    this.m.documentOpened({ id, title })
  }

  /** Opens the document `id` of the meeting in the workspace. A closed document has its tab again. */
  async #loadDocument(id: string): Promise<void> {
    leaveDocument()
    this.#setClosed(id, false)
    const document = this.meeting?.documents().find(found => found.id === id)
    const doc = document ? await this.#open(document.doc) : null
    if (isDestroying(this)) return
    // A newer request of the person wins, also when this document failed.
    if (this.m.wantedDocument?.id !== id) return
    if (!document || !doc) return this.m.documentFailed()
    this.shown = { document, handle: doc.handle }
    this.m.documentOpened({ id: document.id, title: document.title })
  }

  /** Opens the presented document `id` for the stage, through the relay. */
  async #openStage(id: string): Promise<void> {
    this.staged = null
    const document = this.meeting?.documents().find(found => found.id === id)
    const doc = document ? await this.#open(document.doc) : null
    if (isDestroying(this)) return
    // The presenter changed the document, or the stage ended, while the relay answered.
    if (this.m.presentedDocument !== id || !this.m.matches(StageDocument.Opening)) return
    if (!document || !doc) return this.m.stageDocumentFailed()
    this.staged = { document, handle: doc.handle }
    this.m.stageDocumentOpened()
  }

  /** The stage ended: the stage document goes, and the workspace has its document of before. */
  #restoreView(id: unknown): void {
    this.staged = null
    const document = this.documents.find(found => found.id === id)
    if (document) this.#showOther(document)
  }

  /** A person changed the name of the open document. */
  #followName(meeting: Meeting): void {
    const { shown } = this
    const now = shown && meeting.documents().find(({ id }) => id === shown.document.id)
    if (now && now.title !== shown.document.title) this.shown = { ...shown, document: now }
  }

  /** Tells the machine a request of a host to this person, and a presentation of an other person. */
  #meetingChanged(meeting: Meeting): void {
    this.meetingChanges++
    this.#followName(meeting)
    this.#followColour(meeting)
    this.#floatOthers(meeting)
    this.#readMuteRequest(meeting)
    this.#readPresentation(meeting)
    this.#watchPresenter()
    this.#openFirst()
    void this.#countPolls(meeting)
  }

  #readMuteRequest(meeting: Meeting): void {
    const m = this.m
    const request = meeting
      .requestsFor(this.user)
      .findLast(({ type, by }) => type === 'mute' && meeting.isHost(by))
    if (request && request.id !== this.#request && m.matches(MuteRequest.None)) {
      this.#request = request.id
      m.muteRequested()
    }
  }

  #readPresentation(meeting: Meeting): void {
    const m = this.m
    const presentation = meeting.presentation()
    const key = presentation ? `${presentation.user}:${presentation.document}` : ''
    if (key === this.#presented) return
    this.#presented = key
    if (!presentation) {
      // The presenter stopped, or closed the document. An own stop is done in the machine.
      if (m.can.presentationEnded) m.presentationEnded()
    } else if (presentation.user !== this.user) {
      const title = meeting.documents().find(({ id }) => id === presentation.document)?.title ?? ''
      m.presentationStarted(presentation.name, { id: presentation.document, title })
    }
  }

  /** The document `name` of the room: the open one, or the one that the relay gives. */
  #open(name: string): Promise<RoomDoc | null> {
    const open = this.#docs.get(name)
    if (open || !this.#room) return Promise.resolve(open ?? null)
    const waiting = this.#opening.get(name)
    if (waiting) return waiting
    const opening = this.#connect(name, this.#room).finally(() => {
      if (this.#opening.get(name) === opening) this.#opening.delete(name)
    })
    this.#opening.set(name, opening)
    return opening
  }

  async #connect(name: string, room: string): Promise<RoomDoc | null> {
    const load = this.#load
    const doc = await this.docs.open(relayUrl(this.location.search), roomName(room), name)
    if (load !== this.#load || isDestroying(this)) {
      doc?.stop()
      return null
    }
    if (doc) {
      // The windows of the apps leave the name, the people and Share to the page.
      showInMeeting(doc.handle)
      this.#docs.set(name, doc)
      this.#introduce(doc)
      // The relay puts the id of the connection in the place of the id of the user. So the id
      // that the person has in the meeting goes in a field of its own: the stage finds the
      // presenter in the document with it.
      doc.handle.awareness.setLocalStateField('person', this.user)
    }
    return doc
  }

  /** The colour of this person, or the first one while the relay did not give the meeting. */
  get #colour(): string {
    return this.meeting?.colourOf(this.user) ?? PERSON_COLOURS[0] ?? FALLBACK_COLOR
  }

  /** The colour that the open documents have. */
  #introduced = ''

  /**
   * A person in the call has a turn in the meeting, also when the relay gave the meeting after
   * the join. When the turn changes (two people joined at the same time), the documents get the
   * new colour.
   */
  #followColour(meeting: Meeting): void {
    if (!this.#choice) return
    meeting.join(this.user)
    if (this.#colour === this.#introduced) return
    for (const doc of this.#docs.values()) this.#introduce(doc)
  }

  /**
   * Tells a document who the person is, for a cursor, a selection and the people of a poll. A
   * person on the join screen has no name yet, and is not one of the people. The relay refuses
   * `null`.
   */
  #introduce({ handle }: RoomDoc): void {
    const user: JsonObject = this.#choice
      ? { id: this.user, name: this.name, color: this.#colour }
      : {}
    this.#introduced = this.#colour
    handle.awareness.setLocalStateField('user', user)
  }

  /**
   * Writes the setup of the setup page in a new room (`openRoom`): first each new document of the
   * setup, then the name, the time, the livery, the agenda and the documents. False when the relay
   * did not give a document.
   */
  async #writeSetup(handle: DocHandle, preset: MeetingPreset): Promise<boolean> {
    const load = this.#load
    try {
      await openRoom(new Meeting(handle), preset, {
        host: this.user,
        createDocument: async kind => {
          const made = await this.#newDocument(kind, kindTitle(kind))
          if (!made) throw new Error('The relay did not give a new document.')
          return made.id
        },
      })
      return true
    } catch {
      if (load === this.#load && !isDestroying(this)) this.m.meetingFailed()
      return false
    }
  }

  /**
   * Opens the meeting of `room`. The first person in the room writes it, and is the host. The kind
   * of the document comes after the setup, so a guest reads the full meeting.
   */
  async #openRoom(room: string | null): Promise<void> {
    this.#close()
    if (!room) return
    const load = this.#load
    const opening = Date.now()
    const doc = await this.#open(MEETING_DOC)
    if (load !== this.#load || isDestroying(this)) return
    if (!doc) return this.m.meetingFailed()
    // The first person in the room: the relay opened the room for this page.
    const made = !hasSample(doc.handle)
    const { preset } = this.m
    if (!hasSample(doc.handle) && preset) {
      const written = await this.#writeSetup(doc.handle, preset)
      if (!written || load !== this.#load || isDestroying(this)) return
      createDoc(doc.handle, 'meeting')
    } else if (!hasSample(doc.handle)) {
      createDoc(doc.handle, 'meeting')
      openDoc(doc.handle, 'meeting').setup({ title: PLAIN_TITLE, tenant: 'meet', host: this.user })
    }
    const meeting = openDoc(doc.handle, 'meeting')
    this.closed = keptClosed(room)
    this.meeting = meeting
    // The id of the person stays after a reload, and the presentation of the page does not.
    meeting.stopPresenting(this.user)
    const stops = [
      meeting.onChange(() => this.#meetingChanged(meeting)),
      doc.handle.awareness.onChange(() => this.hereChanges++),
    ]
    this.#stopMeeting = () => stops.forEach(stop => stop())
    if (made) meeting.markOpened(opening)
    this.m.meetingOpened()
    this.#openPanel()
    // A person who opens the room during a presentation is on the stage.
    this.#meetingChanged(meeting)
    this.#prepareFirst(meeting)
    // The room is open: the page asks for its short link, once.
    if (this.m.matches(ShareLink.None) || this.m.matches(ShareLink.Failed)) this.m.makeShareLink()
  }

  /** The document that shows first loads during the join screen. */
  #prepareFirst(meeting: Meeting): void {
    const ids = [meeting.presentation()?.document, this.#asked, this.tabs[0]?.id]
    const first = ids.find(id => this.documents.some(document => document.id === id))
    if (first) this.prepareDocument(first)
  }

  /**
   * Counts each poll of the meeting, also a poll that the person did not open: the tab shows the
   * count, and the poll knows who is in the call and did not vote.
   */
  #countPolls(meeting: Meeting): Promise<void> {
    return this.#count(meeting, 'poll')
  }

  /** Opens each document of `kind`, and tells the page when its content changes. */
  async #count(meeting: Meeting, wanted: 'poll' | 'board'): Promise<void> {
    for (const { doc: name, kind } of meeting.documents()) {
      if (kind !== wanted || this.#polls.has(name)) continue
      this.#polls.set(name, () => {})
      const doc = await this.#open(name)
      if (isDestroying(this) || this.meeting !== meeting) return
      if (!doc) {
        this.#polls.delete(name)
        continue
      }
      const changed = () => this.pollChanges++
      const stops =
        wanted === 'poll'
          ? [new Poll(doc.handle).onChange(changed), doc.handle.awareness.onChange(changed)]
          : [doc.handle.map('records:board').onChange(changed)]
      this.#polls.set(name, () => stops.forEach(stop => stop()))
      changed()
    }
  }

  /** The mark on the tab of a poll: `Draft`, `4/6` or `Closed`. */
  pollBadge = ({ kind, doc: name }: MeetingDocument): string | undefined => {
    void this.pollChanges
    const doc = kind === 'poll' ? this.#docs.get(name) : undefined
    if (!doc) return undefined
    const poll = new Poll(doc.handle)
    const { question, closed } = poll.state()
    if (question === '') return 'Draft'
    if (closed) return 'Closed'
    const { voted, people } = poll.turnout(peopleHere(doc.handle.awareness).map(({ id }) => id))
    return `${voted}/${people}`
  }

  pollDraft = (id: string): PollDraft => {
    const draft = this.#pollDrafts.get(id) ?? new PollDraft()
    this.#pollDrafts.set(id, draft)
    return draft
  }

  /** Writes the start of the poll in the chat, with the document, so the others can open it. */
  tellPoll = (document: string, question: string) =>
    this.meeting?.say({
      id: crypto.randomUUID(),
      user: this.user,
      name: this.name,
      text: question.slice(0, CHAT_LIMIT),
      at: Date.now(),
      document,
    })

  /** Closes each document of the room. A connection that is not open yet stops when it opens. */
  #close(): void {
    this.#load++
    this.#stopMeeting?.()
    this.#stopMeeting = undefined
    for (const stop of this.#polls.values()) stop()
    this.#polls.clear()
    this.#pollDrafts.clear()
    this.#opening.clear()
    for (const doc of this.#docs.values()) doc.stop()
    this.#docs.clear()
    this.meeting = undefined
    this.shown = null
    this.staged = null
    this.#presented = ''
    if (this.m.can.presentationEnded) this.m.presentationEnded()
  }

  <template>
    <AppShell @name='meet' data-test-meet-shell as |shell|>
      {{! The setup page has the one bar of the page: the brand and the scheme control go into it. }}
      {{#unless this.atSetup}}
        <shell.Header class='meet-header'>
          <HeaderTitle @page={{this}} />
          {{#if this.ready}}
            {{#if this.inCall}}
              <CallState @page={{this}} />
            {{/if}}
            <span class='meet-grow'></span>
            {{! A person sees the modes and the link control only in the call. }}
            {{#if this.inCall}}
              {{! In the header on a desktop. On a phone the styles put them in a row below it. }}
              {{#unless this.onStage}}
                <div class='meet-modes'>
                  <RailTabs
                    @name='mode'
                    @label='Mode'
                    @value={{this.mode}}
                    @onValueChange={{this.setMode}}
                    as |tabs|
                  >
                    {{#each MODES as |mode|}}
                      <tabs.Tab @value={{mode.id}} @icon={{mode.icon}} @label={{mode.label}} />
                    {{/each}}
                  </RailTabs>
                </div>
              {{/unless}}
              <Button
                class='meet-copy'
                @variant='outline'
                data-test-meet-share
                {{on 'click' this.openShareSheet}}
              >
                <Icon @icon={{ICONS.invite}} @size={{16}} />
                Invite
              </Button>
            {{/if}}
            <SchemeControl @page={{this}} />
          {{/if}}
        </shell.Header>
      {{/unless}}
      <shell.Main class='meet-main'>
        <section
          class='demo-room'
          aria-label='Meet room'
          data-livery={{if this.roomStyle 'room'}}
          style={{this.roomStyle}}
        >
          {{#if this.ready}}
            <Notices @page={{this}} />
            {{#if this.unknownLink}}
              <section class='meet-home' data-test-meet-unknown-link>
                <Empty as |e|>
                  <e.Header>
                    <e.Title>This link is not known</e.Title>
                    <e.Description>The meeting of this link ended, or the link has a mistake. Ask
                      the host for the link again, or start a meeting.</e.Description>
                  </e.Header>
                  <e.Content>
                    <a class='meet-unknown-start' href='/meet'>Start a meeting</a>
                  </e.Content>
                </Empty>
              </section>
            {{else if this.atHome}}
              <MeetHome @page={{this}} />
            {{else if this.atSetup}}
              <div class='meet-setup' data-test-meet-setup>
                {{#if this.interview}}
                  <MeetSetup
                    @interview={{this.interview}}
                    @maxDocuments={{SETUP_DOCUMENTS}}
                    @onOpenRoom={{this.openSetupRoom}}
                    @transcription={{TRANSCRIPTION}}
                    @devices={{this.devices}}
                    @microphoneId={{this.microphoneId}}
                    @onChooseMicrophone={{this.rememberMicrophone}}
                    @onBack={{this.closeSetup}}
                  >
                    <:brand>
                      <span class='meet-mark'>{{if this.brand this.brand 'Inlay'}}</span>
                    </:brand>
                    <:end>
                      <SchemeControl @page={{this}} />
                    </:end>
                  </MeetSetup>
                {{/if}}
              </div>
            {{else}}
              <div
                class='meet-layout'
                data-test-meet-layout
                data-state={{this.mode}}
                data-view={{if this.inCall this.callLayout}}
                data-panel={{if this.panelInView 'open'}}
                data-spotlight={{if this.spotlight 'true'}}
              >
                {{#if this.atCheck}}
                  <div class='meet-join'>
                    {{#if this.devices}}
                      <MeetingPrejoin
                        @devices={{this.devices}}
                        @meeting={{this.setUpMeeting}}
                        @name={{this.name}}
                        @onJoin={{fn this.join shell}}
                        @texts={{JOIN_TEXTS}}
                        @note={{this.joinNote}}
                        @colour={{this.joinColour}}
                        @videoEffect={{BLUR}}
                        @store={{VIEW_STORE}}
                      >
                        {{#if this.joinAgenda}}
                          <div class='meet-join-agenda' data-test-meet-join-agenda>
                            <Icon @icon={{ICONS.list}} @size={{24}} />
                            <p>
                              <strong>{{this.joinAgenda.summary}}</strong>
                              <span>{{this.joinAgenda.titles}}</span>
                            </p>
                          </div>
                        {{/if}}
                        {{#if this.hasLinkToSend}}
                          <RoomLink
                            @link={{this.shownLink}}
                            @making={{this.makingLink}}
                            @copied={{this.copied}}
                            @label={{this.copyLabel}}
                            @onCopy={{send this.m 'copyLink'}}
                          />
                        {{/if}}
                      </MeetingPrejoin>
                    {{else}}
                      <Alert data-test-demo-no-camera as |a|>
                        <a.Description>This browser gives no camera to this page. Open the page over
                          HTTPS.</a.Description>
                      </Alert>
                      <RoomLink
                        @link={{this.shownLink}}
                        @making={{this.makingLink}}
                        @copied={{this.copied}}
                        @label={{this.copyLabel}}
                        @onCopy={{send this.m 'copyLink'}}
                      />
                    {{/if}}
                  </div>
                {{/if}}

                {{#if this.inCall}}
                  {{#each this.calls as |current|}}
                    <MeetingCall
                      class='meet-call'
                      @call={{current.call}}
                      @name={{this.name}}
                      @nameOf={{current.nameOf}}
                      @userOf={{current.userOf}}
                      @mediaOf={{this.mediaOf}}
                      @colourOf={{this.colourOf}}
                      @muteRequests={{false}}
                      @layout={{this.callLayout}}
                      @marksOf={{this.marksOf}}
                      @presenter={{this.presenterTile}}
                      @meeting={{this.meeting}}
                      @user={{this.user}}
                      @transcription={{TRANSCRIPTION}}
                      @onTranscriber={{this.setTranscriber}}
                      @store={{VIEW_STORE}}
                      @videoEffect={{BLUR}}
                      @devices={{this.devices}}
                      @onDevice={{this.setDevice}}
                      @texts={{CALL_TEXTS}}
                    >
                      <:notice as |notice|>
                        <CallNotice @notice={{notice}} @onStop={{this.stopTranscript}} />
                      </:notice>
                      <:controls as |controls|>
                        <CallBar @page={{this}} @controls={{controls}} />
                      </:controls>
                    </MeetingCall>
                  {{/each}}
                  {{#if this.meeting}}
                    {{! The reactions go up the screen. The tile of the person has the name of each
                        one for a screen reader. }}
                    <div class='meet-floats' aria-hidden='true'>
                      {{#each this.floats key='key' as |float|}}
                        <span class='meet-float' style={{float.style}} data-test-meet-float>
                          <span class='meet-float-symbol'>{{float.symbol}}</span>
                          <span class='meet-float-name'>{{float.name}}</span>
                        </span>
                      {{/each}}
                    </div>
                  {{/if}}
                  <div
                    class='meet-doc'
                    data-stage={{if this.onStage 'true'}}
                    data-presents={{if this.presents (if this.presenterTools 'tools' 'true')}}
                    style={{if this.onStage this.presenterStyle}}
                  >
                    <h2 class='meet-sr'>Workspace</h2>
                    <p
                      class='meet-sr'
                      role='status'
                      data-test-meet-announce
                    >{{this.announcement}}</p>
                    {{#if this.onStage}}
                      <Stage
                        @presenter={{this.presenterName}}
                        @presenterUser={{this.presenterUser}}
                        @title={{this.presentedTitle}}
                        @state={{this.stageState}}
                        @staged={{this.stagedShown}}
                        @name={{this.name}}
                        @onRetry={{send this.m 'retryStageDocument'}}
                        @onLookAround={{send this.m 'lookAround'}}
                      />
                    {{else}}
                      {{#if this.documentFailed}}
                        <Trouble
                          role='alert'
                          data-test-meet-document-failed
                          @icon={{ICONS.page}}
                          @title='The document did not open'
                          @line='A room holds up to 16 documents.'
                        />
                      {{/if}}
                      {{#if this.tabs.length}}
                        <DocumentTabs @page={{this}} />
                      {{/if}}
                      {{#if this.presents}}
                        <PresenterBar
                          @title={{this.presentedTitle}}
                          @audience={{this.audience}}
                          @away={{this.lookingAt}}
                          @tools={{this.presenterTools}}
                          @onTools={{this.togglePresenterTools}}
                          @onPresentThis={{send this.m 'presentThis'}}
                          @onStop={{send this.m 'stopPresenting'}}
                        />
                      {{/if}}
                      {{! It is always there: a screen reader reads only a change of it. }}
                      <div role='status' data-test-meet-document-status>
                        {{~#if this.openingId~}}
                          <p class='meet-stage-message meet-doc-opening'>The document opens.</p>
                        {{~/if~}}
                      </div>
                      {{#each this.shownList key='document.id' as |shown|}}
                        <h3 class='meet-sr'>{{shown.document.title}}</h3>
                        {{#if this.looksAtPresented}}
                          {{! Only the presenter changes the presented document. }}
                          <p class='meet-stage-message'>{{this.presenterFirstName}}
                            is presenting this document. Go back to the presentation to see it.</p>
                        {{else}}
                          <MeetDocument
                            @kind={{shown.document.kind}}
                            @handle={{shown.handle}}
                            @name={{this.name}}
                            @presenting={{this.isPresented shown.document.id}}
                            @pollDraft={{this.pollDraft shown.document.id}}
                            @onPollStart={{fn this.tellPoll shown.document.id}}
                            @onShare={{this.openShareSheet}}
                          />
                        {{/if}}
                      {{else}}
                        {{#unless this.tabs.length}}
                          <div class='meet-doc-empty'>
                            {{#if this.closedDocuments.length}}
                              <h3>Closed documents</h3>
                              <p>You closed these for yourself. The other people still have them.</p>
                              <ClosedDocuments
                                @documents={{this.closedDocuments}}
                                @onOpen={{this.openClosed}}
                              />
                            {{/if}}
                            <h3>Start a document</h3>
                            <p>Each person in the meeting sees it and can change it.</p>
                            <MeetStart @onStart={{this.startDocument}} />
                          </div>
                        {{/unless}}
                      {{/each}}
                    {{/if}}
                  </div>
                  {{#if this.panelInView}}
                    {{#if this.meeting}}
                      <div class='meet-panel'>
                        <MeetingPanel
                          @meeting={{this.meeting}}
                          @user={{this.user}}
                          @name={{this.name}}
                          @tabs={{PANEL_TABS}}
                          @texts={{PANEL_TEXTS}}
                          @transcriber={{this.transcriber}}
                          @onOpenDocument={{this.openDocument}}
                          @openDisabled={{this.onStage}}
                          @onPresent={{this.present}}
                          @unfurl={{CHAT_UNFURL}}
                          @tab={{this.panelTab}}
                          @onTab={{this.setPanelTab}}
                          @handControl={{false}}
                        >
                          <:tabsEnd>
                            {{#if this.narrow}}
                              <Button
                                class='meet-panel-close'
                                @size='icon'
                                @variant='ghost'
                                aria-label='Close the panel'
                                {{on 'click' (send this.m 'closePanel')}}
                              >
                                <Icon @icon={{ICONS.chevronDown}} @size={{18}} />
                              </Button>
                            {{/if}}
                          </:tabsEnd>
                        </MeetingPanel>
                      </div>
                    {{/if}}
                  {{/if}}
                {{/if}}

                {{#if this.hasLeft}}
                  <Left
                    @title={{this.leftTitle}}
                    @people={{this.here}}
                    @documents={{this.leftDocuments}}
                    @countOf={{this.sizeOf}}
                    @unavailable={{this.unavailable}}
                    @closed={{this.roomClosed}}
                    @note={{this.leftNote}}
                    @onJoin={{send this.m 'joinAgain'}}
                    @onOpen={{this.openAgain}}
                    @onStart={{send this.m 'startRoom'}}
                  />
                {{/if}}
                {{#if this.isFull}}
                  <Trouble
                    class='meet-full'
                    role='status'
                    @icon={{ICONS.invite}}
                    @title='Four people are in this room'
                    @line='That is the most it holds.'
                  >
                    <Button @variant='outline' {{on 'click' (send this.m 'tryAgain')}}>Try again</Button>
                  </Trouble>
                {{/if}}
              </div>
            {{/if}}
          {{/if}}
        </section>
      </shell.Main>
      {{! The sheet reads the machine, and a read starts a machine that does not run. So the
          sheet shows only after the start, as the other parts of the page. }}
      {{#if this.ready}}
        <TakeOver
          @open={{this.takeOverAsked}}
          @presenter={{this.presenterName}}
          @target={{this.takeOverTarget}}
          @onConfirm={{this.confirmTakeOver}}
          @onCancel={{this.cancelTakeOver}}
        />
        <ShareSheet
          @open={{this.sheetOpen}}
          @title={{this.inviteTo}}
          @inCall={{this.inCall}}
          @when={{this.sheetWhen}}
          @link={{this.shownLink}}
          @making={{this.makingLink}}
          @copyLabel={{this.copyLabel}}
          @copied={{this.copied}}
          @copyIcon={{if this.copied ICONS.check ICONS.copy}}
          @google={{this.googleLink}}
          @outlook={{this.outlookLink}}
          @hasIcs={{this.hasIcs}}
          @canShare={{this.canShareLink}}
          @onCopy={{send this.m 'copyLink'}}
          @onIcs={{this.downloadIcs}}
          @onShare={{this.shareSystem}}
          @onClose={{this.closeShareSheet}}
        />
      {{/if}}
    </AppShell>
  </template>
}
