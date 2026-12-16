// The meet page (meet.inlay.ember-workbench.dev): one person in each browser. "Start a room" puts
// a new room in the hash, and the link of the page is then the link to send. A person with the
// link checks the camera, then joins the call of the room on the relay.
//
// The page has three modes, and the hash keeps the mode of the person: `grid` (the call),
// `stage` (the call and the meeting panel) and `workspace` (a document of the meeting, with the
// call and the panel in a column). The meeting and its documents are documents of the room.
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
  Input,
  Label,
  RailTabs,
  ShellToolbarItems,
} from '@ember-joinery/ember'
import type { IconNode } from '@ember-joinery/ember'
import type { DocHandle } from '@dovetail-ts/crdt'
import { createDoc, openDoc } from '@inlay-ts/core'
import type { Meeting, MeetingDocument } from '@inlay-ts/core'
import { MeetingPanel } from '@inlay-ts/ember'
import { DEMO_MAP, hasSample, newRoomId, readHash, relayUrl, roomName } from '../../demos/room.ts'
import type { CallPlace } from '../../demos/call.ts'
import DemoMeetingCall from './meeting-call.gts'
import { BoardAppPane } from './rich.gts'
import { SlidesPane, seedSlides } from './slides.gts'
import type DemoLocationService from '../../services/demo-location.ts'
import type MeetDocsService from '../../services/meet-docs.ts'
import type { RoomDoc } from '../../services/meet-docs.ts'
import '@ember-joinery/ember/tokens.css'
import '@ember-joinery/ember/themes/zinc.css'
import '@ember-joinery/ember/joinery.css'
import './demo.css'

/** A square of the icon grid of `lucide` (24 units), for the icons of the modes. */
const box = (x: number, y: number, width: number, height: number) =>
  ['rect', { x, y, width, height, rx: 1 }] as const

// The rail of the iPhone Duo shows the icon of a tab only. Each icon is a drawing of its layout.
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
type Mode = (typeof MODES)[number]['id']

