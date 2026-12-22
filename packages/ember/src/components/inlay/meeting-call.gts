import Component from '@glimmer/component'
import { tracked } from '@glimmer/tracking'
import { isDestroying, registerDestructor } from '@ember/destroyable'
import { on } from '@ember/modifier'
import { guidFor } from '@ember/object/internals'
import { htmlSafe } from '@ember/template'
import type { SafeString } from '@ember/template'
import type Owner from '@ember/owner'
import type { TOC } from '@ember/component/template-only'
import { Alert, Badge, Button, Icon, Toggle } from '@ember-joinery/ember'
import { createTranscriber, transcriberAudio, TRANSCRIPT_LIMIT } from '@inlay-ts/core'
import type {
  AudioPlace,
  Meeting,
  MeetingRequest,
  Transcriber,
  TranscriptionConfig,
  TranscriptText,
} from '@inlay-ts/core'
import { ensureBrowserTranscriber } from '../../browser-transcriber.ts'
import type { CallLike, CallMediaTrack } from '../../call.ts'
import {
  AVATAR_COLOURS,
  callStatus,
  callTiles,
  fillText,
  initials,
  meetingTexts,
  speakerTile,
} from '../../meeting.ts'
import type {
  CallStatus,
  CallTile,
  MeetingDevices,
  MeetingTexts,
  TranscriberState,
} from '../../meeting.ts'
import { playTrack } from '../../media.ts'
import { CallMachine, Share, Transcript } from '../../call-machine.ts'
import { CAMERA, LEAVE, MICROPHONE, SCREEN, SPEAKER_VIEW } from '../../meeting-icons.ts'

/** One engine, or a list: the view uses the first engine of the list that starts. */
type Transcription = TranscriptionConfig | readonly TranscriptionConfig[]

export interface MeetingCallSignature {
  Args: {
    /** The call: `Call` of `@dovetail-ts/call`, or any `CallLike`. */
    call: CallLike
    /** The name of the user. */
    name: string
    /** The name of an other peer. Without it, the peer id. */
    nameOf?: ((peer: string) => string) | undefined
    /** The media devices, for screen share. Without `getDisplayMedia`, there is no share control. */
    devices?: MeetingDevices | undefined
    /** The meeting, for the requests of a host to the user. */
    meeting?: Meeting | undefined
    /** The id of the user in the meeting. */
    user?: string | undefined
    /**
     * True: the view takes the height of its container, and the tiles of the grid share it
     * (a room page). False (the default): each tile is 16 by 9.
     */
    fill?: boolean | undefined
    /**
     * The colour of the initials of an other person, for example the colour of the user in the
     * presence of the document. Without one, the person gets a colour of `AVATAR_COLOURS` in the
     * order of the call. The user has the accent of the livery.
     */
    colourOf?: ((id: string) => string | undefined) | undefined
    /**
     * The layout: `grid` (the default) or `speaker`. The view follows each change of it. The
     * layout control of the person wins until the next change.
     */
    layout?: 'grid' | 'speaker' | undefined
    /**
     * The marks of a tile, for example a raised hand: a symbol and its name. The id is `local`
     * for the user, else the peer id. The view shows them at the top of the tile.
     */
    marksOf?: ((id: string) => readonly MeetingCallMark[] | undefined) | undefined
    /**
     * The tile of the person who presents a document: `local` for the user, else the peer id.
     * The tile has a frame in the primary colour and the mark "Presenting" (`presentingMark`).
     */
    presenter?: string | undefined
    /** Called after the user leaves the call. */
    onLeave?: (() => void) | undefined
    /** The texts of the host. Each text that it does not give is the default text. */
    texts?: Partial<MeetingTexts> | undefined
    /**
     * The transcription of the host app (WI-B15): the engine and its options. With it, the view
     * writes the words of the user into the transcript of `@meeting` while a host has the
     * transcript on. It needs `@meeting` and `@user`. Without it, the view starts no engine.
     */
    transcription?: TranscriptionConfig | readonly TranscriptionConfig[] | undefined
    /**
     * The view calls this when the state of the transcriber of the user changes: the text that
     * the engine hears now, and a failure. Give the state to `<MeetingPanel @transcriber>`.
     */
    onTranscriber?: ((state: TranscriberState) => void) | undefined
    /** The clock, for the time of a line. `Date.now` without it. */
    now?: (() => number) | undefined
    /** Makes the id of a line. `crypto.randomUUID` without it. */
    newId?: (() => string) | undefined
  }
  Blocks: {
    /** The controls of the host, in place of the standard controls. */
    controls?: [controls: MeetingCallControls]
  }
  Element: HTMLElement
}

