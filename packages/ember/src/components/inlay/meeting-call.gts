import Component from '@glimmer/component'
import { tracked } from '@glimmer/tracking'
import { isDestroying, registerDestructor } from '@ember/destroyable'
import { on } from '@ember/modifier'
import { guidFor } from '@ember/object/internals'
import { htmlSafe } from '@ember/template'
import type Owner from '@ember/owner'
import { Alert, Button, Icon, Toggle } from '@ember-joinery/ember'
import type { Meeting, MeetingRequest } from '@inlay-ts/core'
import type { CallLike, CallMediaTrack } from '../../call.ts'
import {
  callStatus,
  callTiles,
  fillText,
  initials,
  meetingTexts,
  speakerTile,
} from '../../meeting.ts'
import type { CallStatus, CallTile, MeetingDevices, MeetingTexts } from '../../meeting.ts'
import { playTrack } from '../../media.ts'
import { CAMERA, LEAVE, MICROPHONE, SCREEN, SPEAKER_VIEW } from '../../meeting-icons.ts'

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
    /** The layout at the start: `grid` (the default) or `speaker`. */
    layout?: 'grid' | 'speaker' | undefined
    /** Called after the user leaves the call. */
    onLeave?: (() => void) | undefined
    /** The texts of the host. Each text that it does not give is the default text. */
    texts?: Partial<MeetingTexts> | undefined
  }
  Element: HTMLElement
}

/** One tile, as the view shows it. */
interface TileView {
  id: string
  label: string
  /** What the tile shows: `screen`, `video` or `initials`. */
  show: 'screen' | 'video' | 'initials'
  track: CallMediaTrack | undefined
  initials: string
  local: boolean
}

const STYLE = htmlSafe(
  'display: grid; gap: 0.75rem; padding: 0.75rem; ' +
    'font-family: var(--inlay-meeting-font, inherit); ' +
    'background: var(--inlay-meeting-background, var(--background)); ' +
    'color: var(--inlay-meeting-foreground, var(--foreground)); ' +
    'border-radius: var(--inlay-meeting-radius, var(--radius))',
)

const TILE_STYLE = htmlSafe(
  'position: relative; margin: 0; overflow: hidden; aspect-ratio: 16 / 9; ' +
    'background: var(--inlay-meeting-tile, var(--muted)); border-radius: var(--inlay-meeting-radius, var(--radius))',
)

const MEDIA_STYLE = htmlSafe('width: 100%; height: 100%; object-fit: contain; display: block')

const CAPTION_STYLE = htmlSafe(
  'position: absolute; inset-inline-start: 0.75rem; bottom: 0.625rem; padding: 0.125rem 0.625rem; ' +
    'font-size: 0.875rem; background: var(--inlay-meeting-background, var(--background)); ' +
    'color: var(--inlay-meeting-foreground, var(--foreground)); ' +
    'border-radius: var(--inlay-meeting-radius, var(--radius))',
)

/** The initials of a person with no video: a circle in the accent colour of the livery. */
const INITIALS_STYLE = htmlSafe(
  'position: absolute; inset: 0; margin: auto; width: 84px; height: 84px; display: grid; ' +
    'place-items: center; border-radius: 50%; font-size: 28px; font-weight: 700; ' +
    'background: var(--inlay-meeting-accent, var(--muted-foreground)); ' +
    'color: var(--inlay-meeting-accent-foreground, var(--background))',
)

/** Two columns at most: a mesh has up to 4 people (DEC-4). */
const GRID = htmlSafe(
  'display: grid; gap: 0.75rem; ' +
    'grid-template-columns: repeat(auto-fit, minmax(max(14rem, calc(50% - 0.375rem)), 1fr))',
)
const FILL_GRID = htmlSafe(
  `${GRID.toString()}; flex: 1; min-height: 0; grid-auto-rows: minmax(0, 1fr)`,
)
const FILL_STYLE = htmlSafe(
  `${STYLE.toString()}; display: flex; flex-direction: column; height: 100%; ` +
    'box-sizing: border-box; padding: 0; gap: 1rem',
)
const FILL_TILE_STYLE = htmlSafe(`${TILE_STYLE.toString()}; aspect-ratio: auto; min-height: 0`)
const SMALL_TILES = htmlSafe(
  'display: grid; gap: 0.5rem; grid-template-columns: repeat(auto-fill, minmax(8rem, 1fr))',
)

/**
 * The call view of a meeting (WI-B2): a tile for each person, in a grid or in the speaker view,
 * the audio of each other person, and the controls: microphone, camera, screen share, layout and
 * leave. It shows a message when the call joins, reconnects or ends, and when the mesh is full
 * (more than 4 people: a later slice moves the meeting to LiveKit, DEC-4). It shows a request of
 * a host to mute the user; the server does not enforce the request yet (WI-B3).
 *
 * Each control has an icon and a label. The label is a `span` with the attribute
 * `data-inlay-meeting-control-label`, so a host can hide it and show round icon buttons.
 *
 * The view does not start the call: the app publishes the tracks of the pre-join check and calls
 * `join()`. The livery is the livery of `<MeetingPrejoin>`.
 */
