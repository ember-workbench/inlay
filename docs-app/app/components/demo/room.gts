// The shell of each demo page (work item I14): "Start a room", the link of the room, the engine
// and a note. It makes the two documents of the two panes and links them: through the demo relay
// when the page has a room, or in the page. Its block renders each pane of the kind.
import Component from '@glimmer/component'
import { tracked } from '@glimmer/tracking'
import { isDestroying, registerDestructor } from '@ember/destroyable'
import { on } from '@ember/modifier'
import type Owner from '@ember/owner'
import { service } from '@ember/service'
import type RouterService from '@ember/routing/router-service'
import { Alert, Button, Icon, Input, Label, NativeSelect } from '@ember-joinery/ember'
import type { DocHandle } from '@dovetail-ts/crdt'
import {
  ENGINES,
  connectRoom,
  createHandle,
  hasSample,
  PaneHandles,
  linkInPage,
  newRoomId,
  readHash,
  relayUrl,
  roomName,
  whenSample,
  writeHash,
} from '../../demos/room.ts'
import type { CallPlace } from '../../demos/call.ts'
import type { DemoDoc, EngineName, PaneLink } from '../../demos/room.ts'
import { COLLAPSE, EXPAND } from './icons.ts'
import type DemoLocationService from '../../services/demo-location.ts'
import '@ember-joinery/ember/tokens.css'
import '@ember-joinery/ember/themes/zinc.css'
import '@ember-joinery/ember/joinery.css'
import './demo.css'

type Mode = 'page' | 'connecting' | 'relay' | 'fallback' | 'unsynced'

const NOTES: Record<Mode, string> = {
  page: 'The two panes sync in this page. Start a room to open it in a second browser.',
  connecting: 'Connecting to the demo relay…',
  relay: 'The room is on the demo relay. Send the link to a second person.',
  fallback: 'The demo relay cannot be reached. The two panes sync in this page only.',
  unsynced: 'The demo relay did not send the room in time. The two panes sync in this page only.',
}

/** The people of the two panes. In a room, the relay gives each connection its own user id. */
const PEOPLE = [
  { id: 'ana', name: 'Ana', color: '#1d4ed8' },
  { id: 'ben', name: 'Ben', color: '#b91c1c' },
]

/** Writes the person of each pane into its document. */
function introduce(handles: readonly DocHandle[]): void {
  PEOPLE.forEach((user, index) => {
    const awareness = handles[index]?.awareness
    awareness?.setLocalStateField('user', user)
    // The relay replaces the id of `user`. A poll keeps the vote and the creator with this one.
    awareness?.setLocalStateField('person', `${user.id}-${crypto.randomUUID()}`)
  })
}

export interface DemoRoomSignature {
  Args: {
    /** The document: a kind, or `docs`. Its name on the relay starts with it. */
    kind: DemoDoc
    /** Writes the sample document. The room calls it once, on an empty document. */
    seed: (handle: DocHandle) => void
    /** The engines that the kind can use. The first one is the default. */
    engines?: readonly EngineName[]
    /** Connects the two panes to the relay. The default is `connectRoom`. */
    connect?: typeof connectRoom
    /** How long the second pane waits for the document from the relay, in ms. */
    syncTimeout?: number
    /**
     * True: the panes sync in the page only. The room shows no controls and no note, and it does
     * not read the hash. The live demo of the landing page uses it.
     */
    inPageOnly?: boolean
  }
  /** The block renders one pane: the document of the pane, and the name of its person. */
  Blocks: { default: [handle: DocHandle, name: string, place: () => CallPlace] }
}

export default class DemoRoom extends Component<DemoRoomSignature> {
  @service('demo-location') declare location: DemoLocationService
  @service declare router: RouterService

  /** A demo in a frame of the landing page (the embed route) syncs in the page only. */
  get inPageOnly(): boolean {
    return this.args.inPageOnly === true || this.router.currentRouteName === 'embed'
  }

  @tracked mode: Mode = 'connecting'
  @tracked room: string | null = null
  @tracked engine: EngineName = 'yjs'
  @tracked panes: { left: DocHandle; right: DocHandle } | null = null

  /** Where a call of the room goes now: the relay room, or null for the page. */
  callPlace = (): CallPlace =>
    this.mode === 'relay' && this.room
      ? { relay: relayUrl(this.location.search), room: roomName(this.room) }
      : null

  /** The panes as a list of zero or one item, for the `each` of the template. */
  get paneSets(): { left: DocHandle; right: DocHandle }[] {
    return this.panes ? [this.panes] : []
  }
  @tracked copied = false
  /** True: the room fills the screen, so each window has room for its app. */
  @tracked expanded = false
  #link: PaneLink | null = null
  readonly #handles = new PaneHandles()
  #load = 0