/** What the `controls` block gets: the state of each control, and what changes it. */
export interface MeetingCallControls {
  readonly texts: MeetingTexts
  /** False when the call has no microphone of the user. */
  readonly hasMicrophone: boolean
  readonly microphoneMuted: boolean
  readonly hasCamera: boolean
  readonly cameraOff: boolean
  /** False when the devices cannot share a screen. */
  readonly canShare: boolean
  readonly sharing: boolean
  readonly speakerView: boolean
  toggleMicrophone: () => void
  toggleCamera: () => void
  toggleShare: () => void
  toggleSpeakerView: () => void
  leave: () => void
}

/** A mark of a host on a tile. The symbol is decoration: a screen reader says the label. */
export interface MeetingCallMark {
  symbol: string
  label: string
}

/** One tile, as the view shows it. */
interface TileView {
  marks: readonly MeetingCallMark[]
  /** True for the tile of the person who presents a document. */
  presenting: boolean
  id: string
  label: string
  /** What the tile shows: `screen`, `video` or `initials`. */
  show: 'screen' | 'video' | 'initials'
  track: CallMediaTrack | undefined
  initials: string
  /** The style of the initials: the colour of the person. */
  avatar: SafeString
  /** The marks after the name in the caption, for example `host` and `muted`. */
  status: string[]
  local: boolean
  /** True for the own camera: the user sees it as a mirror does. The sent video does not change. */
  mirrored: boolean
}

const STYLE = htmlSafe(
  'display: grid; gap: var(--inlay-meeting-gap, 0.75rem); ' +
    'padding: var(--inlay-meeting-padding, 0.75rem); ' +
    'font-family: var(--inlay-meeting-font, inherit); ' +
    'background: var(--inlay-meeting-background, var(--background)); ' +
    'color: var(--inlay-meeting-foreground, var(--foreground)); ' +
    'border-radius: var(--inlay-meeting-radius, var(--radius))',
)

const TILE_STYLE = htmlSafe(
  'position: relative; margin: 0; overflow: hidden; min-width: 0; min-height: 0; ' +
    'aspect-ratio: var(--inlay-meeting-tile-ratio, 16 / 9); ' +
    'background: var(--inlay-meeting-tile-background, var(--inlay-meeting-tile, var(--muted))); ' +
    'border: var(--inlay-meeting-tile-border, 0); ' +
    'border-radius: var(--inlay-meeting-radius, var(--radius))',
)

// The video does not set the size of its tile: the tile has its own ratio, or the size of the host.
const MEDIA_STYLE = htmlSafe(
  'position: absolute; inset: 0; width: 100%; height: 100%; display: block; ' +
    'object-fit: var(--inlay-meeting-video-fit, contain)',
)

const MIRRORED_STYLE = htmlSafe(`${MEDIA_STYLE.toString()}; transform: scaleX(-1)`)

const CAPTION_STYLE = htmlSafe(
  'position: absolute; inset-inline-start: 0.75rem; bottom: 0.625rem; padding: 0.125rem 0.625rem; ' +
    'font-size: 0.875rem; background: var(--inlay-meeting-background, var(--background)); ' +
    'color: var(--inlay-meeting-foreground, var(--foreground)); ' +
    'border-radius: var(--inlay-meeting-radius, var(--radius))',
)

const MARKS_STYLE = htmlSafe(
  'position: absolute; inset-inline-end: 0.5rem; top: 0.5rem; display: flex; gap: 0.25rem',
)
const MARK_STYLE = htmlSafe(
  'display: grid; place-items: center; min-width: 2rem; height: 2rem; font-size: 1.125rem; ' +
    'background: var(--background); border-radius: var(--radius)',
)

/** The initials of a person with no video: a circle in the colour of the person. */
const AVATAR_BASE =
  'position: absolute; inset: 0; margin: auto; width: 84px; height: 84px; display: grid; ' +
  'place-items: center; border-radius: 50%; font-size: 28px; font-weight: 700'
/** The initials of the user: the accent colour of the livery. */
const INITIALS_STYLE = htmlSafe(
  `${AVATAR_BASE}; background: var(--inlay-meeting-accent, var(--muted-foreground)); ` +
    'color: var(--inlay-meeting-accent-foreground, var(--background))',
)

/** Leave is red: `--inlay-meeting-leave`, else the destructive colour of Joinery. */
const LEAVE_STYLE = htmlSafe(
  'background: var(--inlay-meeting-leave, var(--destructive)); ' +
    'color: var(--inlay-meeting-leave-foreground, var(--primary-foreground)); font-weight: 700',
)

/** The columns of a grid of `count` tiles on a wide screen: as many columns as rows, or one more. */
const columnsOf = (count: number) => Math.max(1, Math.ceil(Math.sqrt(count)))

