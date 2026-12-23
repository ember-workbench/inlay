import Component from '@glimmer/component'
import { tracked } from '@glimmer/tracking'
import { isDestroying, registerDestructor } from '@ember/destroyable'
import { on } from '@ember/modifier'
import { guidFor } from '@ember/object/internals'
import { htmlSafe } from '@ember/template'
import type { IconNode } from '@ember-joinery/ember/components/icon'
import type { SafeString } from '@ember/template'
import type Owner from '@ember/owner'
import type { TOC } from '@ember/component/template-only'
import { Alert, Badge, Button, DropdownMenu, Icon, Toggle } from '@ember-joinery/ember'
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
  deviceOptions,
  fillText,
  initials,
  meetingTexts,
  speakerTile,
} from '../../meeting.ts'
import type {
  CallStatus,
  CallTile,
  DeviceOption,
  MeetingDeviceInfo,
  MeetingDevices,
  MeetingTexts,
  TranscriberState,
} from '../../meeting.ts'
import { keepView, readView } from '../../view-store.ts'
import type { ViewStore } from '../../view-store.ts'
import type { VideoEffect, VideoEffectRun } from '../../video-effect.ts'
import { playTrack } from '../../media.ts'
import { audioMeter } from '../../audio-meter.ts'
import type { LevelMeter } from '../../audio-meter.ts'
import { Speaking } from '../../speaking.ts'
import {
  CallMachine,
  Captions,
  Device,
  Effect,
  Pin,
  SelfView,
  Share,
  Stage,
  Transcript,
} from '../../call-machine.ts'
import { watchWidth } from '../../width.ts'
import {
  CAMERA,
  CAPTIONS,
  CHEVRON_UP,
  EYE_OFF,
  FLOATING,
  FULL_SCREEN,
  LEAVE,
  LEVELS,
  MICROPHONE,
  MICROPHONE_OFF,
  MORE,
  MORE_VERTICAL,
  PIN,
  SCREEN,
  SPEAKER_VIEW,
} from '../../meeting-icons.ts'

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
     * The meter of the audio track of a person: how loud it is now, from 0 to 1. The view shows
     * who speaks from it. Without it, the view uses Web Audio (`audioMeter`).
     */
    meterOf?: ((track: CallMediaTrack) => LevelMeter | undefined) | undefined
    /**
     * The quality of the connection of a person: `poor`, or undefined. The id is `local` for the
     * user, else the peer id. The view shows a mark on the tile of a poor connection. Without it,
     * the view shows no such mark: a call gives no statistics yet.
     */
    qualityOf?: ((id: string) => 'poor' | undefined) | undefined
    /**
     * Where the view keeps the choices of the user for the next call on this device, for example
     * `localStorage`. The view keeps if the own tile is hidden. Without it, it keeps nothing.
     */
    store?: ViewStore | undefined
    /**
     * The engine of the background blur, for example of `@inlay-ts/effects`. With it and a
     * camera, the menus have the background choices. `@store` keeps the choice.
     */
    videoEffect?: VideoEffect | undefined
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
    /**
     * The view calls this after the user changed the microphone (`audio`) or the camera (`video`)
     * in the call: the new track of the call, and the id of its device. The view stopped the
     * track before it. A host app that keeps the tracks takes the new one here.
     */
    onDevice?: ((kind: 'audio' | 'video', track: MediaStreamTrack, id: string) => void) | undefined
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
  /** True while the tile of the user is hidden in the own view. Other people see the user. */
  readonly selfHidden: boolean
  /** The id of the tile that the user pinned (`local` for the own tile), or undefined. */
  readonly pinned: string | undefined
  /** The device menu of the microphone and the speakers, or undefined with no `@devices`. */
  readonly microphoneMenu: DeviceMenuModel | undefined
  /** The device menu of the camera, or undefined with no `@devices`. */
  readonly cameraMenu: DeviceMenuModel | undefined
  /** The background choices, or undefined with no `@videoEffect` or no camera. */
  readonly background: BackgroundModel | undefined
  /** The items of the More menu: hide self view, captions, full screen, picture-in-picture. */
  readonly moreItems: readonly MoreItem[]
  toggleSelfView: () => void
  /** Removes the pin of the user. */
  unpin: () => void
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

/** The background choices of a menu: no effect, or a level of the blur. */
export interface BackgroundModel {
  heading: string
  options: readonly { id: string; label: string }[]
  /** `off`, `light` or `strong`. */
  value: string
  choose: (id: string) => void
}

/** An item of the More menu: an option of the view that is on or off. */
export interface MoreItem {
  name: string
  icon: IconNode
  on: boolean
  /** True when the user cannot change the option now. */
  disabled: boolean
  toggle: () => void
}

/** A device menu of the call: the devices of one kind, and for the microphone the speakers. */
export interface DeviceMenuModel {
  /** The name of the control that opens the menu. */
  label: string
  heading: string
  devices: readonly DeviceOption[]
  /** The id of the device in use. */
  value: string | undefined
  choose: (id: string) => void
  /** Reads the devices of the browser when the menu opens. */
  opened: (open: boolean) => void
  /** How loud the microphone is now, from 0 to 100, or undefined for the camera. */
  level: number | undefined
  /** The speakers. Empty for the camera, and where the browser cannot change the output. */
  speakers: readonly DeviceOption[]
  speakerHeading: string
  speakerId: string | undefined
  chooseSpeaker: (id: string) => void
  /** The background choices, in the menu of the camera. */
  background?: BackgroundModel | undefined
}