export default class MeetingCall extends Component<MeetingCallSignature> {
  readonly id = guidFor(this)

  /** Changes at each change of the call or the meeting, so the getters read them again. */
  @tracked private changes = 0
  @tracked speakerView = false
  @tracked shareFailed = false
  /** The screen track that this view started. */
  #screen: MediaStreamTrack | undefined

  constructor(owner: Owner, args: MeetingCallSignature['Args']) {
    super(owner, args)
    this.speakerView = args.layout === 'speaker'
    const bump = () => this.changes++
    registerDestructor(this, args.call.subscribe(bump))
    if (args.meeting) registerDestructor(this, args.meeting.onChange(bump))
    registerDestructor(this, () => this.#screen?.stop())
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
    return tiles.map(tile => this.#view(tile))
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
    return speaker ? this.#view(speaker) : undefined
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
        return this.shareFailed ? this.texts.shareFailed : null
    }
  }

  get messageIsAlert(): boolean {
    return this.status === 'full' || (this.status === 'connected' && this.shareFailed)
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

  get layoutStyle() {
    if (this.speakerView) return SMALL_TILES
    return this.args.fill ? FILL_GRID : GRID
  }

  get rootStyle() {
    return this.args.fill ? FILL_STYLE : STYLE
  }

  get tileStyle() {
    return this.args.fill && !this.speakerView ? FILL_TILE_STYLE : TILE_STYLE
  }

  #view(tile: CallTile): TileView {
    const texts = this.texts
    const name = tile.local ? fillText(texts.you, { name: tile.name }) : tile.name
    if (tile.screen) {
      return {
        id: tile.id,
        label: fillText(texts.sharing, { name: tile.local ? name : tile.name }),
        show: 'screen',
        track: tile.screen,
        initials: initials(tile.name),
        local: tile.local,
      }
    }
    return {
      id: tile.id,
      label: name,
      show: tile.video ? 'video' : 'initials',
      track: tile.video,
      initials: initials(tile.name),
      local: tile.local,
    }
  }

  setMicrophoneMuted = (muted: boolean) => this.args.call.mute('audio', muted)
  setCameraOff = (off: boolean) => this.args.call.mute('video', off)
  setSpeakerView = (on: boolean) => (this.speakerView = on)

  setSharing = async (on: boolean) => {
    this.shareFailed = false
    if (!on) return this.#stopShare()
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
        if (this.#screen === track && !isDestroying(this)) this.#stopShare()
      })
      this.args.call.publish('screen', track)
    } catch {
      if (!isDestroying(this)) this.shareFailed = true
    }
  }

  #stopShare() {
    this.args.call.unpublish('screen')
    this.#screen?.stop()
    this.#screen = undefined
  }

  leave = () => {
    if (this.sharing) this.#stopShare()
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
            aria-label={{this.speaker.label}}
            style={{TILE_STYLE}}
          >
            {{#if this.speaker.track}}
              <video
                autoplay
                muted
                playsinline
                aria-hidden='true'
                style={{MEDIA_STYLE}}
                {{playTrack this.speaker.track}}
              ></video>
            {{else}}
              <span aria-hidden='true' style={{INITIALS_STYLE}}>{{this.speaker.initials}}</span>
            {{/if}}
            <figcaption data-test-inlay-meeting-tile-name style={{CAPTION_STYLE}}>
              {{this.speaker.label}}
            </figcaption>
          </figure>
        {{/if}}

        <div style={{this.layoutStyle}}>
          {{#each this.others key='id' as |tile|}}
            <figure
              data-test-inlay-meeting-tile
              data-show={{tile.show}}
              aria-label={{tile.label}}
              style={{this.tileStyle}}
            >
              {{#if tile.track}}
                <video
                  autoplay
                  muted
                  playsinline
                  aria-hidden='true'
                  style={{MEDIA_STYLE}}
                  {{playTrack tile.track}}
                ></video>
              {{else}}
                <span aria-hidden='true' style={{INITIALS_STYLE}}>{{tile.initials}}</span>
              {{/if}}
              <figcaption data-test-inlay-meeting-tile-name style={{CAPTION_STYLE}}>
                {{tile.label}}
              </figcaption>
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
          style='display: flex; flex-wrap: wrap; gap: 0.5rem; justify-content: center'
        >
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
            {{on 'click' this.leave}}
          >
            <Icon @icon={{LEAVE}} @size={{18}} data-test-inlay-meeting-control-icon />
            <span data-inlay-meeting-control-label>{{this.texts.leave}}</span>
          </Button>
        </div>
      {{/unless}}
    </section>
  </template>
}