/**
 * A grid of at most `columns` columns. A narrow view has fewer: no tile is narrower than 10rem,
 * or than the view.
 */
const gridStyle = (columns: number) =>
  htmlSafe(
    'display: grid; gap: 0.5rem; grid-auto-rows: var(--inlay-meeting-tile-rows, auto); ' +
      'grid-template-columns: repeat(auto-fit, minmax(' +
      `min(100%, max(10rem, calc((100% - ${columns - 1} * 0.5rem) / ${columns}))), 1fr))`,
  )
/** The grid of a view that fills its container: the rows share the height. */
const fillGridStyle = (columns: number) =>
  htmlSafe(
    `${gridStyle(columns).toString()}; flex: 1; min-height: 0; grid-auto-rows: minmax(0, 1fr)`,
  )
const FILL_STYLE = htmlSafe(
  `${STYLE.toString()}; display: flex; flex-direction: column; height: 100%; ` +
    'box-sizing: border-box; padding: 0; gap: 1rem',
)
const FILL_TILE_STYLE = htmlSafe(`${TILE_STYLE.toString()}; aspect-ratio: auto; min-height: 0`)
const SMALL_TILES = htmlSafe(
  'display: grid; gap: 0.5rem; grid-template-columns: ' +
    'var(--inlay-meeting-strip-columns, repeat(auto-fill, minmax(8rem, 1fr)))',
)