  constructor(owner: Owner, args: DemoRoomSignature['Args']) {
    super(owner, args)
    void this.#open()
    const stop = this.inPageOnly ? () => {} : this.location.onHashChange(() => void this.#open())
    registerDestructor(this, () => {
      stop()
      this.#link?.stop()
      this.#handles.replace()
    })
  }

  get engines(): readonly EngineName[] {
    return this.args.engines ?? ENGINES
  }

  get note(): string {
    return NOTES[this.mode]
  }

  get link(): string {
    if (!this.room) return ''
    return this.location.href.replace(/#.*$/, '') + writeHash(this.room, this.engine)
  }

  start = () => {
    this.location.setHash(writeHash(newRoomId(), this.engine))
  }

  chooseEngine = (engine: string) => {
    const chosen = this.engines.find(name => name === engine)
    if (chosen) this.location.setHash(writeHash(this.room, chosen))
  }

  /** The Share button of an app window: it starts a room, or copies the link of the room. */
  share = () => {
    if (this.room) void this.copy()
    else this.start()
  }

  toggleExpanded = () => {
    this.expanded = !this.expanded
  }

  /** Escape leaves the full screen. */
  keydown = (event: KeyboardEvent) => {
    if (event.key === 'Escape' && this.expanded) this.expanded = false
  }

  copy = async () => {
    try {
      await navigator.clipboard.writeText(this.link)
      this.copied = true
    } catch {
      // The browser refused the clipboard. The link stays in the field, to copy by hand.
      this.copied = false
    }
  }

  /** Takes the documents of before off the page, and reads the room and the engine of the hash. */
  #reset(): string | null {
    this.#link?.stop()
    this.#link = null
    this.panes = null
    this.#handles.replace()
    this.copied = false
    const { room, engine } = this.inPageOnly
      ? { room: null, engine: null }
      : readHash(this.location.hash)
    this.room = room
    this.engine = engine && this.engines.includes(engine) ? engine : (this.engines[0] ?? 'yjs')
    this.mode = room ? 'connecting' : 'page'
    return room
  }

  /** Connects the two documents through the relay. Null when it cannot be reached. */
  #connect(room: string, left: DocHandle, right: DocHandle): Promise<PaneLink | null> {
    return (this.args.connect ?? connectRoom)(
      relayUrl(this.location.search),
      roomName(room),
      `${this.args.kind}-${this.engine}`,
      left,
      right,
    )
  }

  async #open(): Promise<void> {
    const load = ++this.#load
    const room = this.#reset()
    const left = await createHandle(this.engine)
    const right = await createHandle(this.engine)
    introduce([left, right])
    const stale = () => load !== this.#load || isDestroying(this)
    /** A newer open or the destructor won: this open stops what it started. */
    const drop = (started: PaneLink | null) => {
      started?.stop()
      left.destroy()
      right.destroy()
    }
    if (stale()) return drop(null)

    let link = room ? await this.#connect(room, left, right) : null
    if (stale()) return drop(link)
    let mode: Mode = room ? 'fallback' : 'page'
    // The first person in the room writes the sample. A second person gets it from the relay.
    if (!hasSample(left)) this.args.seed(left)
    if (link) {
      const synced = await whenSample(right, this.args.syncTimeout)
      if (stale()) return drop(link)
      mode = synced ? 'relay' : 'unsynced'
    }
    // A pane opens its document only after the sample is there. Without it, use the page.
    if (mode === 'unsynced') {
      link?.stop()
      link = null
    }
    this.mode = mode
    this.#link = link ?? linkInPage(left, right)
    this.#handles.replace([left, right])
    this.panes = { left, right }
  }

  <template>
    <section
      class='demo-room {{if this.expanded "demo-room-expanded"}}'
      aria-label='Demo room'
      data-mode={{this.mode}}
      data-expanded={{if this.expanded 'true' 'false'}}
      {{on 'keydown' this.keydown}}
      {{on 'demo-share' this.share}}
    >
      {{#unless this.inPageOnly}}
        <div class='demo-room-controls'>
          <Button {{on 'click' this.start}}>Start a room</Button>
          <Button
            class='demo-room-expand'
            @variant='outline'
            aria-pressed={{if this.expanded 'true' 'false'}}
            {{on 'click' this.toggleExpanded}}
          >
            <Icon @icon={{if this.expanded COLLAPSE EXPAND}} @size={{16}} />
            Full screen
          </Button>
          {{#if this.room}}
            <div class='demo-room-link'>
              <Label for='demo-room-link'>Room link</Label>
              <Input id='demo-room-link' readonly @value={{this.link}} />
              <Button @variant='outline' {{on 'click' this.copy}}>
                {{if this.copied 'Copied' 'Copy link'}}
              </Button>
            </div>
          {{/if}}
          {{#if (isMany this.engines)}}
            <div class='demo-room-engine'>
              <Label for='demo-room-engine'>Engine</Label>
              <NativeSelect
                id='demo-room-engine'
                @value={{this.engine}}
                @onValueChange={{this.chooseEngine}}
                as |s|
              >
                {{#each this.engines as |name|}}
                  <s.Option @value={{name}}>{{name}}</s.Option>
                {{/each}}
              </NativeSelect>
            </div>
          {{/if}}
        </div>
        <Alert role='status' data-test-demo-note as |a|>
          <a.Description>{{this.note}}</a.Description>
        </Alert>
      {{/unless}}
      {{! An item of each keeps its own panes while it goes away: a pane can read its document then. }}
      {{#each this.paneSets as |panes|}}
        <div class='demo-room-panes' data-test-demo-panes>
          <div role='group' aria-label='Pane of Ana'>
            <h3 id='demo-pane-Ana' class='demo-pane-name'>Ana</h3>
            {{yield panes.left 'Ana' this.callPlace}}
          </div>
          <div role='group' aria-label='Pane of Ben'>
            <h3 id='demo-pane-Ben' class='demo-pane-name'>Ben</h3>
            {{yield panes.right 'Ben' this.callPlace}}
          </div>
        </div>
      {{/each}}
    </section>
  </template>
}

function isMany(list: readonly unknown[]): boolean {
  return list.length > 1
}
