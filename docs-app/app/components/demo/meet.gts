// The meet page (meet.inlay.ember-workbench.dev): one person in each browser. "Start a room" puts
// a new room in the hash, and the link of the page is then the link to send. A person with the
// link checks the camera, then joins the call of the room on the relay.
//
// The page runs `MeetMachine` (machines/meet-page): the machine decides which screen shows, the
// mode, the panel and the state of each control. This component sends it the clicks and the
// results of the call, the relay and the browser, and does the work of each emit of the machine.
import Component from '@glimmer/component'
import { tracked } from '@glimmer/tracking'
import { isDestroying, registerDestructor } from '@ember/destroyable'
import { fn } from '@ember/helper'
import { on } from '@ember/modifier'
import type Owner from '@ember/owner'
import { service } from '@ember/service'
import {
  Alert,
  AppShell,
  Button,
  ButtonGroup,
  Empty,
  Icon,
  Input,
  Label,
  RailButton,
  RailTabs,
  ShellToolbarItems,
} from '@ember-joinery/ember'
import type { IconNode } from '@ember-joinery/ember'
import type { DocHandle } from '@dovetail-ts/crdt'
import { createDoc, openDoc } from '@inlay-ts/core'
import type { Meeting, MeetingDocument } from '@inlay-ts/core'
import { MeetingCall, MeetingPanel, MeetingPrejoin, callStatus } from '@inlay-ts/ember'
import type { MeetingDevices, PrejoinChoice } from '@inlay-ts/ember'
import { machine, send } from '@switchyard-ts/ember'
import { DEMO_MAP, hasSample, newRoomId, readHash, relayUrl, roomName } from '../../demos/room.ts'
import { paneCall } from '../../demos/call.ts'
import type { PaneCall } from '../../demos/call.ts'
import {
  Camera,
  Document,
  Link,
  MeetMachine,
  MeetingDoc,
  Microphone,
  Mode,
  MuteRequest,
  Page,
  Panel,
  Presenter,
  Screen,
} from '../../../machines/meet-page/machine.ts'
import { BoardAppPane } from './rich.gts'
import { SlidesPane, seedSlides } from './slides.gts'
import type DemoLocationService from '../../services/demo-location.ts'
import type DemoMediaService from '../../services/demo-media.ts'
import type MeetDocsService from '../../services/meet-docs.ts'
import type { RoomDoc } from '../../services/meet-docs.ts'
import '@ember-joinery/ember/tokens.css'
import '@ember-joinery/ember/themes/zinc.css'
import '@ember-joinery/ember/joinery.css'
import './demo.css'

/** A square of the icon grid of `lucide` (24 units), for the icons of the modes. */
const rect = (attrs: Record<string, number>) => ['rect', attrs] as const
const box = (x: number, y: number, width: number, height: number) =>
  rect({ x, y, width, height, rx: 1 })
const path = (d: string) => ['path', { d }] as const
const SLASH = path('M2 2l20 20')

// The rail of the iPhone Duo shows the icon of a control only. The icons have the shapes of
// `lucide`, drawn here because the docs app does not depend on it.
const MICROPHONE: IconNode = [
  path('M12 19v3'),
  path('M19 10v2a7 7 0 0 1-14 0v-2'),
  rect({ x: 9, y: 2, width: 6, height: 13, rx: 3 }),
]
const CAMERA: IconNode = [
  path('m16 13 5.2 3.5a.5.5 0 0 0 .8-.4V7.9a.5.5 0 0 0-.8-.4L16 10.5'),
  rect({ x: 2, y: 6, width: 14, height: 12, rx: 2 }),
]
const ICONS = {
  microphone: MICROPHONE,
  microphoneOff: [...MICROPHONE, SLASH],
  camera: CAMERA,
  cameraOff: [...CAMERA, SLASH],
  share: [
    rect({ x: 2, y: 3, width: 20, height: 14, rx: 2 }),
    path('M8 21h8'),
    path('M12 17v4'),
    path('m9 10 3-3 3 3'),
    path('M12 13V7'),
  ],
  link: [
    path('M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71'),
    path('M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71'),
  ],
  chat: [path('M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z')],
  leave: [
    path('M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4'),
    path('m16 17 5-5-5-5'),
    path('M21 12H9'),
  ],
} satisfies Record<string, IconNode>