const TileMarks = <template>
  {{#if @marks.length}}
    <span style={{MARKS_STYLE}}>
      {{#each @marks as |mark|}}
        <span
          data-test-inlay-meeting-tile-mark
          role='img'
          aria-label={{mark.label}}
          style={{MARK_STYLE}}
        >{{mark.symbol}}</span>
      {{/each}}
    </span>
  {{/if}}
</template> satisfies TOC<{ Args: { marks: readonly MeetingCallMark[] } }>

/** The frame of the tile of the person who presents. */
const PRESENTING_FRAME = '; outline: 2px solid var(--primary); outline-offset: -2px'
const PRESENTING_TILE_STYLE = htmlSafe(`${TILE_STYLE.toString()}${PRESENTING_FRAME}`)
const PRESENTING_FILL_TILE_STYLE = htmlSafe(`${FILL_TILE_STYLE.toString()}${PRESENTING_FRAME}`)
// A host with small tiles sets `--inlay-meeting-mark-inset`, `-padding` and `-size`.
const PRESENTING_MARK_STYLE = htmlSafe(
  'position: absolute; inset-inline-start: var(--inlay-meeting-mark-inset, 0.5rem); ' +
    'top: var(--inlay-meeting-mark-inset, 0.5rem); height: auto; border: 0; ' +
    'padding: var(--inlay-meeting-mark-padding, 0.125rem 0.5rem); border-radius: 999px; ' +
    'font-size: var(--inlay-meeting-mark-size, 0.75rem); font-weight: 700; line-height: inherit',
)

/** The mark of the tile of the person who presents a document. */
const TilePresenting = <template>
  {{#if @presenting}}
    <Badge data-test-inlay-meeting-tile-presenting style={{PRESENTING_MARK_STYLE}}>{{@text}}</Badge>
  {{/if}}
</template> satisfies TOC<{ Args: { presenting: boolean; text: string } }>

/**
 * The call view of a meeting (WI-B2): a tile for each person, in a grid or in the speaker view,
 * the audio of each other person, and the controls: microphone, camera, screen share, layout and
 * leave. It shows a message when the call joins, reconnects or ends, and when the mesh is full
 * (more than 4 people: a later slice moves the meeting to LiveKit, DEC-4). It shows a request of
 * a host to mute the user; the server does not enforce the request yet (WI-B3).
 *
 * With `@transcription`, the view runs the transcriber of the host app on the microphone of the
 * user while a host has the transcript of the meeting on, the call is connected and the
 * microphone is not muted. It tells the user where the audio goes. Each final text becomes a
 * line of the transcript.
 *
 * Each control has an icon and a label. The label is a `span` with the attribute
 * `data-inlay-meeting-control-label`, so a host can hide it and show round icon buttons.
 *
 * The view does not start the call: the app publishes the tracks of the pre-join check and calls
 * `join()`. The livery is the livery of `<MeetingPrejoin>`, and these properties for a host with
 * its own layout: `--inlay-meeting-gap` and `--inlay-meeting-padding` of the view;
 * `--inlay-meeting-tile-ratio`, `--inlay-meeting-tile-background` and `--inlay-meeting-tile-border`
 * of a tile; `--inlay-meeting-tile-rows` (the `grid-auto-rows` of the grid);
 * `--inlay-meeting-strip-columns` (the columns of the small tiles of the speaker view); and
 * `--inlay-meeting-video-fit` (the `object-fit` of a video).
 */
export default class MeetingCall
  extends Component<MeetingCallSignature>
  implements MeetingCallControls
{
  readonly id = guidFor(this)

  /** Changes at each change of the call or the meeting, so the getters read them again. */
  @tracked private changes = 0
  /** The layout that the person chose with the control, and the `@layout` at that time. */
  @tracked private chosen: { speaker: boolean; under: string | undefined } | undefined
  /** The statechart of the share and of the transcript of the user (call-machine.ts). */
  readonly m = new CallMachine()
  /** Changes with each transition of the machine, so the getters re-render. */
  @tracked private machineChanges = 0
  /** The count of transitions. A plain field: the listener writes the tracked one, and reads none. */
  #transitions = 0
  /** Where the audio of the user goes while the transcriber runs, or undefined. */
  /** The screen track that this view started. */
  #screen: MediaStreamTrack | undefined
  // The state of the transcriber is in plain fields: the constructor starts the engine, and it
  // must not read a tracked field before it writes it.
  #transcriber: Transcriber | undefined
  /** The configuration and the track of the engine that runs. */
  #heardWith: { config: Transcription; track: MediaStreamTrack } | undefined
  /** The configuration of which no engine started, or of which the last engine ended. */
  #failedWith: Transcription | undefined
  /** The text that the engine hears now. It is not a line of the transcript yet. */
  #hearing: string | undefined
  /** The state that the host app has. */
  #told: TranscriberState = { hearing: undefined, failed: false }
  #call: CallLike

  constructor(owner: Owner, args: MeetingCallSignature['Args']) {
    super(owner, args)
    // The host app can take the view away in a change of the call. Then `this.args.call` is
    // undefined, so the transcriber uses the call of the constructor.
    this.#call = args.call
    const m = this.m
    m.start()
    m.subscribe(() => (this.machineChanges = ++this.#transitions))
    m.on(m.askScreen, () => void this.#askScreen())
    m.on(m.stopScreen, () => this.#stopShare())
    const bump = () => {
      this.changes++
      this.#syncTranscriber()
    }
    this.#bump = bump
    registerDestructor(this, args.call.subscribe(bump))
    registerDestructor(this, () => this.#unfollow?.())
    registerDestructor(this, () => this.#screen?.stop())
    registerDestructor(this, () => this.#stopTranscriber())
    ensureBrowserTranscriber()
    this.#syncTranscriber()
  }

  get speakerView(): boolean {
    const { layout } = this.args
    const chosen = this.chosen
    return chosen && chosen.under === layout ? chosen.speaker : layout === 'speaker'
  }

  get texts(): MeetingTexts {
    return meetingTexts(this.args.texts)
  }

  get status(): CallStatus {
    void this.changes
    return callStatus(this.args.call)
  }

  get tiles(): TileView[] {
    void this.changes
    const tiles = callTiles(this.args.call, { name: this.args.name, nameOf: this.args.nameOf })
    return tiles.map(tile => this.#view(tile, tiles))
  }

  /** The tracks of the audio of the other people. */
  get audio(): { peer: string; track: CallMediaTrack }[] {
    void this.changes
    return this.args.call.remoteTracks.flatMap(({ peer, kind, track }) =>
      kind === 'audio' ? [{ peer, track }] : [],
    )
  }

  get speaker(): TileView | undefined {
    if (!this.speakerView) return undefined
    const tiles = callTiles(this.args.call, { name: this.args.name, nameOf: this.args.nameOf })
    void this.changes
    const speaker = speakerTile(tiles)
    return speaker ? this.#view(speaker, tiles) : undefined
  }

  /** The tiles under the large tile of the speaker view, or each tile in the grid. */
  get others(): TileView[] {
    const speaker = this.speaker
    return speaker ? this.tiles.filter(tile => tile.id !== speaker.id) : this.tiles
  }

  get microphoneMuted(): boolean {
    void this.changes
    return this.args.call.muted('audio')
  }

  get cameraOff(): boolean {
    void this.changes
    return this.args.call.muted('video')
  }

  get hasMicrophone(): boolean {
    void this.changes
    return this.args.call.local('audio') !== undefined
  }

  get hasCamera(): boolean {
    void this.changes
    return this.args.call.local('video') !== undefined
  }

  /** The share did not start. */
  get shareFailed(): boolean {
    void this.machineChanges
    return this.m.matches(Share.Failed)
  }

  /** No engine writes the words of the user: none started, or the last one ended. */
  get transcriptFailed(): boolean {
    void this.machineChanges
    return this.m.matches(Transcript.Failed)
  }

  /** Where the engine sends the audio of the user, while it runs. */
  get transcribingTo(): AudioPlace | undefined {
    void this.machineChanges
    return this.m.place
  }

  get sharing(): boolean {
    void this.changes
    return this.args.call.local('screen') !== undefined
  }

  get canShare(): boolean {
    return this.args.devices?.getDisplayMedia !== undefined
  }

  get message(): string | null {
    switch (this.status) {
      case 'full':
        return this.texts.full
      case 'lobby':
      case 'joining':
        return this.texts.joining
      case 'reconnecting':
        return this.texts.reconnecting
      case 'left':
        return this.texts.left
      default:
        if (this.shareFailed) return this.texts.shareFailed
        return this.transcriptFailed ? this.texts.transcriptFailed : null
    }
  }

  get messageIsAlert(): boolean {
    const failed = this.shareFailed || this.transcriptFailed
    return this.status === 'full' || (this.status === 'connected' && failed)
  }

  /** The text that tells the user that the words go into the transcript, or undefined. */
  get transcribingText(): string | undefined {
    switch (this.transcribingTo) {
      case 'device':
        return this.texts.transcribingDevice
      case 'host':
        return this.texts.transcribingHost
      case 'third-party':
        return this.texts.transcribingThirdParty
      default:
        return undefined
    }
  }

  get ended(): boolean {
    return this.status === 'left'
  }

  /** The newest mute request of a host to the user, or undefined. */
  get muteRequest(): MeetingRequest | undefined {
    void this.changes
    const { meeting, user } = this.args
    if (!meeting || user === undefined) return undefined
    return meeting.requestsFor(user).findLast(request => request.type === 'mute')
  }

  /** The largest count of columns of the tiles. The small tiles of the speaker view are 0. */
  get columns(): number {
    return this.speakerView ? 0 : columnsOf(this.others.length)
  }

  get layoutStyle() {
    if (this.speakerView) return SMALL_TILES
    return this.args.fill ? fillGridStyle(this.columns) : gridStyle(this.columns)
  }

  get rootStyle() {
    return this.args.fill ? FILL_STYLE : STYLE
  }

  get tileStyle() {
    return this.args.fill && !this.speakerView ? FILL_TILE_STYLE : TILE_STYLE
  }

  /** The style of the tile of the person who presents: the tile with a frame. */
  get presentingTileStyle() {
    return this.args.fill && !this.speakerView ? PRESENTING_FILL_TILE_STYLE : PRESENTING_TILE_STYLE
  }

  /** The colour of the initials of `tile`: the accent for the user, else a colour of the person. */
  #avatar(tile: CallTile, tiles: readonly CallTile[]): SafeString {
    if (tile.local) return INITIALS_STYLE
    const index = tiles.filter(other => !other.local).findIndex(other => other.id === tile.id)
    const colour =
      this.args.colourOf?.(tile.id) ?? AVATAR_COLOURS[Math.max(0, index) % AVATAR_COLOURS.length]
    return htmlSafe(`${AVATAR_BASE}; background: ${colour}; color: #ffffff`)
  }

  /** `host` for a host of the meeting, and `muted` for a microphone that is off. */
  #status(tile: CallTile): string[] {
    const texts = this.texts
    const { meeting, user, call } = this.args
    const id = tile.local ? user : tile.id
    const status: string[] = []
    if (meeting && id !== undefined && meeting.roleOf(id) === 'host') status.push(texts.hostMark)
    const muted = tile.local
      ? call.local('audio') !== undefined && call.muted('audio')
      : tile.audio?.enabled === false
    if (muted) status.push(texts.mutedMark)
    return status
  }

  #view(tile: CallTile, tiles: readonly CallTile[]): TileView {
    const texts = this.texts
    const name = tile.local ? fillText(texts.you, { name: tile.name }) : tile.name
    const marks = this.args.marksOf?.(tile.id) ?? []
    const presenting = this.args.presenter === tile.id
    const avatar = this.#avatar(tile, tiles)
    const status = this.#status(tile)
    if (tile.screen) {
      return {
        marks,
        presenting,
        id: tile.id,
        label: fillText(texts.sharing, { name: tile.local ? name : tile.name }),
        show: 'screen',
        track: tile.screen,
        initials: initials(tile.name),
        avatar,
        status,
        local: tile.local,
        mirrored: false,
      }
    }
    return {
      marks,
      presenting,
      id: tile.id,
      label: name,
      show: tile.video ? 'video' : 'initials',
      track: tile.video,
      initials: initials(tile.name),
      avatar,
      status,
      local: tile.local,
      mirrored: tile.local && tile.video !== undefined,
    }
  }

  #bump: () => void = () => undefined
  #followed: Meeting | undefined
  #unfollow: (() => void) | undefined

  /** Follows the changes of the meeting. An app can give the meeting after the call shows. */
  #follow(meeting: Meeting | undefined) {
    if (meeting === this.#followed) return
    this.#unfollow?.()
    this.#followed = meeting
    this.#unfollow = meeting?.onChange(this.#bump)
  }

  /** Starts or stops the transcriber, so it runs only while the meeting can have the words. */
  #syncTranscriber() {
    if (isDestroying(this)) return
    const call = this.#call
    const { meeting, user, transcription } = this.args
    this.#follow(meeting)
    const track = call.local('audio')
    const wanted =
      transcription !== undefined &&
      user !== undefined &&
      meeting?.transcribing() === true &&
      callStatus(call) === 'connected' &&
      !call.muted('audio') &&
      track instanceof MediaStreamTrack
    // A new configuration or a new microphone needs a new engine.
    const heardWith = this.#heardWith
    const same = heardWith?.config === transcription && heardWith?.track === track
    if (this.#transcriber && !(wanted && same)) this.#stopTranscriber()
    // The next start, or an other configuration, tries the engine again.
    if (this.#failedWith && !(wanted && this.#failedWith === transcription)) {
      this.#failedWith = undefined
      if (this.m.can.transcriberStopped) this.m.transcriberStopped()
    }
    if (wanted && !this.#transcriber && !this.#failedWith) {
      this.#startTranscriber(transcription, track, 0)
    }
    this.#tellTranscriber()
  }

  /**
   * Starts engine `at` of the configuration. An engine that does not start, or that ends, gives
   * its place to the next engine. The transcript of the user failed when no engine is left.
   */
  #startTranscriber(transcription: Transcription, track: MediaStreamTrack, at: number) {
    const config = Array.isArray(transcription)
      ? transcription[at]
      : at === 0
        ? transcription
        : undefined
    if (!config) {
      this.#failedWith = transcription
      this.m.transcriberFailed()
      return
    }
    const next = () => {
      this.#stopTranscriber()
      this.#startTranscriber(transcription, track, at + 1)
      this.#tellTranscriber()
    }
    try {
      const transcriber = createTranscriber(config)
      this.#transcriber = transcriber
      this.#heardWith = { config: transcription, track }
      transcriber.start(
        track,
        text => this.#heard(transcriber, text),
        () => {
          if (this.#transcriber === transcriber) next()
        },
      )
      this.m.transcriberStarted(transcriberAudio(config))
    } catch {
      // An unknown engine, the privacy guard, or a browser with no engine.
      next()
    }
  }

  /** Gives the state of the transcriber to the host app, when it changed. */
  #tellTranscriber() {
    const state = { hearing: this.#hearing, failed: this.#failedWith !== undefined }
    if (state.hearing === this.#told.hearing && state.failed === this.#told.failed) return
    this.#told = state
    // After the render: the host app writes the state to a tracked field.
    queueMicrotask(() => this.args.onTranscriber?.(state))
  }

  #stopTranscriber() {
    const transcriber = this.#transcriber
    if (!transcriber) return
    this.#transcriber = undefined
    this.#heardWith = undefined
    this.#hearing = undefined
    if (this.m.matches(Transcript.On)) this.m.transcriberStopped()
    transcriber.stop()
  }

  /**
   * The template calls this with each argument that can start or stop the engine, so a change
   * of the host app has its effect at once. The work is after the render, because it writes
   * tracked fields.
   */
  watchTranscription = (...watched: unknown[]) => {
    void watched
    queueMicrotask(() => this.#syncTranscriber())
  }

  /** Writes a final text as lines of the transcript. A long text is more than one line. */
  #heard(from: Transcriber, heard: TranscriptText) {
    const { meeting, user, name } = this.args
    const text = heard.text.trim()
    if (from !== this.#transcriber) return
    this.#hearing = heard.final || text === '' ? undefined : text
    this.#tellTranscriber()
    if (!heard.final || text === '') return
    if (!meeting?.transcribing() || user === undefined) return
    const at = (this.args.now ?? Date.now)()
    const newId = this.args.newId ?? (() => crypto.randomUUID())
    for (let start = 0; start < text.length; start += TRANSCRIPT_LIMIT) {
      const part = text.slice(start, start + TRANSCRIPT_LIMIT)
      if (part.trim() !== '') meeting.addLine({ id: newId(), user, name, text: part, at })
    }
  }

  setMicrophoneMuted = (muted: boolean) => this.args.call.mute('audio', muted)
  setCameraOff = (off: boolean) => this.args.call.mute('video', off)
  setSpeakerView = (on: boolean) => (this.chosen = { speaker: on, under: this.args.layout })

  toggleMicrophone = () => this.setMicrophoneMuted(!this.microphoneMuted)
  toggleCamera = () => this.setCameraOff(!this.cameraOff)
  toggleShare = () => void this.setSharing(!this.sharing)
  toggleSpeakerView = () => this.setSpeakerView(!this.speakerView)

  setSharing = (on: boolean) => {
    const m = this.m
    if (!on) {
      if (m.can.stopShare) m.stopShare()
      return
    }
    if (this.args.devices?.getDisplayMedia && m.can.shareScreen) m.shareScreen()
  }

  /** The work of `askScreen`: the browser asks the user which screen to share. */
  async #askScreen(): Promise<void> {
    const devices = this.args.devices
    if (!devices?.getDisplayMedia) return
    try {
      const stream = await devices.getDisplayMedia({ video: true, audio: false })
      const track = stream.getVideoTracks()[0]
      if (isDestroying(this)) return track?.stop()
      if (!track) throw new Error('The screen gave no video track.')
      this.#screen = track
      // The browser ends the track when the person stops the share in its own bar.
      track.addEventListener('ended', () => {
        if (this.#screen === track && !isDestroying(this)) this.m.screenEnded()
      })
      this.args.call.publish('screen', track)
      this.m.screenGranted()
    } catch {
      if (!isDestroying(this)) this.m.screenRefused()
    }
  }

  #stopShare() {
    this.args.call.unpublish('screen')
    this.#screen?.stop()
    this.#screen = undefined
  }

  leave = () => {
    if (this.m.can.stopShare) this.m.stopShare()
    this.args.call.leave()
    this.args.onLeave?.()
  }

  acceptMuteRequest = () => {
    const request = this.muteRequest
    this.args.call.mute('audio', true)
    if (request) this.args.meeting?.resolveRequest(request.id)
  }

  dismissMuteRequest = () => {
    const request = this.muteRequest
    if (request) this.args.meeting?.resolveRequest(request.id)
  }

  <template>
    <section
      data-test-inlay-meeting-call
      data-state={{this.status}}
      aria-label={{this.texts.people}}
      style={{this.rootStyle}}
      ...attributes
    >
      {{#if this.message}}
        {{#if this.messageIsAlert}}
          <Alert role='alert' data-test-inlay-meeting-message as |a|>
            <a.Description>{{this.message}}</a.Description>
          </Alert>
        {{else}}
          <p data-test-inlay-meeting-message role='status' style='margin: 0'>{{this.message}}</p>
        {{/if}}
      {{/if}}

      {{this.watchTranscription @transcription @user @meeting}}
      {{#if this.transcribingText}}
        <p data-test-inlay-meeting-transcribing role='status' style='margin: 0'>
          {{this.transcribingText}}
        </p>
      {{/if}}

      {{#if this.muteRequest}}
        <Alert role='alert' data-test-inlay-meeting-mute-request as |a|>
          <a.Description>
            <span data-test-inlay-meeting-mute-request-text>{{this.texts.muteRequest}}</span>
            <span style='display: flex; gap: 0.5rem; margin-top: 0.5rem'>
              <Button
                @size='sm'
                data-test-inlay-meeting-mute-request-accept
                {{on 'click' this.acceptMuteRequest}}
              >{{this.texts.muteNow}}</Button>
              <Button
                @size='sm'
                @variant='outline'
                data-test-inlay-meeting-mute-request-dismiss
                {{on 'click' this.dismissMuteRequest}}
              >{{this.texts.dismiss}}</Button>
            </span>
          </a.Description>
        </Alert>
      {{/if}}

      {{#unless this.ended}}
        {{#if this.speaker}}
          <figure
            data-test-inlay-meeting-tile
            data-test-inlay-meeting-speaker
            data-show={{this.speaker.show}}
            data-mirrored={{if this.speaker.mirrored 'true'}}
            data-presenting={{if this.speaker.presenting 'true'}}
            aria-label={{this.speaker.label}}
            style={{if this.speaker.presenting PRESENTING_TILE_STYLE TILE_STYLE}}
          >
            {{#if this.speaker.track}}
              <video
                autoplay
                muted
                playsinline
                aria-hidden='true'
                style={{if this.speaker.mirrored MIRRORED_STYLE MEDIA_STYLE}}
                {{playTrack this.speaker.track}}
              ></video>
            {{else}}
              <span
                data-test-inlay-meeting-tile-initials
                aria-hidden='true'
                style={{this.speaker.avatar}}
              >{{this.speaker.initials}}</span>
            {{/if}}
            <figcaption data-test-inlay-meeting-tile-caption style={{CAPTION_STYLE}}>
              <span data-test-inlay-meeting-tile-name>{{this.speaker.label}}</span>
              {{#each this.speaker.status as |mark|}}<span> · {{mark}}</span>{{/each}}
            </figcaption>
            <TileMarks @marks={{this.speaker.marks}} />
            <TilePresenting
              @presenting={{this.speaker.presenting}}
              @text={{this.texts.presentingMark}}
            />
          </figure>
        {{/if}}

        <div data-test-inlay-meeting-tiles data-columns={{this.columns}} style={{this.layoutStyle}}>
          {{#each this.others key='id' as |tile|}}
            <figure
              data-test-inlay-meeting-tile
              data-show={{tile.show}}
              data-mirrored={{if tile.mirrored 'true'}}
              data-presenting={{if tile.presenting 'true'}}
              aria-label={{tile.label}}
              style={{if tile.presenting this.presentingTileStyle this.tileStyle}}
            >
              {{#if tile.track}}
                <video
                  autoplay
                  muted
                  playsinline
                  aria-hidden='true'
                  style={{if tile.mirrored MIRRORED_STYLE MEDIA_STYLE}}
                  {{playTrack tile.track}}
                ></video>
              {{else}}
                <span
                  data-test-inlay-meeting-tile-initials
                  aria-hidden='true'
                  style={{tile.avatar}}
                >{{tile.initials}}</span>
              {{/if}}
              <figcaption data-test-inlay-meeting-tile-caption style={{CAPTION_STYLE}}>
                <span data-test-inlay-meeting-tile-name>{{tile.label}}</span>
                {{#each tile.status as |mark|}}<span> · {{mark}}</span>{{/each}}
              </figcaption>
              <TileMarks @marks={{tile.marks}} />
              <TilePresenting @presenting={{tile.presenting}} @text={{this.texts.presentingMark}} />
            </figure>
          {{/each}}
        </div>

        {{#each this.audio key='peer' as |sound|}}
          <audio
            data-test-inlay-meeting-audio
            data-peer={{sound.peer}}
            autoplay
            {{playTrack sound.track}}
          ></audio>
        {{/each}}

        <div
          role='group'
          aria-label={{this.texts.controls}}
          data-test-inlay-meeting-controls
          style='display: flex; flex-wrap: wrap; gap: 0.5rem; justify-content: center'
        >
          {{#if (has-block 'controls')}}
            {{yield this to='controls'}}
          {{else}}
            {{#if this.hasMicrophone}}
              <Toggle
                @variant='outline'
                @pressed={{this.microphoneMuted}}
                @onPressedChange={{this.setMicrophoneMuted}}
                data-test-inlay-meeting-control
                data-test-inlay-meeting-mute
              >
                <Icon @icon={{MICROPHONE}} @size={{18}} data-test-inlay-meeting-control-icon />
                <span data-inlay-meeting-control-label>{{this.texts.mute}}</span>
              </Toggle>
            {{/if}}
            {{#if this.hasCamera}}
              <Toggle
                @variant='outline'
                @pressed={{this.cameraOff}}
                @onPressedChange={{this.setCameraOff}}
                data-test-inlay-meeting-control
                data-test-inlay-meeting-camera-off
              >
                <Icon @icon={{CAMERA}} @size={{18}} data-test-inlay-meeting-control-icon />
                <span data-inlay-meeting-control-label>{{this.texts.cameraOff}}</span>
              </Toggle>
            {{/if}}
            {{#if this.canShare}}
              <Toggle
                @variant='outline'
                @pressed={{this.sharing}}
                @onPressedChange={{this.setSharing}}
                data-test-inlay-meeting-control
                data-test-inlay-meeting-share
              >
                <Icon @icon={{SCREEN}} @size={{18}} data-test-inlay-meeting-control-icon />
                <span data-inlay-meeting-control-label>{{this.texts.share}}</span>
              </Toggle>
            {{/if}}
            <Toggle
              @variant='outline'
              @pressed={{this.speakerView}}
              @onPressedChange={{this.setSpeakerView}}
              data-test-inlay-meeting-control
              data-test-inlay-meeting-layout
            >
              <Icon @icon={{SPEAKER_VIEW}} @size={{18}} data-test-inlay-meeting-control-icon />
              <span data-inlay-meeting-control-label>{{this.texts.speakerView}}</span>
            </Toggle>
            <Button
              data-test-inlay-meeting-control
              data-test-inlay-meeting-leave
              style={{LEAVE_STYLE}}
              {{on 'click' this.leave}}
            >
              <Icon @icon={{LEAVE}} @size={{18}} data-test-inlay-meeting-control-icon />
              <span data-inlay-meeting-control-label>{{this.texts.leave}}</span>
            </Button>
          {{/if}}
        </div>
      {{/unless}}
    </section>
  </template>
}