/** The menu of a tile: the name of its button, and its items. */
interface TileMenu {
  label: string
  /** `Pin for me`, or `Remove the pin` on the pinned tile. */
  pinText: string
  togglePin: () => void
  hideText: string
  /** Hides the tile of the user. Only the own tile has this item. */
  hide: (() => void) | undefined
  /** The background choices. Only the own tile has them. */
  background: BackgroundModel | undefined
  askMuteText: string
  /** Asks the person to mute. Only a host has it, on the tile of an other person. */
  askMute: (() => void) | undefined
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
  /** The marks of the caption as one text, for example `host · muted`, or undefined. */
  status: string | undefined
  /** True for a host of the meeting: the caption has a badge. */
  host: boolean
  /** True when the microphone of the person is off: the caption has an icon. */
  muted: boolean
  /** True while the person speaks: the tile has a ring, and the caption has level bars. */
  speaking: boolean
  /** `reconnecting` while the link to the person is down, else undefined. */
  link: 'reconnecting' | undefined
  /** `poor` when the host app says that the connection of the person is poor. */
  quality: 'poor' | undefined
  /** True for the tile that the user pinned: the caption has a pin. */
  pinned: boolean
  /** The menu of the tile. */
  menu: TileMenu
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
    // The label of a tile takes its sizes from the width of the tile (`cqi`).
    'container-type: inline-size; ' +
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

/** A dark surface on a video: white text on it has enough contrast on each picture. */
const ON_VIDEO = 'rgb(17 22 28 / 0.8)'
/** The distance of the label from the edges of the tile: less on a small tile. */
const CAPTION_INSET = 'clamp(0.375rem, 12.5cqi - 0.625rem, 0.625rem)'

// The name label: a dark pill with white text. It has its own colours, because a host can make
// the background of the view transparent. From a tile width of 10rem down to 8rem, each size
// goes down in a line to the size of a small tile.
const CAPTION_STYLE = htmlSafe(
  `position: absolute; inset-inline-start: ${CAPTION_INSET}; bottom: ${CAPTION_INSET}; ` +
    `max-width: calc(100% - 2 * ${CAPTION_INSET}); box-sizing: border-box; ` +
    'display: flex; align-items: center; gap: clamp(0.25rem, 6.25cqi - 0.25rem, 0.375rem); ' +
    'padding: clamp(0.125rem, 6.25cqi - 0.375rem, 0.25rem) ' +
    'clamp(0.4375rem, 9.375cqi - 0.3125rem, 0.625rem); ' +
    'font-size: clamp(0.75rem, 6.25cqi + 0.25rem, 0.875rem); ' +
    'line-height: clamp(1rem, 12.5cqi, 1.25rem); ' +
    'font-weight: 600; ' +
    `background: var(--inlay-meeting-caption-background, ${ON_VIDEO}); ` +
    'color: var(--inlay-meeting-caption-foreground, #ffffff); ' +
    'border-radius: var(--inlay-meeting-caption-radius, clamp(0.375rem, 6.25cqi - 0.125rem, 0.5rem))',
)
/** A long name gets an ellipsis. */
const NAME_STYLE = htmlSafe(
  'min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap',
)
const HOST_STYLE = htmlSafe(
  'flex: none; padding: 0 0.375rem; font-size: 0.6875rem; line-height: 1rem; ' +
    'text-transform: capitalize; background: rgb(255 255 255 / 0.2); border-radius: 0.3125rem',
)
const MUTED_STYLE = htmlSafe(
  'display: flex; flex: none; color: var(--inlay-meeting-muted-mark, #ff9d94)',
)
const SPEAKS_STYLE = htmlSafe(
  'display: flex; flex: none; color: var(--inlay-meeting-speaking-mark, #6ee7b7)',
)
/** The ring of a person who speaks. It is outside the tile, in the gap of the grid. */
const RING = 'box-shadow: 0 0 0 3px var(--inlay-meeting-speaking, #0b8f61)'
/** The picture of a person whose link reconnects is dim, with a note in its centre. */
const LINK_STYLE = htmlSafe(
  'position: absolute; inset: 0; display: grid; place-items: center; ' +
    'background: rgb(17 22 28 / 0.55)',
)
const LINK_NOTE_STYLE = htmlSafe(
  'padding: 0.25rem 0.625rem; font-size: 0.8125rem; line-height: 1.125rem; font-weight: 600; ' +
    `background: ${ON_VIDEO}; color: #ffffff; border-radius: 0.5rem`,
)
const QUALITY_STYLE = htmlSafe(
  `position: absolute; inset-inline-start: ${CAPTION_INSET}; top: ${CAPTION_INSET}; ` +
    'display: flex; align-items: center; gap: 0.375rem; padding: 0.25rem 0.5rem; ' +
    'font-size: 0.75rem; line-height: 1rem; font-weight: 600; ' +
    `background: ${ON_VIDEO}; color: #ffffff; border-radius: 0.5rem`,
)

/** The style of a tile: `base`, and the ring while the person speaks. */
const frames = new Map<string, SafeString>()
function frame(base: SafeString, speaking: boolean): SafeString {
  if (!speaking) return base
  const key = base.toString()
  const made = frames.get(key) ?? htmlSafe(`${key}; ${RING}`)
  frames.set(key, made)
  return made
}

// The marks of the host are at the side of the menu button of the tile.
const MARKS_STYLE = htmlSafe(
  'position: absolute; inset-inline-end: 3.25rem; top: 0.5rem; display: flex; gap: 0.25rem',
)
/** The menu button of a tile: a dark circle with three dots. It is smaller on a small tile. */
const TILE_MENU_STYLE = htmlSafe(
  `position: absolute; inset-inline-end: ${CAPTION_INSET}; top: ${CAPTION_INSET}; ` +
    'width: clamp(1.5rem, 22cqi, 2.25rem); height: clamp(1.5rem, 22cqi, 2.25rem); ' +
    'display: grid; place-items: center; padding: 0; border: 0; border-radius: 50%; ' +
    `background: ${ON_VIDEO}; color: #ffffff; cursor: pointer`,
)
// An item of a menu: 44 px high, with its name on one line.
const MENU_ITEM_STYLE = htmlSafe(
  'display: flex; align-items: center; gap: 0.625rem; box-sizing: border-box; width: 100%; ' +
    'min-width: 13.5rem; min-height: 2.75rem; font-size: 0.875rem; font-weight: 500; ' +
    'white-space: nowrap; text-align: start',
)
/** The note of a hidden own tile: at the lower end of the tiles, on top of them. */
const HIDDEN_NOTE =
  'position: absolute; inset-inline-end: 0.75rem; z-index: 1; margin: 0; display: flex; ' +
  'align-items: center; gap: 0.625rem; padding: 0.375rem 0.375rem 0.375rem 0.75rem; ' +
  'font-size: 0.875rem; line-height: 1.25rem; font-weight: 600; ' +
  `background: ${ON_VIDEO}; color: #ffffff; border-radius: 0.625rem`
const HIDDEN_NOTE_STYLE = htmlSafe(`${HIDDEN_NOTE}; bottom: 0.75rem`)
/** In the speaker view, the note is on the large tile, which is before the small tiles. */
const HIDDEN_NOTE_ON_SPEAKER_STYLE = htmlSafe(
  `${HIDDEN_NOTE}; bottom: calc(100% + var(--inlay-meeting-gap, 0.75rem) + 0.75rem)`,
)
/** The caption: the last line of the transcript, above the name labels. */
const SPOKEN =
  'position: absolute; inset-inline: 0; z-index: 1; margin: 0 auto; width: fit-content; ' +
  'max-width: min(90%, 44rem); padding: 0.5rem 0.875rem; font-size: 1rem; line-height: 1.5rem; ' +
  `background: ${ON_VIDEO}; color: #ffffff; border-radius: 0.5rem`
const SPOKEN_STYLE = htmlSafe(`${SPOKEN}; bottom: 3rem`)
const SPOKEN_ON_SPEAKER_STYLE = htmlSafe(
  `${SPOKEN}; bottom: calc(100% + var(--inlay-meeting-gap, 0.75rem) + 3rem)`,
)
/** A line of the transcript is a caption for this time, in milliseconds. */
const CAPTION_LIFE = 8000
const SHOW_SELF_STYLE = htmlSafe(
  'height: 2rem; padding: 0 0.75rem; border: 0; border-radius: 0.4375rem; ' +
    'background: #ffffff; color: #1f2430; font: inherit; cursor: pointer',
)
/** The switch of a menu item: a drawing. The item has the state for a screen reader. */
const SWITCH =
  'flex: none; position: relative; width: 2.125rem; height: 1.25rem; border-radius: 0.625rem'
const SWITCH_OFF_STYLE = htmlSafe(`${SWITCH}; background: #6b7280`)
const SWITCH_ON_STYLE = htmlSafe(`${SWITCH}; background: var(--inlay-meeting-speaking, #0b8f61)`)
const KNOB =
  'position: absolute; top: 0.125rem; width: 1rem; height: 1rem; border-radius: 50%; background: #ffffff'
const KNOB_OFF_STYLE = htmlSafe(`${KNOB}; inset-inline-start: 0.125rem`)
const KNOB_ON_STYLE = htmlSafe(`${KNOB}; inset-inline-start: 1rem`)

const METER_STYLE = htmlSafe(
  'height: 0.375rem; margin: 0.375rem 0.625rem 0.5rem; background: var(--muted); ' +
    'border-radius: 0.1875rem; overflow: hidden',
)
/** The width of the level bar of the microphone, for `level` from 0 to 100. */
const meterFill = (level: number): SafeString =>
  htmlSafe(`width: ${level}%; height: 100%; background: var(--inlay-meeting-speaking, #0b8f61)`)

/** A view that is narrower than this, in pixels, shows one large tile and a strip. */
const NARROW = 480
/** The key of the choices of the user in `@store`. */

// The menu button of a tile shows when the pointer is on the tile, when the button has the
// focus and while its menu is open. A device with no pointer shows it always.
const TILE_MENU_CSS =
  '[data-inlay-meeting-tile-menu]{opacity:0;transition:opacity 120ms}' +
  '[data-inlay-meeting-tile]:hover [data-inlay-meeting-tile-menu],' +
  '[data-inlay-meeting-tile-menu]:focus-visible,' +
  "[data-inlay-meeting-tile-menu][aria-expanded='true']{opacity:1}" +
  '@media (hover:none){[data-inlay-meeting-tile-menu]{opacity:1}}' +
  // On a small tile the name needs the space of the host badge: a screen reader reads it still.
  '@container (max-width:9rem){[data-inlay-meeting-host]{position:absolute;width:1px;height:1px;' +
  'overflow:hidden;clip-path:inset(50%)}}'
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

const isLevel = (level: number | undefined): level is number => level !== undefined

/** `value`, or `fallback` when the argument is not given. */
const or = <T,>(value: T | undefined, fallback: T): T => value ?? fallback

/** The id of the device of a real track of the browser, or undefined. */
function deviceOf(track: CallMediaTrack | undefined): string | undefined {
  if (typeof MediaStreamTrack === 'undefined' || !(track instanceof MediaStreamTrack)) {
    return undefined
  }
  return track.getSettings().deviceId
}

/** Stops a real track of the browser: its device goes off. */
function stopTrack(track: CallMediaTrack | undefined): void {
  if (typeof MediaStreamTrack !== 'undefined' && track instanceof MediaStreamTrack) track.stop()
}

/** A copy of `track`, or undefined for a track that is not a `MediaStreamTrack`. */
function copyOf(track: CallMediaTrack): MediaStreamTrack | undefined {
  if (typeof MediaStreamTrack === 'undefined' || !(track instanceof MediaStreamTrack)) return
  return track.clone()
}

/** True where the browser can send the sound of an element to a chosen speaker. */
const CAN_CHOOSE_SPEAKER =
  typeof HTMLMediaElement !== 'undefined' && 'setSinkId' in HTMLMediaElement.prototype

/** The view reads the level of each microphone at this interval, in milliseconds. */
const SPEECH_READ = 200

/** The Web Audio meter of a real track of the browser. No meter for an other kind of track. */
function webAudioMeter(track: CallMediaTrack): LevelMeter | undefined {
  if (typeof MediaStreamTrack === 'undefined' || !(track instanceof MediaStreamTrack)) {
    return undefined
  }
  return audioMeter(new MediaStream([track]))
}

/** The columns of a grid of `count` tiles on a wide screen: as many columns as rows, or one more. */
const columnsOf = (count: number) => Math.max(1, Math.ceil(Math.sqrt(count)))

/**
 * A grid of at most `columns` columns. A narrow view has fewer: no tile is narrower than 10rem,
 * or than the view.
 */
const gridStyle = (columns: number) =>
  htmlSafe(
    'position: relative; display: grid; gap: 0.5rem; ' +
      'grid-auto-rows: var(--inlay-meeting-tile-rows, auto); ' +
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
/** Full screen: the tiles fill the screen, and the controls are at the bottom. */
const FULL_STYLE = htmlSafe(`${FILL_STYLE.toString()}; padding: 1rem`)
const FILL_TILE_STYLE = htmlSafe(`${TILE_STYLE.toString()}; aspect-ratio: auto; min-height: 0`)
const SMALL_TILES = htmlSafe(
  'position: relative; display: grid; gap: 0.5rem; grid-template-columns: ' +
    'var(--inlay-meeting-strip-columns, repeat(auto-fill, minmax(7rem, 1fr)))',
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
 * The device menu of a call control: `<MeetingDeviceMenu @menu={{controls.microphoneMenu}} />`.
 * A host app with its own controls puts it at the side of its microphone or camera control.
 */
export const MeetingDeviceMenu: TOC<{
  Args: {
    menu: DeviceMenuModel
    /** The side of the control where the menu opens. Default `top`. */
    placement?: 'top' | 'right' | 'bottom' | 'left'
  }
  Element: HTMLElement
}> = <template>
  <DropdownMenu @placement={{or @placement 'top'}} @onOpenChange={{@menu.opened}} as |m|>
    <Button
      @variant='outline'
      @size='icon'
      aria-label={{@menu.label}}
      data-test-inlay-meeting-devices
      {{m.trigger}}
      ...attributes
    >
      <Icon @icon={{CHEVRON_UP}} @size={{16}} />
    </Button>
    {{! Wide, so the name of a device is on one line. }}
    <m.Content style='min-width: 17.5rem'>
      <m.Label>{{@menu.heading}}</m.Label>
      <m.RadioGroup @value={{@menu.value}} @onValueChange={{@menu.choose}} as |group|>
        {{#each @menu.devices key='id' as |device|}}
          <group.Item @value={{device.id}} data-test-inlay-meeting-device>
            {{device.label}}
          </group.Item>
        {{/each}}
      </m.RadioGroup>
      {{#if (isLevel @menu.level)}}
        {{! The level bar is a drawing: a menu has only items for a screen reader. }}
        <div aria-hidden='true' data-test-inlay-meeting-level style={{METER_STYLE}}>
          <div style={{meterFill @menu.level}}></div>
        </div>
      {{/if}}
      {{#if @menu.speakers.length}}
        <m.Separator />
        <m.Label>{{@menu.speakerHeading}}</m.Label>
        <m.RadioGroup @value={{@menu.speakerId}} @onValueChange={{@menu.chooseSpeaker}} as |group|>
          {{#each @menu.speakers key='id' as |device|}}
            <group.Item @value={{device.id}} data-test-inlay-meeting-device>
              {{device.label}}
            </group.Item>
          {{/each}}
        </m.RadioGroup>
      {{/if}}
      {{#if @menu.background}}
        <m.Separator />
        <m.Label>{{@menu.background.heading}}</m.Label>
        <m.RadioGroup
          @value={{@menu.background.value}}
          @onValueChange={{@menu.background.choose}}
          as |group|
        >
          {{#each @menu.background.options key='id' as |option|}}
            <group.Item @value={{option.id}} data-test-inlay-meeting-background>
              {{option.label}}
            </group.Item>
          {{/each}}
        </m.RadioGroup>
      {{/if}}
    </m.Content>
  </DropdownMenu>
</template>

/** One tile: the picture or the initials of a person, the name label and the marks. */
const Tile = <template>
  <figure
    data-test-inlay-meeting-tile
    data-show={{@tile.show}}
    data-mirrored={{if @tile.mirrored 'true'}}
    data-host={{if @tile.host 'true'}}
    data-muted={{if @tile.muted 'true'}}
    data-speaking={{if @tile.speaking 'true'}}
    data-link={{@tile.link}}
    data-quality={{@tile.quality}}
    data-pinned={{if @tile.pinned 'true'}}
    data-presenting={{if @tile.presenting 'true'}}
    data-inlay-meeting-tile
    aria-label={{@tile.label}}
    style={{frame @style @tile.speaking}}
    ...attributes
  >
    {{#if @tile.track}}
      <video
        autoplay
        muted
        playsinline
        aria-hidden='true'
        style={{if @tile.mirrored MIRRORED_STYLE MEDIA_STYLE}}
        {{playTrack @tile.track}}
      ></video>
    {{else}}
      <span
        data-test-inlay-meeting-tile-initials
        aria-hidden='true'
        style={{@tile.avatar}}
      >{{@tile.initials}}</span>
    {{/if}}
    {{#if @tile.link}}
      <span data-test-inlay-meeting-tile-link style={{LINK_STYLE}}>
        <span style={{LINK_NOTE_STYLE}}>{{@texts.reconnectingMark}}</span>
      </span>
    {{/if}}
    <figcaption
      data-test-inlay-meeting-tile-caption
      data-status={{@tile.status}}
      style={{CAPTION_STYLE}}
    >
      {{#if @tile.muted}}
        <span role='img' aria-label={{@texts.mutedMark}} style={{MUTED_STYLE}}>
          <Icon @icon={{MICROPHONE_OFF}} @size={{15}} />
        </span>
      {{else if @tile.speaking}}
        <span role='img' aria-label={{@texts.speaksMark}} style={{SPEAKS_STYLE}}>
          <Icon @icon={{LEVELS}} @size={{15}} />
        </span>
      {{/if}}
      {{#if @tile.pinned}}
        <span role='img' aria-label={{@texts.pinnedMark}} style='display: flex; flex: none'>
          <Icon @icon={{PIN}} @size={{14}} />
        </span>
      {{/if}}
      <span data-test-inlay-meeting-tile-name style={{NAME_STYLE}}>{{@tile.label}}</span>
      {{#if @tile.host}}
        <span
          data-inlay-meeting-host
          data-test-inlay-meeting-tile-host
          style={{HOST_STYLE}}
        >{{@texts.hostMark}}</span>
      {{/if}}
    </figcaption>
    {{#if @tile.quality}}
      <span data-test-inlay-meeting-tile-quality style={{QUALITY_STYLE}}>
        {{! Four signal bars: two are on, and two are dim. }}
        <svg
          aria-hidden='true'
          width='14'
          height='14'
          viewBox='0 0 24 24'
          fill='none'
          stroke-width='3'
          stroke-linecap='round'
          style='flex: none'
        >
          <path d='M5 20v-3M10 20v-7' stroke='var(--inlay-meeting-poor-mark, #ffc35a)' />
          <path d='M15 20v-11M20 20v-15' stroke='rgb(255 255 255 / 0.35)' />
        </svg>
        {{@texts.poorConnection}}
      </span>
    {{/if}}
    <TileMarks @marks={{@tile.marks}} />
    <TilePresenting @presenting={{@tile.presenting}} @text={{@texts.presentingMark}} />
    <DropdownMenu @placement='bottom-end' as |m|>
      <button
        type='button'
        data-inlay-meeting-tile-menu
        data-test-inlay-meeting-tile-menu
        aria-label={{@tile.menu.label}}
        style={{TILE_MENU_STYLE}}
        {{m.trigger}}
      >
        <Icon @icon={{MORE_VERTICAL}} @size={{18}} />
      </button>
      <m.Content>
        {{#if @tile.menu.hide}}
          <m.Item @onSelect={{@tile.menu.hide}} data-test-inlay-meeting-menu-item>
            <span style={{MENU_ITEM_STYLE}}>
              <Icon @icon={{EYE_OFF}} @size={{18}} />
              {{@tile.menu.hideText}}
            </span>
          </m.Item>
        {{/if}}
        <m.Item @onSelect={{@tile.menu.togglePin}} data-test-inlay-meeting-menu-item>
          <span style={{MENU_ITEM_STYLE}}>
            <Icon @icon={{PIN}} @size={{18}} />
            {{@tile.menu.pinText}}
          </span>
        </m.Item>
        {{#if @tile.menu.askMute}}
          <m.Item @onSelect={{@tile.menu.askMute}} data-test-inlay-meeting-menu-item>
            <span style={{MENU_ITEM_STYLE}}>
              <Icon @icon={{MICROPHONE_OFF}} @size={{18}} />
              {{@tile.menu.askMuteText}}
            </span>
          </m.Item>
        {{/if}}
        {{#if @tile.menu.background}}
          <m.Separator />
          <m.Label>{{@tile.menu.background.heading}}</m.Label>
          <m.RadioGroup
            @value={{@tile.menu.background.value}}
            @onValueChange={{@tile.menu.background.choose}}
            as |group|
          >
            {{#each @tile.menu.background.options key='id' as |option|}}
              <group.Item @value={{option.id}} data-test-inlay-meeting-background>
                {{option.label}}
              </group.Item>
            {{/each}}
          </m.RadioGroup>
        {{/if}}
      </m.Content>
    </DropdownMenu>
  </figure>
</template> satisfies TOC<{
  Args: { tile: TileView; style: SafeString; texts: MeetingTexts }
  Element: HTMLElement
}>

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
    m.on(m.askFull, () => this.#askStage('full'))
    m.on(m.askFloating, () => this.#askStage('floating'))
    m.on(m.askWindow, () => this.#askWindow())
    m.on(
      m.askEffect,
      ({ level }) => void this.#startEffect(level === 'strong' ? 'strong' : 'light'),
    )
    m.on(m.stopEffect, () => this.#plainCamera())
    m.on(
      m.askDevice,
      ({ kind, id }) => void this.#changeDevice(kind === 'video' ? 'video' : 'audio', String(id)),
    )
    m.on(m.stopScreen, () => this.#stopShare())
    this.#restore()
    const bump = () => {
      this.changes++
      this.#syncTranscriber()
      this.#syncMeters()
      this.#syncPin()
    }
    this.#bump = bump
    registerDestructor(this, args.call.subscribe(bump))
    registerDestructor(this, () => this.#unfollow?.())
    registerDestructor(this, () => this.#screen?.stop())
    registerDestructor(this, () => this.#stopTranscriber())
    registerDestructor(this, () => this.#stopSpeech())
    registerDestructor(this, () => clearTimeout(this.#captionTimer))
    // A view that goes away gives the plain camera back to the call.
    registerDestructor(this, () => this.#plainCamera())
    ensureBrowserTranscriber()
    this.#syncTranscriber()
    this.#syncMeters()
  }

  get speakerView(): boolean {
    // A narrow view and a pin need the large tile.
    if (this.narrow || this.pinned !== undefined) return true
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

  /** True while the view is narrow: it shows one large tile and a strip of small tiles. */
  @tracked private narrow = false
  setRoot = (element: HTMLElement) => (this.#root = element)
  setWidth = (width: number) => {
    const narrow = width < NARROW
    if (narrow !== this.narrow) this.narrow = narrow
  }

  get selfHidden(): boolean {
    void this.machineChanges
    return this.m.matches(SelfView.Hidden)
  }

  get pinned(): string | undefined {
    void this.machineChanges
    return this.m.pinned
  }

  /** `grid` or `speaker`: the layout of the tiles now. */
  get layoutNow(): 'grid' | 'speaker' {
    return this.speaker ? 'speaker' : 'grid'
  }

  /** The tiles of the call that the user sees: not the own tile while it is hidden. */
  get #shown(): CallTile[] {
    void this.changes
    const tiles = callTiles(this.args.call, { name: this.args.name, nameOf: this.args.nameOf })
    return this.selfHidden ? tiles.filter(tile => !tile.local) : tiles
  }

  get tiles(): TileView[] {
    const tiles = this.#shown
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
    const tiles = this.#shown
    const speaker = speakerTile(tiles, { pinned: this.pinned, speaker: this.speakerId })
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
    return this.#heldOff ?? this.args.call.muted('video')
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

  get deviceFailed(): boolean {
    void this.machineChanges
    return this.m.matches(Device.Failed)
  }

  // ------------------------------------------------------------------ the devices

  /** The devices of the browser, as the last open device menu read them. */
  @tracked private deviceList: readonly MeetingDeviceInfo[] = []
  /** The device that the user chose in the call, for each kind. */
  @tracked private picked: { audio?: string; video?: string; speaker?: string } = {}
  /** How loud the microphone of the user is now, from 0 to 100, in steps of 5. */
  @tracked private microphoneLevel = 0

  #readDevices = async (open: boolean) => {
    const devices = this.args.devices
    if (!open || !devices) return
    try {
      const list = await devices.enumerateDevices()
      if (!isDestroying(this)) this.deviceList = list
    } catch {
      // The browser gives no list: the menu shows the devices that it had.
    }
  }

  #deviceMenu(kind: 'audio' | 'video'): DeviceMenuModel | undefined {
    if (!this.args.devices) return undefined
    void this.changes
    const texts = this.texts
    const audio = kind === 'audio'
    const devices = audio
      ? deviceOptions(this.deviceList, 'audioinput', texts.microphoneNumber)
      : deviceOptions(this.deviceList, 'videoinput', texts.cameraNumber)
    const inUse = this.picked[kind] ?? deviceOf(this.#ownTrack(kind))
    return {
      label: audio ? texts.microphoneDevices : texts.cameraDevices,
      heading: audio ? texts.microphone : texts.camera,
      devices,
      value: devices.find(device => device.id === inUse)?.id ?? devices[0]?.id,
      choose: id => this.#chooseDevice(kind, id),
      opened: open => void this.#readDevices(open),
      level: audio ? this.microphoneLevel : undefined,
      ...this.#speakerChoice(audio),
      background: audio ? undefined : this.background,
    }
  }

  /** The track of the device in use: the camera under the blur, not the track of the engine. */
  #ownTrack(kind: 'audio' | 'video'): CallMediaTrack | undefined {
    return (kind === 'video' ? this.#rawCamera : undefined) ?? this.args.call.local(kind)
  }

  /** The speakers of the microphone menu. The camera menu and some browsers have none. */
  #speakerChoice(
    audio: boolean,
  ): Pick<DeviceMenuModel, 'speakers' | 'speakerHeading' | 'speakerId' | 'chooseSpeaker'> {
    const speakers =
      audio && CAN_CHOOSE_SPEAKER
        ? deviceOptions(this.deviceList, 'audiooutput', this.texts.speakerFallback)
        : []
    return {
      speakers,
      speakerHeading: this.texts.speaker,
      speakerId: this.outputId ?? speakers[0]?.id,
      chooseSpeaker: id => (this.picked = { ...this.picked, speaker: id }),
    }
  }

  get microphoneMenu(): DeviceMenuModel | undefined {
    return this.hasMicrophone ? this.#deviceMenu('audio') : undefined
  }

  get cameraMenu(): DeviceMenuModel | undefined {
    return this.hasCamera ? this.#deviceMenu('video') : undefined
  }

  /** The speaker that the user chose, or undefined for the speaker of the system. */
  get outputId(): string | undefined {
    return this.picked.speaker
  }

  #chooseDevice(kind: 'audio' | 'video', id: string) {
    void this.machineChanges
    if (this.m.can.changeDevice) this.m.changeDevice(kind, id)
  }

  /** Asks the browser for the device, and gives its track to the call in place of the old one. */
  async #changeDevice(kind: 'audio' | 'video', id: string) {
    try {
      const track = await this.#openDevice(kind, id)
      if (isDestroying(this)) return stopTrack(track)
      if (!track) return this.m.deviceRefused()
      // The call never gets the new camera without the blur that is on.
      const run = kind === 'video' ? await this.#withEffect(track) : undefined
      if (isDestroying(this)) {
        run?.stop()
        return stopTrack(track)
      }
      if (run === null) return this.m.deviceRefused()
      const again = kind === 'video' && !run ? this.#blurAgain() : undefined
      if (again) this.#holdNewCamera(track, again)
      else {
        this.#publishDevice(kind, run?.track ?? track)
        if (kind === 'video') this.#useCamera(track, run)
      }
      this.picked = { ...this.picked, [kind]: id }
      this.m.deviceChanged()
      this.args.onDevice?.(kind, track, id)
    } catch {
      if (!isDestroying(this)) this.m.deviceRefused()
    }
  }

  /** The track of the device `id`, or undefined when the browser gives none. */
  async #openDevice(kind: 'audio' | 'video', id: string) {
    const wanted = { deviceId: { exact: id } }
    const stream = await this.args.devices?.getUserMedia(
      kind === 'audio' ? { audio: wanted } : { video: wanted },
    )
    return (kind === 'audio' ? stream?.getAudioTracks() : stream?.getVideoTracks())?.[0]
  }

  /** Gives `published` to the call in place of the device before it, which stops. */
  #publishDevice(kind: 'audio' | 'video', published: CallMediaTrack) {
    const call = this.#call
    const video = kind === 'video'
    const before = this.#ownTrack(kind)
    // The new device is muted or off, as the one before it.
    published.enabled = !(video ? this.#videoOff() : call.muted(kind))
    if (call.local(kind)) call.replace(kind, published)
    else call.publish(kind, published)
    stopTrack(before)
  }

  /** Keeps the new camera and its blur run, if any. */
  #useCamera(camera: MediaStreamTrack, run: VideoEffectRun | undefined) {
    if (!run) {
      this.#rawCamera = undefined
      return
    }
    camera.enabled = !this.#videoOff()
    this.#rawCamera = camera
    this.#effectRun?.stop()
    this.#effectRun = run
  }

  /** The blur that loads, or that is on, for an old camera: a new camera must get it again. */
  #blurAgain(): 'light' | 'strong' | undefined {
    return this.m.matches(Effect.Loading) ? this.m.wanted : this.#blurLevel
  }

  /** The new camera starts the blur `level` again, and the call sends no picture until then. */
  #holdNewCamera(camera: MediaStreamTrack, level: 'light' | 'strong') {
    const before = this.#ownTrack('video')
    this.#effectRun?.stop()
    this.#effectRun = undefined
    this.#holdCamera(camera)
    const call = this.#call
    if (call.local('video')) call.replace('video', camera)
    else call.publish('video', camera)
    stopTrack(before)
    this.m.blur(level)
  }

  /**
   * Until the blur is on, the call sends `camera` off, so the other people never see the room,
   * and the engine reads a copy that is on. The copy is the camera after it.
   */
  #holdCamera(camera: CallMediaTrack) {
    this.#heldOff ??= this.#videoOff()
    stopTrack(this.#heldTrack)
    const copy = copyOf(camera)
    camera.enabled = false
    // shortcut: a track that cannot copy itself is the one that the engine reads, so the engine
    // gets black frames until the blur is on. Upgrade when the call types have `clone`.
    if (!copy) {
      this.#rawCamera = camera
      this.#heldTrack = undefined
      return
    }
    copy.enabled = true
    this.#rawCamera = copy
    this.#heldTrack = camera
  }

  /** The camera that the call sends while the first blur loads: it stops after it. */
  #heldTrack: CallMediaTrack | undefined

  /** The blur is on, or did not come: the track that the call sent off stops. */
  #endHold() {
    stopTrack(this.#heldTrack)
    this.#heldTrack = undefined
    this.#heldOff = undefined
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
        if (this.deviceFailed) return this.texts.deviceFailed
        if (this.effectFailed) return this.texts.effectFailed
        return this.transcriptFailed ? this.texts.transcriptFailed : null
    }
  }

  get messageIsAlert(): boolean {
    const failed =
      this.shareFailed || this.deviceFailed || this.effectFailed || this.transcriptFailed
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
    return meeting
      .requestsFor(user)
      .findLast(request => request.type === 'mute' && meeting.isHost(request.by))
  }

  /** The largest count of columns of the tiles. The small tiles of the speaker view are 0. */
  get columns(): number {
    return this.speakerView ? 0 : columnsOf(this.others.length)
  }

  get layoutStyle() {
    if (this.speakerView) return SMALL_TILES
    return this.fill ? fillGridStyle(this.columns) : gridStyle(this.columns)
  }

  get rootStyle() {
    if (this.m.matches(Stage.Full)) return FULL_STYLE
    return this.fill ? FILL_STYLE : STYLE
  }

  get tileStyle() {
    return this.fill && !this.speakerView ? FILL_TILE_STYLE : TILE_STYLE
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

  /** The marks of `tile`: a host of the meeting, a microphone that is off, speech, the link. */
  #marks(
    tile: CallTile,
  ): Pick<TileView, 'status' | 'host' | 'muted' | 'speaking' | 'link' | 'quality'> {
    const texts = this.texts
    const { meeting, user } = this.args
    const id = tile.local ? user : tile.id
    const host = meeting !== undefined && id !== undefined && meeting.roleOf(id) === 'host'
    const muted = this.#tileMuted(tile)
    const status = [
      host ? texts.hostMark : '',
      muted ? texts.mutedMark : '',
      this.#blurStarts(tile) ? texts.effectStarting : '',
    ].filter(Boolean)
    return {
      status: status.length > 0 ? status.join(' · ') : undefined,
      host,
      muted,
      speaking: !muted && this.speakingIds.includes(tile.id),
      link: this.#tileLink(tile),
      quality: this.args.qualityOf?.(tile.id),
    }
  }

  /** True on the own camera tile while the blur starts. */
  #blurStarts(tile: CallTile): boolean {
    return tile.local && !tile.screen && this.m.matches(Effect.Loading)
  }

  #tileMuted(tile: CallTile): boolean {
    const call = this.args.call
    if (tile.local) return call.local('audio') !== undefined && call.muted('audio')
    return tile.audio?.enabled === false
  }

  /** 'reconnecting' while the link to the peer of the tile is down. */
  #tileLink(tile: CallTile): 'reconnecting' | undefined {
    if (tile.local) return undefined
    const state = this.args.call.peers.find(peer => peer.peer === tile.id)?.state
    return state === 'disconnected' || state === 'failed' ? 'reconnecting' : undefined
  }

  #menu(tile: CallTile, label: string): TileMenu {
    const texts = this.texts
    const pinned = this.pinned === tile.id
    return {
      label: fillText(texts.tileMenu, { name: label }),
      pinText: pinned ? texts.unpin : texts.pin,
      togglePin: () => (pinned ? this.m.unpin() : this.m.pinTile(tile.id)),
      hideText: texts.hideSelf,
      hide: tile.local ? () => this.setSelfHidden(true) : undefined,
      background: tile.local && !tile.screen ? this.background : undefined,
      askMuteText: texts.askToMute,
      askMute: this.#askMute(tile),
    }
  }

  /** The request of a host to the person of `tile`, or undefined when the user cannot ask. */
  #askMute(tile: CallTile): (() => void) | undefined {
    const { meeting, user } = this.args
    if (tile.local || tile.screen || !meeting || user === undefined) return undefined
    if (!meeting.isHost(user)) return undefined
    const newId = this.args.newId ?? (() => crypto.randomUUID())
    const now = this.args.now ?? Date.now
    return () => meeting.request(user, { id: newId(), type: 'mute', target: tile.id, at: now() })
  }

  setSelfHidden = (hidden: boolean) => {
    const m = this.m
    if (hidden === m.matches(SelfView.Hidden)) return
    if (hidden) {
      // A hidden tile cannot be the large tile.
      if (m.pinned === 'local') m.unpin()
      m.hideSelf()
    } else m.showSelf()
    this.#keep()
  }

  /** Keeps the choices of the user for the next call on this device. */
  #keep() {
    keepView(this.args.store, {
      selfHidden: this.m.matches(SelfView.Hidden),
      effect: this.m.wanted,
    })
  }
  toggleSelfView = () => this.setSelfHidden(!this.selfHidden)

  // ------------------------------------------------------------------ the background blur

  /** The plain track of the camera, while the call has the track of the engine. */
  #rawCamera: CallMediaTrack | undefined
  /** The run of the engine that makes the track of the call. */
  #effectRun: VideoEffectRun | undefined

  get effectFailed(): boolean {
    void this.machineChanges
    return this.m.matches(Effect.Failed)
  }

  /** The level of the blur that is on, or undefined. */
  get #blurLevel(): 'light' | 'strong' | undefined {
    if (this.m.matches(Effect.Light)) return 'light'
    return this.m.matches(Effect.Strong) ? 'strong' : undefined
  }

  get background(): BackgroundModel | undefined {
    void this.machineChanges
    if (!this.args.videoEffect || !this.hasCamera) return undefined
    const texts = this.texts
    return {
      heading: texts.background,
      options: [
        { id: 'off', label: texts.backgroundOff },
        { id: 'light', label: texts.blurLight },
        { id: 'strong', label: texts.blurStrong },
      ],
      // While it loads or after a refusal, the level that the user wants: Off is then a change.
      value:
        (this.m.matches(Effect.Loading) || this.m.matches(Effect.Failed)
          ? this.m.wanted
          : this.#blurLevel) ?? 'off',
      choose: this.setBackground,
    }
  }

  setBackground = (id: string) => {
    const m = this.m
    if (id === 'light' || id === 'strong') {
      if (m.can.blur && id !== this.#blurLevel) m.blur(id)
    } else if (m.can.clearEffect) m.clearEffect()
    this.#keep()
  }

  retryEffect = () => {
    if (this.m.wanted && this.m.can.blur) this.m.blur(this.m.wanted)
  }

  /** Asks the engine for the blur, and gives its track to the call in place of the camera. */
  async #startEffect(level: 'light' | 'strong') {
    const call = this.#call
    const raw = this.#rawCamera ?? call.local('video')
    // A later choice, a new camera or the end of the view makes this request old.
    const old = () =>
      isDestroying(this) ||
      !this.m.matches(Effect.Loading) ||
      this.m.wanted !== level ||
      (this.#rawCamera ?? call.local('video')) !== raw
    try {
      if (!raw || !this.args.videoEffect) throw new Error('The call has no camera or no engine.')
      const run = await this.args.videoEffect.start(raw, level)
      if (old()) return run.stop()
      const off = this.#videoOff()
      run.track.enabled = !off
      call.replace('video', run.track)
      // After the call sends the blur: a camera that is off gives the engine black frames.
      raw.enabled = !off
      this.#effectRun?.stop()
      this.#effectRun = run
      this.#rawCamera = raw
      this.#endHold()
      if (level === 'light') this.m.effectLight()
      else this.m.effectStrong()
    } catch {
      if (old()) return
      // A refused change of level: the camera continues without the blur.
      this.#plainCamera()
      this.m.effectRefused()
    }
  }

  /**
   * The camera state of the person while the first blur loads. Until then the call sends no
   * picture (the track is disabled), so the other people never see the room. Undefined after it.
   */
  #heldOff: boolean | undefined

  /** True when the person turned the camera off. */
  #videoOff(): boolean {
    return this.#heldOff ?? this.#call.muted('video')
  }

  /** Stops the engine, and gives the plain camera to the call again. */
  #plainCamera() {
    const raw = this.#rawCamera
    const off = this.#videoOff()
    if (raw) {
      this.#rawCamera = undefined
      this.#effectRun?.stop()
      this.#effectRun = undefined
      raw.enabled = !off
      this.#call.replace('video', raw)
    }
    // After the replace: the call stops the track that it sent off.
    this.#endHold()
  }

  /**
   * The run of the blur that is on, for a new camera: undefined with no blur on, and null when the
   * engine refuses (then the camera stops).
   */
  async #withEffect(track: MediaStreamTrack): Promise<VideoEffectRun | undefined | null> {
    const level = this.#blurLevel
    if (!level || !this.args.videoEffect) return undefined
    try {
      const run = await this.args.videoEffect.start(track, level)
      if (this.#blurLevel === level) return run
      // The user chose an other level or Off while it started: the camera goes on with no run.
      run.stop()
      return undefined
    } catch {
      track.stop()
      return null
    }
  }

  // ------------------------------------------------------------------ captions and the stage

  /** The element of the view: the browser fills the screen with it. `setRoot` gives it. */
  #root: HTMLElement | undefined
  /** Changes when the last caption is too old, so the view hides it. */
  @tracked private captionAge = 0
  #captionTimer: ReturnType<typeof setTimeout> | undefined

  get captionsOn(): boolean {
    void this.machineChanges
    return this.m.matches(Captions.On)
  }

  /** The last line of the transcript, while it is new and the meeting writes a transcript. */
  get caption(): { name: string; text: string; left: number } | undefined {
    void this.changes
    void this.captionAge
    const meeting = this.args.meeting
    if (!this.captionsOn || !meeting?.transcribing()) return undefined
    const line = meeting.transcript().at(-1)
    const left = line ? line.at + CAPTION_LIFE - (this.args.now ?? Date.now)() : 0
    return line && left > 0 ? { name: line.name, text: line.text, left } : undefined
  }

  /** `{{this.ageCaption this.caption}}`: hides the caption when its time ends. */
  ageCaption = (caption: { left: number } | undefined) => {
    clearTimeout(this.#captionTimer)
    if (!caption) return
    this.#captionTimer = setTimeout(() => !isDestroying(this) && this.captionAge++, caption.left)
  }

  get stage(): 'window' | 'full' | 'floating' {
    void this.machineChanges
    if (this.m.matches(Stage.Full)) return 'full'
    return this.m.matches(Stage.Floating) ? 'floating' : 'window'
  }

  /** True when the tiles fill the height of the view: `@fill`, or full screen. */
  get fill(): boolean {
    return this.args.fill === true || this.m.matches(Stage.Full)
  }

  #toggleStage(enter: 'enterFull' | 'enterFloating') {
    if (this.m.matches(Stage.Window)) this.m[enter]()
    else this.m.leaveStage()
  }

  /** The browser ended the full screen or the floating window. */
  stageChanged = () => {
    const ended = this.m.matches(Stage.Full) ? !document.fullscreenElement : true
    if (ended && this.m.can.stageEnded) this.m.stageEnded()
  }

  #askStage(stage: 'full' | 'floating') {
    const root = this.#root
    // The large tile floats, or the first tile with a picture.
    const video =
      root?.querySelector<HTMLVideoElement>('[data-test-inlay-meeting-speaker] video') ??
      root?.querySelector<HTMLVideoElement>('video')
    const asked = stage === 'full' ? root?.requestFullscreen() : video?.requestPictureInPicture()
    const refused = () => !isDestroying(this) && this.m.can.stageEnded && this.m.stageEnded()
    // The refusal comes after the transition, also when the view has nothing to show.
    void (asked ?? Promise.reject(new Error('The view has no element.'))).catch(refused)
  }

  #askWindow() {
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined)
    if (document.pictureInPictureElement) {
      void document.exitPictureInPicture().catch(() => undefined)
    }
  }

  get moreItems(): MoreItem[] {
    const texts = this.texts
    const item = (name: string, icon: IconNode, on: boolean, toggle: () => void): MoreItem => ({
      name,
      icon,
      on,
      disabled: false,
      toggle,
    })
    void this.changes
    const items = [
      item(texts.hideSelf, EYE_OFF, this.selfHidden, this.toggleSelfView),
      {
        ...item(texts.captions, CAPTIONS, this.captionsOn, () =>
          this.captionsOn ? this.m.hideCaptions() : this.m.showCaptions(),
        ),
        // Captions are lines of the transcript: they need it.
        disabled: this.args.meeting?.transcribing() !== true,
      },
      item(texts.fullScreen, FULL_SCREEN, this.m.matches(Stage.Full), () =>
        this.#toggleStage('enterFull'),
      ),
    ]
    if (document.pictureInPictureEnabled) {
      items.push(
        item(texts.pictureInPicture, FLOATING, this.m.matches(Stage.Floating), () =>
          this.#toggleStage('enterFloating'),
        ),
      )
    }
    return items
  }
  showSelf = () => this.setSelfHidden(false)
  unpin = () => {
    if (this.m.matches(Pin.Pinned)) this.m.unpin()
  }

  /** The choice of the last call on this device: the own tile starts hidden. */
  #restore() {
    const kept = readView(this.args.store)
    if (kept.selfHidden) this.m.hideSelf()
    const level = kept.effect
    const camera = this.args.call.local('video')
    if (!level || !camera || !this.args.videoEffect) return
    this.#holdCamera(camera)
    // After the render: the engine starts work, and that is not a part of a render.
    queueMicrotask(() => {
      if (isDestroying(this)) return
      if (this.m.can.blur) this.m.blur(level)
    })
  }

  /** Removes the pin of a tile that is not in the call. */
  #syncPin() {
    const pinned = this.m.pinned
    if (pinned === undefined || pinned === 'local') return
    if (!this.#call.peers.some(peer => peer.peer === pinned)) this.m.unpin()
  }

  #view(tile: CallTile, tiles: readonly CallTile[]): TileView {
    const texts = this.texts
    const name = tile.local ? fillText(texts.you, { name: tile.name }) : tile.name
    const shared = {
      pinned: this.pinned === tile.id,
      presenting: this.args.presenter === tile.id,
      marks: this.args.marksOf?.(tile.id) ?? [],
      id: tile.id,
      initials: initials(tile.name),
      avatar: this.#avatar(tile, tiles),
      local: tile.local,
      ...this.#marks(tile),
    }
    if (tile.screen) {
      const label = fillText(texts.sharing, { name: tile.local ? name : tile.name })
      return {
        ...shared,
        label,
        menu: this.#menu(tile, label),
        show: 'screen',
        track: tile.screen,
        mirrored: false,
      }
    }
    return {
      ...shared,
      label: name,
      menu: this.#menu(tile, name),
      show: tile.video ? 'video' : 'initials',
      track: tile.video,
      mirrored: tile.local && tile.video !== undefined,
    }
  }

  // ------------------------------------------------------------------ who speaks

  /** The ids of the people who speak now: `local` for the user, else the peer id. */
  @tracked private speakingIds: readonly string[] = []
  /** The id of the person who started to speak last, for the large tile of the speaker view. */
  @tracked private speakerId: string | undefined
  readonly #speaking = new Speaking()
  /** The meter of each audio track of the call, and the person of the track. */
  readonly #meters = new Map<CallMediaTrack, { id: string; meter: LevelMeter }>()
  #speakTimer: ReturnType<typeof setInterval> | undefined

  /** Makes a meter for each new audio track, and stops the meter of each track that is gone. */
  #syncMeters() {
    if (isDestroying(this)) return
    const wanted = this.#audioTracks()
    for (const [track, { meter }] of this.#meters) {
      if (wanted.has(track)) continue
      meter.stop()
      this.#meters.delete(track)
    }
    for (const [track, id] of wanted) {
      if (this.#meters.has(track)) continue
      const meter = (this.args.meterOf ?? webAudioMeter)(track)
      if (meter) this.#meters.set(track, { id, meter })
    }
    if (this.#meters.size > 0)
      this.#speakTimer ??= setInterval(() => this.#readSpeech(), SPEECH_READ)
    else this.#stopSpeech()
  }

  /** Each audio track of a connected call, with the id of its tile. */
  #audioTracks(): Map<CallMediaTrack, string> {
    const call = this.#call
    const tracks = new Map<CallMediaTrack, string>()
    if (callStatus(call) !== 'connected') return tracks
    const own = call.local('audio')
    if (own) tracks.set(own, 'local')
    for (const { peer, kind, track } of call.remoteTracks) {
      if (kind === 'audio') tracks.set(track, peer)
    }
    return tracks
  }

  /** Reads each meter. A track that is off gives no speech. */
  #readSpeech() {
    if (isDestroying(this)) return
    const levels = new Map<string, number>()
    for (const [track, { id, meter }] of this.#meters) {
      levels.set(id, track.enabled === false ? 0 : meter.read())
    }
    const ids = this.#speaking.read(levels, (this.args.now ?? Date.now)())
    const before = this.speakingIds
    if (ids.length !== before.length || ids.some((id, index) => id !== before[index])) {
      this.speakingIds = ids
    }
    const latest = this.#speaking.latest
    if (latest !== this.speakerId) this.speakerId = latest
    const level = Math.min(100, Math.round((levels.get('local') ?? 0) * 20) * 5)
    if (level !== this.microphoneLevel) this.microphoneLevel = level
  }

  #stopSpeech() {
    clearInterval(this.#speakTimer)
    this.#speakTimer = undefined
    for (const { meter } of this.#meters.values()) meter.stop()
    this.#meters.clear()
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
  setCameraOff = (off: boolean) => {
    if (this.#heldOff !== undefined) {
      // The first blur loads: the track stays off until it comes, with this state.
      this.#heldOff = off
      return void this.changes++
    }
    this.args.call.mute('video', off)
    // With a blur on, the call has the track of the engine: the camera turns off too.
    if (this.#rawCamera) this.#rawCamera.enabled = !off
  }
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
    this.args.call.mute('audio', true)
    this.dismissMuteRequest()
  }

  /** Resolves each mute request to the user: two clicks of a host are one request. */
  dismissMuteRequest = () => {
    const { meeting, user } = this.args
    if (!meeting || user === undefined) return
    for (const request of meeting.requestsFor(user)) {
      if (request.type === 'mute') meeting.resolveRequest(request.id)
    }
  }

  <template>
    <section
      data-test-inlay-meeting-call
      data-state={{this.status}}
      data-layout={{this.layoutNow}}
      data-stage={{this.stage}}
      aria-label={{this.texts.people}}
      style={{this.rootStyle}}
      {{watchWidth this.setWidth this.setRoot}}
      {{on 'fullscreenchange' this.stageChanged}}
      {{on 'leavepictureinpicture' this.stageChanged}}
      ...attributes
    >
      <style>{{TILE_MENU_CSS}}</style>
      {{#if this.message}}
        {{#if this.messageIsAlert}}
          <Alert role='alert' data-test-inlay-meeting-message as |a|>
            <a.Description>{{this.message}}</a.Description>
          </Alert>
          {{#if this.effectFailed}}
            <Button
              @size='sm'
              @variant='outline'
              style='justify-self: start'
              data-test-inlay-meeting-effect-retry
              {{on 'click' this.retryEffect}}
            >{{this.texts.tryAgain}}</Button>
          {{/if}}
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
          <Tile
            @tile={{this.speaker}}
            @style={{if this.speaker.presenting PRESENTING_TILE_STYLE TILE_STYLE}}
            @texts={{this.texts}}
            data-test-inlay-meeting-speaker
          />
        {{/if}}

        <div data-test-inlay-meeting-tiles data-columns={{this.columns}} style={{this.layoutStyle}}>
          {{#each this.others key='id' as |tile|}}
            <Tile
              @tile={{tile}}
              @style={{if tile.presenting this.presentingTileStyle this.tileStyle}}
              @texts={{this.texts}}
            />
          {{/each}}
          {{this.ageCaption this.caption}}
          {{#if this.caption}}
            <p
              data-test-inlay-meeting-caption
              style={{if this.speaker SPOKEN_ON_SPEAKER_STYLE SPOKEN_STYLE}}
            >
              <strong>{{this.caption.name}}</strong>
              {{this.caption.text}}
            </p>
          {{/if}}
          {{#if this.selfHidden}}
            <p
              data-test-inlay-meeting-self-hidden
              role='status'
              style={{if this.speaker HIDDEN_NOTE_ON_SPEAKER_STYLE HIDDEN_NOTE_STYLE}}
            >
              <Icon @icon={{EYE_OFF}} @size={{16}} />
              <span data-test-inlay-meeting-self-hidden-text>{{this.texts.selfHidden}}</span>
              <button
                type='button'
                data-test-inlay-meeting-self-show
                style={{SHOW_SELF_STYLE}}
                {{on 'click' this.showSelf}}
              >{{this.texts.showSelf}}</button>
            </p>
          {{/if}}
        </div>

        {{#each this.audio key='peer' as |sound|}}
          <audio
            data-test-inlay-meeting-audio
            data-peer={{sound.peer}}
            autoplay
            {{playTrack sound.track this.outputId}}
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
              {{#if this.microphoneMenu}}
                <MeetingDeviceMenu @menu={{this.microphoneMenu}} />
              {{/if}}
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
              {{#if this.cameraMenu}}
                <MeetingDeviceMenu @menu={{this.cameraMenu}} />
              {{/if}}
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
            <DropdownMenu @placement='top' as |m|>
              <Button
                @variant='outline'
                data-test-inlay-meeting-control
                data-test-inlay-meeting-more
                {{m.trigger}}
              >
                <Icon @icon={{MORE}} @size={{18}} data-test-inlay-meeting-control-icon />
                <span data-inlay-meeting-control-label>{{this.texts.more}}</span>
              </Button>
              <m.Content>
                {{#each this.moreItems key='name' as |item|}}
                  <button
                    type='button'
                    data-test-inlay-meeting-menu-item
                    style={{MENU_ITEM_STYLE}}
                    {{m.checkboxItem
                      checked=item.on
                      disabled=item.disabled
                      onCheckedChange=item.toggle
                    }}
                  >
                    <Icon @icon={{item.icon}} @size={{18}} />
                    <span style='flex: 1'>{{item.name}}</span>
                    <span
                      aria-hidden='true'
                      style={{if item.on SWITCH_ON_STYLE SWITCH_OFF_STYLE}}
                    ><span style={{if item.on KNOB_ON_STYLE KNOB_OFF_STYLE}}></span></span>
                  </button>
                {{/each}}
                {{#if this.background}}
                  <m.Separator />
                  <m.Label>{{this.background.heading}}</m.Label>
                  <m.RadioGroup
                    @value={{this.background.value}}
                    @onValueChange={{this.background.choose}}
                    as |group|
                  >
                    {{#each this.background.options key='id' as |option|}}
                      <group.Item @value={{option.id}} data-test-inlay-meeting-background>
                        {{option.label}}
                      </group.Item>
                    {{/each}}
                  </m.RadioGroup>
                {{/if}}
              </m.Content>
            </DropdownMenu>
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