// Each icon of a mode is a drawing of its layout.
const MODES: readonly { id: string; label: string; icon: IconNode }[] = [
  {
    id: 'grid',
    label: 'Grid',
    icon: [box(3, 3, 8, 8), box(13, 3, 8, 8), box(3, 13, 8, 8), box(13, 13, 8, 8)],
  },
  { id: 'stage', label: 'Stage', icon: [box(3, 3, 12, 18), box(17, 3, 4, 18)] },
  {
    id: 'workspace',
    label: 'Workspace',
    icon: [box(3, 3, 12, 18), box(17, 3, 4, 8), box(17, 13, 4, 8)],
  },
]

/** The mode in the hash of the page (`#room=<id>&mode=stage`). Without one, the grid. */
function readMode(hash: string): string {
  const mode = new URLSearchParams(hash.replace(/^#/, '')).get('mode')
  return MODES.find(({ id }) => id === mode)?.id ?? 'grid'
}

const hashOf = (room: string, mode: string): string =>
  mode === 'grid' ? `#room=${room}` : `#room=${room}&mode=${mode}`

/** The kinds of document that a person can make in the workspace, with the first content. */
const KINDS = {
  board: {
    title: 'Board',
    seed: (handle: DocHandle) => {
      createDoc(handle, 'board')
      handle.map(DEMO_MAP).set('title', 'Board')
    },
  },
  slides: { title: 'Slides', seed: seedSlides },
} as const

/** The document that the workspace shows. */
interface Shown {
  document: MeetingDocument
  handle: DocHandle
  board: boolean
}

/** What the page needs of the app shell: the room for the island while the app captures. */
interface ShellCapture {
  captureStarted: () => void
  captureStopped: () => void
}

/** The name of the meeting document of a room on the relay. */
const MEETING_DOC = 'meeting'

/** The texts of the join screen of this page. */
const JOIN_TEXTS = { prejoinTitle: 'Ready to join?' }

export default class MeetRoom extends Component {
  @service('demo-location') declare location: DemoLocationService
  @service('demo-media') declare media: DemoMediaService
  @service('meet-docs') declare docs: MeetDocsService

  readonly m = new MeetMachine()
  /** False until the machine runs. The page reads the machine only after that. */
  @tracked ready = false

  @tracked room: string | null = null
  @tracked meeting: Meeting | undefined
  @tracked shown: Shown | null = null
  @tracked current: PaneCall | null = null
  /** True when the last call ended by itself, not by the person. */
  @tracked unavailable = false
  /** Changes when a plain field of the machine changes (`people`, `presenterName`). */
  @tracked private changes = 0

  /** The id of the person in the call and in the meeting. Each browser has its own. */
  readonly user = crypto.randomUUID()

  /** The open documents of the room, by name. */
  readonly #docs = new Map<string, RoomDoc>()
  #room: string | null = null
  #load = 0
  /** What the person chose on the join screen. */
  #choice: PrejoinChoice | undefined
  #screen: MediaStreamTrack | undefined
  #shell: ShellCapture | undefined
  /** The document to open, from the panel or from the presenter. */
  #wanted: MeetingDocument | undefined
  /** The request of a host that the page shows, and the presentation that it told the machine. */
  #request: string | undefined
  #presented: string | undefined
  #stopMeeting: (() => void) | undefined
  #stopCall: (() => void) | undefined

  constructor(owner: Owner, args: object) {
    super(owner, args)
    // The machine starts after the render of the component. At its start and at each event it
    // reads its state in the guards and then changes it, and Ember permits that only out of a
    // render.
    void Promise.resolve().then(() => this.#start())
    registerDestructor(this, () => {
      window.removeEventListener('keydown', this.keydown)
      this.#leaveCall()
      this.#close()
    })
  }

  #start(): void {
    if (isDestroying(this)) return
    machine(this, this.m)
    this.#work()
    this.#read()
    registerDestructor(
      this,
      this.location.onHashChange(() => this.#read()),
    )
    // Esc is for the page, not for one element: the drawer has no focus when the tiles have it.
    window.addEventListener('keydown', this.keydown)
    this.ready = true
  }

  // ------------------------------------------------------------------ what the template reads

  get devices(): MeetingDevices | undefined {
    return this.media.devices
  }

  get mode(): string {
    if (this.m.matches(Mode.Stage)) return 'stage'
    return this.m.matches(Mode.Workspace) ? 'workspace' : 'grid'
  }

  get atHome(): boolean {
    return this.m.matches(Page.Home)
  }

  get atCheck(): boolean {
    return this.m.matches(Page.Check)
  }

  get inCall(): boolean {
    return this.m.inCall
  }

  get hasLeft(): boolean {
    return this.m.matches(Page.Left)
  }

  get isFull(): boolean {
    return this.m.matches(Page.Full)
  }

  get people(): number {
    void this.changes
    return this.m.people
  }

  get presenterName(): string | null {
    void this.changes
    return this.m.presenterName
  }

  get presentedTitle(): string {
    void this.changes
    return this.m.presentedTitle
  }

  /** A short form of the room id, for the header. */
  get roomLabel(): string {
    return this.room ? `room ${this.room.slice(0, 4)}-${this.room.slice(4, 8)}` : ''
  }

  get link(): string {
    return this.room
      ? `${this.location.href.replace(/#.*$/, '')}${hashOf(this.room, this.mode)}`
      : ''
  }

  get copyLabel(): string {
    return this.m.matches(Link.Copied) ? 'Copied' : 'Copy link'
  }

  get copyFailed(): boolean {
    return this.m.matches(Link.Failed)
  }

  /** A screen share is the large tile in each mode. The stage has a large tile always. */
  get callLayout(): 'grid' | 'speaker' {
    return this.spotlight || this.m.matches(Mode.Stage) ? 'speaker' : 'grid'
  }

  get spotlight(): boolean {
    return this.m.matches(Screen.Mine) || this.m.matches(Screen.Theirs)
  }

  get isGrid(): boolean {
    return this.m.matches(Mode.Grid)
  }

  /** The panel is a drawer in the grid, and in view beside the call in the other modes. */
  get panelInView(): boolean {
    return this.m.hasMeeting && (!this.isGrid || this.m.matches(Panel.Open))
  }

  get canOpenPanel(): boolean {
    return this.isGrid && this.m.hasMeeting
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

  get followOffered(): boolean {
    return this.m.matches(Presenter.Offered)
  }

  get following(): boolean {
    return this.m.matches(Presenter.Following)
  }

  get muteAsked(): boolean {
    return this.m.matches(MuteRequest.Asked)
  }

  get documentFailed(): boolean {
    return this.m.matches(Document.Failed)
  }

  /** The shown document as a list of zero or one item: a different document makes a new view. */
  get shownList(): Shown[] {
    return this.shown ? [this.shown] : []
  }

  /** The call as a list of zero or one item: a new call makes a new view. */
  get calls(): PaneCall[] {
    return this.current ? [this.current] : []
  }

  // ------------------------------------------------------------------ the clicks

  setMode = (value: string | undefined) => {
    if (value === 'grid') this.m.showGrid()
    else if (value === 'stage') this.m.showStage()
    else if (value === 'workspace') this.m.showWorkspace()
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
    m.join(choice.name)
  }

  toggleMicrophone = () =>
    this.microphoneMuted ? this.m.unmuteMicrophone() : this.m.muteMicrophone()

  toggleCamera = () => (this.cameraOff ? this.m.startCamera() : this.m.stopCamera())

  toggleShare = () => (this.sharing ? this.m.stopShare() : this.m.shareScreen())

  openChat = () => this.m.openPanel('chat')

  keydown = (event: KeyboardEvent) => {
    if (event.key === 'Escape') this.m.pressEscape()
  }

  /** The panel opens a document of the meeting, also while the person follows a presenter. */
  openDocument = (document: MeetingDocument) => {
    this.#wanted = document
    this.m.openDocument(document.title)
  }

  // ------------------------------------------------------------------ the work of each emit

  /** Listens to each emit of the machine. A listener runs before the state of the event changes. */
  #work(): void {
    const m = this.m
    const stops = [
      m.on(m.makeRoom, () => this.location.setHash(hashOf(newRoomId(), this.mode))),
      m.on(m.openMeeting, () => void this.#openRoom(this.#room)),
      m.on(m.joinCall, () => this.#joinCall()),
      m.on(m.leaveCall, () => this.#leaveCall()),
      m.on(m.setMicrophone, ({ muted }) => this.current?.call.mute('audio', muted === true)),
      m.on(m.setCamera, ({ off }) => this.current?.call.mute('video', off === true)),
      m.on(m.askScreen, () => void this.#askScreen()),
      m.on(m.stopScreen, () => this.#stopScreen()),
      m.on(m.saveMode, ({ mode }) => {
        if (this.room && typeof mode === 'string') this.location.setHash(hashOf(this.room, mode))
      }),
      m.on(m.createDocument, () => void this.#createDocument(m.documentKind)),
      m.on(m.loadDocument, () => void this.#loadDocument()),
      m.on(m.writeLink, () => void this.#writeLink()),
      m.on(m.openPresented, () => this.#openPresented()),
      m.on(m.resolveMuteRequest, () => {
        if (this.#request) this.meeting?.resolveRequest(this.#request)
        this.#request = undefined
      }),
      m.subscribe(() => this.changes++),
    ]
    registerDestructor(this, () => stops.forEach(stop => stop()))
  }

  /** Reads the room and the mode from the hash. A different room opens its meeting. */
  #read(): void {
    const { room } = readHash(this.location.hash)
    if (room !== this.#room) {
      this.#room = room
      this.room = room
      if (room) {
        if (this.m.matches(Page.Home)) this.m.openLink()
        this.m.roomChanged()
      }
    }
    const mode = readMode(this.location.hash)
    if (mode !== this.mode) this.setMode(mode)
  }

  /** Joins the call of the room with the tracks of the join screen. */
  #joinCall(): void {
    const choice = this.#choice
    if (!this.#room || !choice) return
    const user = { id: this.user, name: choice.name, color: '#047857' }
    const current = paneCall(
      { relay: relayUrl(this.location.search), room: roomName(this.#room) },
      user,
    )
    const { call } = current
    this.unavailable = false
    if (choice.audio) call.publish('audio', choice.audio)
    if (choice.video) call.publish('video', choice.video)
    call.mute('audio', !choice.microphone)
    call.mute('video', !choice.camera)
    this.#stopCall = call.subscribe(() => this.#callChanged(current))
    call.join()
    this.current = current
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
    if (status === 'left') {
      this.unavailable = true
      return m.leave()
    }
    if (status === 'connected' && !m.matches(Page.Connected)) m.callConnected()
    if (status === 'reconnecting' && m.matches(Page.Connected)) m.connectionDropped()
    if (!m.matches(Page.Connected) && !m.matches(Page.Reconnecting)) return
    const people = call.peers.length + 1
    for (let count = m.people; count < people; count++) m.personJoined()
    for (let count = m.people; count > people; count--) m.personLeft()
    const shared = call.remoteTracks.some(({ kind }) => kind === 'screen')
    if (shared && !m.matches(Screen.Theirs) && !m.matches(Screen.Mine)) m.shareStarted()
    if (!shared && m.matches(Screen.Theirs)) m.shareEnded()
  }

  /** Leaves the call and stops each track of this person. */
  #leaveCall(): void {
    this.#stopScreen()
    this.#stopCall?.()
    this.#stopCall = undefined
    this.current?.stop()
    this.current = null
    const choice = this.#choice
    choice?.audio?.stop()
    choice?.video?.stop()
    this.#choice = undefined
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

  async #writeLink(): Promise<void> {
    try {
      await navigator.clipboard.writeText(this.link)
      if (!isDestroying(this)) this.m.linkCopied()
    } catch {
      // The browser refused the clipboard. The link shows in a field, to copy by hand.
      if (!isDestroying(this)) this.m.copyFailed()
    }
  }

  /** Makes a document of `kind` in the meeting, and shows it. */
  async #createDocument(kind: keyof typeof KINDS): Promise<void> {
    const meeting = this.meeting
    const { title, seed } = KINDS[kind]
    // shortcut: the relay keeps 16 documents in a room, and refuses the next one. The page then
    // shows the failed state of the document.
    const id = `d-${crypto.randomUUID().slice(0, 8)}`
    const doc = meeting ? await this.#open(id) : null
    if (isDestroying(this)) return
    if (!meeting || !doc) return this.m.documentFailed()
    seed(doc.handle)
    meeting.openDocument({ id, doc: id, kind, title })
    this.shown = {
      document: { id, rank: '', doc: id, kind, title },
      handle: doc.handle,
      board: kind === 'board',
    }
    this.m.documentOpened()
  }

  async #loadDocument(): Promise<void> {
    const document = this.#wanted
    const doc = document ? await this.#open(document.doc) : null
    if (isDestroying(this)) return
    if (!document || !doc) return this.m.documentFailed()
    this.shown = { document, handle: doc.handle, board: document.kind === 'board' }
    this.m.documentOpened()
  }

  /** Opens the document that the host presents. */
  #openPresented(): void {
    const meeting = this.meeting
    const presentation = meeting?.presentation()
    const document = meeting?.documents().find(({ id }) => id === presentation?.document)
    if (document) this.openDocument(document)
  }

  /** Tells the machine a request of a host to this person, and a presentation of an other person. */
  #meetingChanged(meeting: Meeting): void {
    const m = this.m
    const request = meeting.requestsFor(this.user).findLast(({ type }) => type === 'mute')
    if (request && request.id !== this.#request && m.matches(MuteRequest.None)) {
      this.#request = request.id
      m.muteRequested()
    }
    const presentation = meeting.presentation()
    const theirs = presentation && presentation.user !== this.user ? presentation : null
    const key = theirs ? `${theirs.user}:${theirs.document}` : undefined
    if (key === this.#presented) return
    this.#presented = key
    if (!theirs) return m.presentationEnded()
    const title = meeting.documents().find(({ id }) => id === theirs.document)?.title ?? ''
    m.presentationStarted(theirs.name, title)
  }

  /** The document `name` of the room: the open one, or a new connection. */
  async #open(name: string): Promise<RoomDoc | null> {
    const open = this.#docs.get(name)
    if (open || !this.#room) return open ?? null
    const load = this.#load
    const doc = await this.docs.open(relayUrl(this.location.search), roomName(this.#room), name)
    if (load !== this.#load || isDestroying(this)) {
      doc?.stop()
      return null
    }
    if (doc) this.#docs.set(name, doc)
    return doc
  }

  /** Opens the meeting of `room`. The first person in the room writes it, and is the host. */
  async #openRoom(room: string | null): Promise<void> {
    this.#close()
    if (!room) return
    const load = this.#load
    const doc = await this.#open(MEETING_DOC)
    if (load !== this.#load || isDestroying(this)) return
    if (!doc) return this.m.meetingFailed()
    if (!hasSample(doc.handle)) {
      createDoc(doc.handle, 'meeting')
      openDoc(doc.handle, 'meeting').setup({ title: 'Meeting', tenant: 'meet', host: this.user })
    }
    const meeting = openDoc(doc.handle, 'meeting')
    this.meeting = meeting
    this.#stopMeeting = meeting.onChange(() => this.#meetingChanged(meeting))
    this.m.meetingOpened()
  }

  /** Closes each document of the room. A connection that is not open yet stops when it opens. */
  #close(): void {
    this.#load++
    this.#stopMeeting?.()
    this.#stopMeeting = undefined
    for (const doc of this.#docs.values()) doc.stop()
    this.#docs.clear()
    this.meeting = undefined
    this.shown = null
  }

  <template>
    <AppShell @name='meet' data-test-meet-shell as |shell|>
      <shell.Header class='meet-header'>
        <h1><span class='meet-mark'>Inlay</span><span class='meet-title'>Meet</span></h1>
        {{#if this.ready}}
          {{#if this.room}}
            <span class='meet-room-id'>{{this.roomLabel}}</span>
          {{/if}}
          <span class='meet-grow'></span>
          {{#if this.inCall}}
            <span class='meet-people' data-test-meet-people>
              {{this.people}}
              of 4 people
            </span>
          {{/if}}
          {{#if this.room}}
            {{! In the rail of the iPhone Duo, floating on a phone, and here in place on a desktop. }}
            <ShellToolbarItems>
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
            </ShellToolbarItems>
            <Button class='meet-copy' {{on 'click' (send this.m 'copyLink')}}>
              <Icon @icon={{ICONS.link}} @size={{20}} />
              {{this.copyLabel}}
            </Button>
          {{/if}}
        {{/if}}
      </shell.Header>
      <shell.Main class='meet-main'>
        <section class='demo-room' aria-label='Meet room'>
          {{#if this.ready}}
            {{#if this.offline}}
              <Alert role='status' data-test-meet-offline as |a|>
                <a.Description>
                  The relay did not give the meeting of this room. The call still works, but the
                  chat and the workspace are locked.
                  <Button
                    @size='sm'
                    @variant='outline'
                    {{on 'click' (send this.m 'retryMeeting')}}
                  >Retry</Button>
                </a.Description>
              </Alert>
            {{/if}}
            {{#if this.copyFailed}}
              <div class='meet-link'>
                <Label for='meet-link-by-hand'>The browser refused the clipboard. Copy the link here</Label>
                <Input id='meet-link-by-hand' readonly @value={{this.link}} />
              </div>
            {{/if}}
            {{#if this.followOffered}}
              <Alert role='status' data-test-meet-presenter as |a|>
                <a.Description>
                  {{this.presenterName}}
                  presents
                  {{this.presentedTitle}}.
                  <Button @size='sm' {{on 'click' (send this.m 'follow')}}>Follow</Button>
                </a.Description>
              </Alert>
            {{/if}}
            {{#if this.following}}
              <Alert role='status' data-test-meet-presenter as |a|>
                <a.Description>
                  You follow
                  {{this.presenterName}}.
                  <Button @size='sm' @variant='outline' {{on 'click' (send this.m 'unfollow')}}>Stop
                    follow</Button>
                </a.Description>
              </Alert>
            {{/if}}
            {{#if this.muteAsked}}
              <Alert role='alert' data-test-meet-mute-request as |a|>
                <a.Description>
                  A host asks you to mute.
                  <Button @size='sm' {{on 'click' (send this.m 'acceptMuteRequest')}}>Mute now</Button>
                  <Button
                    @size='sm'
                    @variant='outline'
                    {{on 'click' (send this.m 'dismissMuteRequest')}}
                  >Dismiss</Button>
                </a.Description>
              </Alert>
            {{/if}}
            {{#if this.shareRefused}}
              <Alert role='alert' data-test-meet-share-refused as |a|>
                <a.Description>The screen share did not start.</a.Description>
              </Alert>
            {{/if}}

            {{#if this.atHome}}
              <Empty as |e|>
                <e.Header>
                  <e.Title>No room yet</e.Title>
                  <e.Description>Start a room, then send its link to the other people.</e.Description>
                </e.Header>
                <e.Content>
                  <Button {{on 'click' (send this.m 'startRoom')}}>Start a room</Button>
                </e.Content>
              </Empty>
            {{else}}
              <div
                class='meet-layout'
                data-test-meet-layout
                data-state={{this.mode}}
                data-view={{if this.inCall this.callLayout}}
                data-spotlight={{if this.spotlight 'true'}}
              >
                {{#if this.atCheck}}
                  <div class='meet-join'>
                    {{#if this.devices}}
                      <MeetingPrejoin
                        @devices={{this.devices}}
                        @name={{this.m.name}}
                        @onJoin={{fn this.join shell}}
                        @texts={{JOIN_TEXTS}}
                      >
                        <p class='meet-note'>A meeting takes up to 4 people. Each person with the
                          link can join.</p>
                        <div class='meet-link'>
                          <Label for='meet-room-link'>Room link</Label>
                          <Input id='meet-room-link' readonly @value={{this.link}} />
                        </div>
                      </MeetingPrejoin>
                    {{else}}
                      <Alert data-test-demo-no-camera as |a|>
                        <a.Description>This browser gives no camera to this page. Open the page over
                          HTTPS.</a.Description>
                      </Alert>
                      <div class='meet-link'>
                        <Label for='meet-room-link'>Room link</Label>
                        <Input id='meet-room-link' readonly @value={{this.link}} />
                      </div>
                    {{/if}}
                  </div>
                {{/if}}

                {{#if this.inCall}}
                  {{#each this.calls as |current|}}
                    <MeetingCall
                      class='meet-call'
                      @call={{current.call}}
                      @name={{this.m.name}}
                      @nameOf={{current.nameOf}}
                      @layout={{this.callLayout}}
                    >
                      <:controls>
                        {{! In the rail of the iPhone Duo, floating on a phone, and here on a desktop. }}
                        <div class='meet-controls'>
                          <ShellToolbarItems>
                            {{#if this.hasMicrophone}}
                              <RailButton
                                @icon={{if
                                  this.microphoneMuted
                                  ICONS.microphoneOff
                                  ICONS.microphone
                                }}
                                @label='Mute microphone'
                                aria-pressed={{if this.microphoneMuted 'true' 'false'}}
                                data-test-inlay-meeting-mute
                                {{on 'click' this.toggleMicrophone}}
                              />
                            {{/if}}
                            {{#if this.hasCamera}}
                              <RailButton
                                @icon={{if this.cameraOff ICONS.cameraOff ICONS.camera}}
                                @label='Turn off camera'
                                aria-pressed={{if this.cameraOff 'true' 'false'}}
                                data-test-inlay-meeting-camera-off
                                {{on 'click' this.toggleCamera}}
                              />
                            {{/if}}
                            {{#if this.canShare}}
                              <RailButton
                                @icon={{ICONS.share}}
                                @label='Share screen'
                                aria-pressed={{if this.sharing 'true' 'false'}}
                                data-test-inlay-meeting-share
                                {{on 'click' this.toggleShare}}
                              />
                            {{/if}}
                            {{#if this.canOpenPanel}}
                              <RailButton
                                @icon={{ICONS.chat}}
                                class='meet-chat'
                                @label='Chat'
                                {{on 'click' this.openChat}}
                              />
                            {{/if}}
                            <RailButton
                              class='meet-leave'
                              @icon={{ICONS.leave}}
                              @label='Leave'
                              data-test-inlay-meeting-leave
                              {{on 'click' (send this.m 'leave')}}
                            />
                          </ShellToolbarItems>
                        </div>
                      </:controls>
                    </MeetingCall>
                  {{/each}}
                  <div class='meet-doc'>
                    <h2>Workspace</h2>
                    <ButtonGroup aria-label='New document'>
                      <Button @variant='outline' {{on 'click' (send this.m 'newBoard')}}>New board</Button>
                      <Button @variant='outline' {{on 'click' (send this.m 'newSlides')}}>New slides</Button>
                    </ButtonGroup>
                    {{#if this.documentFailed}}
                      <Alert role='alert' as |a|>
                        <a.Description>The relay did not give the document. A room has up to 16
                          documents.</a.Description>
                      </Alert>
                    {{/if}}
                    {{#each this.shownList as |shown|}}
                      <h3>{{shown.document.title}}</h3>
                      {{#if shown.board}}
                        <BoardAppPane @handle={{shown.handle}} @name={{this.m.name}} />
                      {{else}}
                        <SlidesPane @handle={{shown.handle}} @name={{this.m.name}} />
                      {{/if}}
                    {{else}}
                      <Empty as |e|>
                        <e.Header>
                          <e.Title>No document is open</e.Title>
                          <e.Description>Make a document, or open a document of the meeting from the
                            Documents tab.</e.Description>
                        </e.Header>
                      </Empty>
                    {{/each}}
                  </div>
                  {{#if this.panelInView}}
                    {{#if this.meeting}}
                      <div class='meet-panel'>
                        {{#if this.isGrid}}
                          <Button
                            class='meet-panel-close'
                            @size='sm'
                            @variant='outline'
                            {{on 'click' (send this.m 'closePanel')}}
                          >Close the panel</Button>
                        {{/if}}
                        <MeetingPanel
                          @meeting={{this.meeting}}
                          @user={{this.user}}
                          @name={{this.m.name}}
                          @onOpenDocument={{this.openDocument}}
                        />
                      </div>
                    {{/if}}
                  {{/if}}
                {{/if}}

                {{#if this.hasLeft}}
                  <Empty as |e|>
                    <e.Header>
                      {{#if this.unavailable}}
                        <e.Title>The call is not available</e.Title>
                        <e.Description>The relay gave no call to this page.</e.Description>
                      {{else}}
                        <e.Title>You left the meeting</e.Title>
                        <e.Description>The camera and the microphone are off.</e.Description>
                      {{/if}}
                    </e.Header>
                    <e.Content>
                      <ButtonGroup aria-label='Next'>
                        <Button {{on 'click' (send this.m 'joinAgain')}}>Join again</Button>
                        <Button @variant='outline' {{on 'click' (send this.m 'startRoom')}}>Start a
                          new room</Button>
                      </ButtonGroup>
                    </e.Content>
                  </Empty>
                {{/if}}
                {{#if this.isFull}}
                  <Empty as |e|>
                    <e.Header>
                      <e.Title>This meeting is full</e.Title>
                      <e.Description>A meeting takes up to 4 people now.</e.Description>
                    </e.Header>
                    <e.Content>
                      <ButtonGroup aria-label='Next'>
                        <Button {{on 'click' (send this.m 'tryAgain')}}>Try again</Button>
                        <Button @variant='outline' {{on 'click' (send this.m 'startRoom')}}>Start a
                          new room</Button>
                      </ButtonGroup>
                    </e.Content>
                  </Empty>
                {{/if}}
              </div>
            {{/if}}
          {{/if}}
        </section>
      </shell.Main>
    </AppShell>
  </template>
}