/** The mode in the hash of the page (`#room=<id>&mode=stage`). Without one, the grid. */
function readMode(hash: string): Mode {
  const mode = new URLSearchParams(hash.replace(/^#/, '')).get('mode')
  return MODES.find(({ id }) => id === mode)?.id ?? 'grid'
}

/** The kinds of document that a person can make in the workspace, with the first content. */
const KINDS = [
  {
    kind: 'board',
    title: 'Board',
    seed: (handle: DocHandle) => {
      createDoc(handle, 'board')
      handle.map(DEMO_MAP).set('title', 'Board')
    },
  },
  { kind: 'slides', title: 'Slides', seed: seedSlides },
] as const
type NewKind = (typeof KINDS)[number]

/** The document that the workspace shows. */
interface Shown {
  document: MeetingDocument
  handle: DocHandle
  board: boolean
}

/** The name of the meeting document of a room on the relay. */
const MEETING_DOC = 'meeting'

export default class MeetRoom extends Component {
  @service('demo-location') declare location: DemoLocationService
  @service('meet-docs') declare docs: MeetDocsService

  @tracked room: string | null = null
  @tracked mode: Mode = 'grid'
  @tracked copied = false
  @tracked meeting: Meeting | undefined
  /** True when the relay did not give the meeting of the room. The call can still connect. */
  @tracked offline = false
  @tracked shown: Shown | null = null
  /** The name of the person, from the camera check. */
  @tracked name = 'Guest'

  /** The id of the person in the call and in the meeting. Each browser has its own. */
  readonly user = crypto.randomUUID()

  /** The open documents of the room, by name. */
  readonly #docs = new Map<string, RoomDoc>()
  #room: string | null = null
  #load = 0

  constructor(owner: Owner, args: object) {
    super(owner, args)
    this.#read()
    const stop = this.location.onHashChange(() => this.#read())
    registerDestructor(this, () => {
      stop()
      this.#close()
    })
  }

  /** The room as a list of zero or one item: a different room makes a new call. */
  get rooms(): string[] {
    return this.room ? [this.room] : []
  }

  /** The shown document as a list of zero or one item: a different document makes a new view. */
  get shownList(): Shown[] {
    return this.shown ? [this.shown] : []
  }

  /**
   * The layout of the call view when the person joins.
   * shortcut: the call view reads it only at the start, so a later change of mode keeps the
   * layout. Upgrade when `MeetingCall` takes the layout as a live argument.
   */
  get callLayout(): 'grid' | 'speaker' {
    return this.mode === 'grid' ? 'grid' : 'speaker'
  }

  linkOf = (room: string): string =>
    `${this.location.href.replace(/#.*$/, '')}${this.#hash(room, this.mode)}`

  place = (): CallPlace =>
    this.room ? { relay: relayUrl(this.location.search), room: roomName(this.room) } : null

  start = () => {
    this.location.setHash(this.#hash(newRoomId(), this.mode))
  }

  /** The toggle group gives no value when a person presses the pressed mode: the mode stays. */
  setMode = (value: string | undefined) => {
    const mode = MODES.find(({ id }) => id === value)?.id
    if (this.room && mode) this.location.setHash(this.#hash(this.room, mode))
  }

  /** The shell gives the controls room for the larger island while the camera or the microphone is on. */
  joined = (captureStarted: () => void, name: string, captures: boolean) => {
    this.name = name
    if (captures) captureStarted()
  }

  copy = async () => {
    if (!this.room) return
    try {
      await navigator.clipboard.writeText(this.linkOf(this.room))
      this.copied = true
    } catch {
      // The browser refused the clipboard. The link stays in the field, to copy by hand.
      this.copied = false
    }
  }

  /** Shows a document of the meeting in the workspace. The panel calls it, also in follow mode. */
  openDocument = async (document: MeetingDocument) => {
    const doc = await this.#open(document.doc)
    if (doc) this.shown = { document, handle: doc.handle, board: document.kind === 'board' }
  }

  /** Makes a document of `kind` in the meeting, and shows it. */
  newDocument = async ({ kind, title, seed }: NewKind) => {
    const meeting = this.meeting
    if (!meeting) return
    // shortcut: the relay keeps 16 documents in a room, and refuses the next one. Show a
    // message when a room needs more.
    const id = `d-${crypto.randomUUID().slice(0, 8)}`
    const doc = await this.#open(id)
    if (!doc) return
    seed(doc.handle)
    meeting.openDocument({ id, doc: id, kind, title })
    this.shown = {
      document: { id, rank: '', doc: id, kind, title },
      handle: doc.handle,
      board: kind === 'board',
    }
  }

  #hash(room: string, mode: Mode): string {
    return mode === 'grid' ? `#room=${room}` : `#room=${room}&mode=${mode}`
  }

  /** Reads the room and the mode from the hash. A different room opens its meeting. */
  #read(): void {
    const { room } = readHash(this.location.hash)
    this.mode = readMode(this.location.hash)
    this.copied = false
    // The comparison uses a plain field: the constructor must not read `room` before it sets it.
    if (room !== this.#room) {
      this.#room = room
      this.room = room
      void this.#openRoom(room)
    }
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
    if (!doc) {
      this.offline = true
      return
    }
    if (!hasSample(doc.handle)) {
      createDoc(doc.handle, 'meeting')
      openDoc(doc.handle, 'meeting').setup({ title: 'Meeting', tenant: 'meet', host: this.user })
    }
    this.meeting = openDoc(doc.handle, 'meeting')
  }

  /** Closes each document of the room. A connection that is not open yet stops when it opens. */
  #close(): void {
    this.#load++
    for (const doc of this.#docs.values()) doc.stop()
    this.#docs.clear()
    this.meeting = undefined
    this.shown = null
    this.offline = false
  }

  <template>
    <AppShell @name='meet' data-test-meet-shell as |shell|>
      <shell.Header class='meet-header'><h1>Inlay Meet</h1></shell.Header>
      <shell.Main class='meet-main'>
        <section class='demo-room' aria-label='Meet room'>
          {{#each this.rooms as |room|}}
            <div class='demo-room-controls'>
              <div class='demo-room-link'>
                <Label for='meet-room-link'>Room link</Label>
                <Input id='meet-room-link' readonly @value={{this.linkOf room}} />
              </div>
              <Button @variant='outline' {{on 'click' this.copy}}>
                {{if this.copied 'Copied' 'Copy link'}}
              </Button>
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
            </div>
            {{#if this.offline}}
              <Alert role='status' data-test-meet-offline as |a|>
                <a.Description>The relay did not give the meeting of this room. The call can still
                  connect, but the page has no chat and no documents.</a.Description>
              </Alert>
            {{/if}}
            <div class='meet-layout' data-test-meet-layout data-state={{this.mode}}>
              <div class='meet-doc'>
                <h2>Workspace</h2>
                {{#if this.meeting}}
                  <ButtonGroup aria-label='New document'>
                    {{#each KINDS as |kind|}}
                      <Button @variant='outline' {{on 'click' (fn this.newDocument kind)}}>
                        New
                        {{kind.kind}}
                      </Button>
                    {{/each}}
                  </ButtonGroup>
                {{/if}}
                {{#each this.shownList as |shown|}}
                  <h3>{{shown.document.title}}</h3>
                  {{#if shown.board}}
                    <BoardAppPane @handle={{shown.handle}} @name={{this.name}} />
                  {{else}}
                    <SlidesPane @handle={{shown.handle}} @name={{this.name}} />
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
              <div class='meet-call'>
                <DemoMeetingCall
                  @name='Guest'
                  @user={{this.user}}
                  @place={{this.place}}
                  @solo={{true}}
                  @meeting={{this.meeting}}
                  @layout={{this.callLayout}}
                  @onJoined={{fn this.joined shell.captureStarted}}
                  @onLeft={{shell.captureStopped}}
                />
              </div>
              {{#if this.meeting}}
                <div class='meet-panel'>
                  <MeetingPanel
                    @meeting={{this.meeting}}
                    @user={{this.user}}
                    @name={{this.name}}
                    @onOpenDocument={{this.openDocument}}
                  />
                </div>
              {{/if}}
            </div>
          {{else}}
            <Empty as |e|>
              <e.Header>
                <e.Title>No room yet</e.Title>
                <e.Description>Start a room, then send its link to the other people.</e.Description>
              </e.Header>
              <e.Content>
                <Button {{on 'click' this.start}}>Start a room</Button>
              </e.Content>
            </Empty>
          {{/each}}
        </section>
      </shell.Main>
    </AppShell>
  </template>
}
