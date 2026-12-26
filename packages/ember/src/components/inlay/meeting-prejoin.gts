import Component from '@glimmer/component'
import { tracked } from '@glimmer/tracking'
import { isDestroying, registerDestructor } from '@ember/destroyable'
import { on } from '@ember/modifier'
import { guidFor } from '@ember/object/internals'
import { htmlSafe } from '@ember/template'
import type Owner from '@ember/owner'
import {
  Button,
  Icon,
  Input,
  Label,
  NativeSelect,
  Spinner,
  Toggle,
  ToggleGroup,
} from '@ember-joinery/ember'
import type { IconNode } from '@ember-joinery/ember'
import {
  CAMERA_QUALITIES,
  DEFAULT_CAMERA_QUALITY,
  cameraIsHeld,
  cameraSize,
  deviceOptions,
  isCameraQuality,
  meetingTexts,
} from '../../meeting.ts'
import type { CameraQuality, DeviceOption, MeetingDevices, MeetingTexts } from '../../meeting.ts'
import type { CallMediaTrack } from '../../call.ts'
import { Effect } from '../../call-machine.ts'
import { keepView, readView } from '../../view-store.ts'
import type { ViewStore } from '../../view-store.ts'
import type { VideoEffect, VideoEffectRun } from '../../video-effect.ts'
import { playTrack } from '../../media.ts'
import { roomWhen } from '../../setup.ts'
import type { Meeting } from '@inlay-ts/core'
import { Camera, Devices, Join, Microphone, Name, PrejoinMachine } from '../../prejoin-machine.ts'

/** What a person chose in the pre-join check. The app publishes the tracks and joins the call. */
export interface PrejoinChoice {
  name: string
  /** The microphone track, or undefined when the browser gave none. */
  audio: MediaStreamTrack | undefined
  /** The camera track, or undefined when the browser gave none. */
  video: MediaStreamTrack | undefined
  /** True when the microphone is on. A muted track is still in `audio`. */
  microphone: boolean
  /** True when the camera is on. */
  camera: boolean
  microphoneId: string | undefined
  cameraId: string | undefined
  /** The picture quality that the camera track has. */
  quality: CameraQuality
}

export interface MeetingPrejoinSignature {
  Args: {
    /** The media devices: `navigator.mediaDevices`, or a fake in a test. */
    devices: MeetingDevices
    /** Called once with the choice of the person. The tracks then belong to the app. */
    onJoin: (choice: PrejoinChoice) => void
    /** The name in the name field at the start. */
    name?: string | undefined
    /** The texts of the host. Each text that it does not give is the default text. */
    texts?: Partial<MeetingTexts> | undefined
    /** The meeting. With it, the check shows its title and its time (2026-12-17). */
    meeting?: Meeting | undefined
    /**
     * The engine of the background blur, as `<MeetingCall @videoEffect>`. With it, the check has
     * the background choice, and the preview shows the blur. The call gets the plain camera, and
     * starts the blur from `@store`.
     */
    videoEffect?: VideoEffect | undefined
    /** Where the check keeps the background choice for the call and the next visit. */
    store?: ViewStore | undefined
  }
  Element: HTMLElement
  Blocks: {
    /** More content of the host below the Join button, for example a note or the link. */
    default: []
  }
}

type Status = 'asking' | 'ready' | 'blocked'

/** The preview and the form are side by side on a wide view, and in one column on a narrow one. */
const STYLE = htmlSafe(
  'display: flex; flex-wrap: wrap; align-items: center; justify-content: center; gap: 3rem; ' +
    'padding: 1rem; margin-inline: auto; width: 100%; box-sizing: border-box; max-width: var(--inlay-meeting-prejoin-width, 75rem); ' +
    'font-family: var(--inlay-meeting-font, inherit); ' +
    'background: var(--inlay-meeting-background, var(--background)); ' +
    'color: var(--inlay-meeting-foreground, var(--foreground)); ' +
    'border-radius: var(--inlay-meeting-radius, var(--radius))',
)

const PREVIEW_STYLE = htmlSafe(
  'position: relative; flex: 1 1 30rem; max-width: 47.5rem; min-width: 0; aspect-ratio: 16 / 9; ' +
    'display: grid; place-items: center; overflow: hidden; margin: 0; ' +
    'background: var(--inlay-meeting-tile-background, var(--muted)); ' +
    'border: var(--inlay-meeting-tile-border, 1px solid var(--border)); ' +
    'border-radius: var(--inlay-meeting-radius, var(--radius))',
)

// The preview is the own camera, so the user sees it as a mirror does.
const VIDEO_STYLE = htmlSafe(
  'position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; display: block; ' +
    'transform: scaleX(-1)',
)

/** The switches are round buttons on the preview. */
// The place of the preview has the box of the preview, with a dashed border.
const PLACE =
  'flex: 1 1 28rem; max-width: 47.5rem; aspect-ratio: 16 / 9; display: grid; ' +
  'place-content: center; justify-items: center; gap: 0.75rem; padding: 1rem; margin: 0; ' +
  'font: inherit; font-weight: 600; ' +
  'color: var(--inlay-meeting-foreground, var(--foreground)); ' +
  'background: var(--inlay-meeting-tile-background, var(--muted)); ' +
  'border: 2px dashed var(--border); ' +
  'border-radius: var(--inlay-meeting-radius, var(--radius))'
const PLACEHOLDER_STYLE = htmlSafe(`${PLACE}; cursor: pointer`)
/** The icon and the spinner have one box, so the texts under it do not move. */
const SLOT_STYLE = htmlSafe('display: grid; place-items: center; width: 2.5rem; height: 2.5rem')
const NOTE = 'max-width: 24rem; font-size: 0.875rem; font-weight: 400; text-align: center'
const NOTE_STYLE = htmlSafe(NOTE)
const NOTE_HIDDEN_STYLE = htmlSafe(`${NOTE}; visibility: hidden`)

const SWITCHES_STYLE = htmlSafe(
  'position: absolute; inset-inline: 0; bottom: 1rem; display: flex; justify-content: center; ' +
    'gap: 0.75rem',
)
const SWITCH_ON = htmlSafe(
  'width: 3.5rem; height: 3.5rem; padding: 0; border-radius: 50%; ' +
    'background: var(--foreground); color: var(--background); border: 1px solid var(--foreground)',
)
// A microphone or a camera that is off is red, so a person sees it before the call.
const SWITCH_OFF = htmlSafe(
  'width: 3.5rem; height: 3.5rem; padding: 0; border-radius: 50%; ' +
    'background: var(--destructive); color: var(--background); ' +
    'border: 1px solid var(--destructive)',
)

const FORM_STYLE = htmlSafe(
  'flex: 1 1 20rem; max-width: 25rem; min-width: 0; display: grid; gap: 1.25rem',
)
/** The name of the background choice, as a `<Label>` looks. */
const BACKGROUND_LABEL_STYLE = htmlSafe('font-size: 0.875rem; font-weight: 500; line-height: 1')
const FIELD_STYLE = htmlSafe('display: grid; gap: 0.375rem')
const CONTROL_STYLE = htmlSafe('width: 100%; height: 3rem; font-size: 1rem')
const JOIN_STYLE = htmlSafe(
  'width: 100%; height: 3.5rem; font-size: 1.0625rem; font-weight: 700; ' +
    'background: var(--inlay-meeting-accent, var(--primary)); ' +
    'color: var(--inlay-meeting-accent-foreground, var(--primary-foreground)); ' +
    'border-radius: var(--inlay-meeting-radius, var(--radius))',
)

// The shapes of the `lucide` icons, drawn here: the package does not depend on `lucide`.
const SLASH = ['path', { d: 'M2 2l20 20' }] as const
const QUALITY_OPTIONS = Object.entries(CAMERA_QUALITIES).map(([id, { label }]) => ({ id, label }))

const MICROPHONE: IconNode = [
  ['path', { d: 'M12 19v3' }],
  ['path', { d: 'M19 10v2a7 7 0 0 1-14 0v-2' }],
  ['rect', { x: 9, y: 2, width: 6, height: 13, rx: 3 }],
]
const CAMERA: IconNode = [
  ['path', { d: 'm16 13 5.2 3.5a.5.5 0 0 0 .8-.4V7.9a.5.5 0 0 0-.8-.4L16 10.5' }],
  ['rect', { x: 2, y: 6, width: 14, height: 12, rx: 2 }],
]
const MICROPHONE_OFF: IconNode = [...MICROPHONE, SLASH]
const CAMERA_OFF: IconNode = [...CAMERA, SLASH]

/**
 * The check before a person joins a meeting (WI-B2): a preview of the camera, a picker for the
 * camera and for the microphone, the switches for each, and the name. The component asks
 * `@devices` for the media; it never touches `navigator` itself, so a test gives fakes (NFR-B1).
 * The component stops its tracks when it goes from the page, unless the person joined.
 *
 * The livery of a host (DEC-9): the texts come from `@texts`, and the look from these CSS custom
 * properties, each with a Joinery token as its default: `--inlay-meeting-accent`,
 * `--inlay-meeting-accent-foreground`, `--inlay-meeting-radius`, `--inlay-meeting-font`,
 * `--inlay-meeting-background` and `--inlay-meeting-foreground`.
 */
export default class MeetingPrejoin extends Component<MeetingPrejoinSignature> {
  readonly id = guidFor(this)

  /** The statechart of the join screen (prejoin-machine.ts). */
  readonly m = new PrejoinMachine()
  /** Changes with each transition of the machine, so the getters re-render. */
  @tracked private machineChanges = 0
  @tracked cameras: DeviceOption[] = []
  @tracked microphones: DeviceOption[] = []
  @tracked cameraId: string | undefined
  @tracked microphoneId: string | undefined
  @tracked video: MediaStreamTrack | undefined
  @tracked audio: MediaStreamTrack | undefined
  @tracked quality: CameraQuality = DEFAULT_CAMERA_QUALITY
  /** True while a different tab or app holds the camera, so the quality does not change. */
  @tracked cameraHeld = false
  @tracked name: string
  /** Changes at each change of the meeting, so the getters read it again. */
  @tracked private changes = 0
  /** The run of the engine that blurs the preview. */
  @tracked private effectRun: VideoEffectRun | undefined

  constructor(owner: Owner, args: MeetingPrejoinSignature['Args']) {
    super(owner, args)
    this.name = args.name ?? ''
    const m = this.m
    m.start()
    m.subscribe(() => this.machineChanges++)
    m.on(m.askDevices, () => void this.start())
    m.on(m.setMicrophone, ({ on }) => {
      if (this.audio) this.audio.enabled = on === true
    })
    m.on(m.setCamera, ({ on }) => {
      if (this.video) this.video.enabled = on === true
    })
    m.on(m.focusName, () => document.getElementById(this.fieldId('name'))?.focus())
    m.on(m.joinCall, () => this.#joinCall())
    m.on(
      m.askEffect,
      ({ level }) => void this.#blurPreview(level === 'strong' ? 'strong' : 'light'),
    )
    m.on(m.stopEffect, () => this.#stopPreviewEffect())
    registerDestructor(this, () => this.#stopPreviewEffect())
    const stop = args.meeting?.onChange(() => this.changes++)
    if (stop) registerDestructor(this, stop)
    registerDestructor(this, () => {
      if (!this.m.matches(Join.Joined)) for (const track of [this.video, this.audio]) track?.stop()
    })
    // A person who closed the other tab comes back to this one: the camera can give the size now.
    window.addEventListener('focus', this.#cameBack)
    document.addEventListener('visibilitychange', this.#cameBack)
    registerDestructor(this, () => {
      window.removeEventListener('focus', this.#cameBack)
      document.removeEventListener('visibilitychange', this.#cameBack)
      clearTimeout(this.#askTimer)
    })
    void this.start()
  }

  get texts(): MeetingTexts {
    return meetingTexts(this.args.texts)
  }

  /** The title and the time of the meeting, or undefined without a meeting. */
  get meetingInfo(): { title: string; when: string } | undefined {
    void this.changes
    const info = this.args.meeting?.info()
    return info ? { title: info.title, when: roomWhen(info) } : undefined
  }

  /** `asking`, `ready` or `blocked`. A second request keeps `blocked` until the answer. */
  get status(): Status {
    void this.machineChanges
    if (this.m.matches(Devices.Asking)) return 'asking'
    if (this.m.matches(Devices.Ready)) return 'ready'
    return 'blocked'
  }

  get asking(): boolean {
    return this.status === 'asking'
  }

  get blocked(): boolean {
    return this.status === 'blocked'
  }

  get microphoneOn(): boolean {
    void this.machineChanges
    return this.m.matches(Microphone.On)
  }

  get cameraOn(): boolean {
    void this.machineChanges
    return this.m.matches(Camera.On)
  }

  get nameMissing(): boolean {
    void this.machineChanges
    return this.m.matches(Name.Missing)
  }

  get preview(): CallMediaTrack | undefined {
    return this.cameraOn ? (this.effectRun?.track ?? this.video) : undefined
  }

  get nameProblemId(): string | undefined {
    return this.nameMissing ? `${this.id}-name-problem` : undefined
  }

  fieldId = (field: string) => `${this.id}-${field}`

  /** Asks the browser for the camera and the microphone again, after it gave none. */
  askAgain = () => {
    if (!this.m.can.askAgain) return
    // A fast answer shows no spinner, so the control does not flash.
    const timer = setTimeout(() => {
      if (this.m.can.answerSlow) this.m.answerSlow()
    }, 300)
    registerDestructor(this, () => clearTimeout(timer))
    this.m.askAgain()
  }

  /** True while the place of the preview shows the spinner. */
  get waiting(): boolean {
    void this.machineChanges
    return this.m.matches(Devices.Asking) || this.m.matches(Devices.Slow)
  }

  async start() {
    const { devices } = this.args
    try {
      const stream = await devices.getUserMedia({ audio: true, video: cameraSize(this.quality) })
      if (isDestroying(this)) {
        for (const track of stream.getTracks()) track.stop()
        return
      }
      this.video = stream.getVideoTracks()[0]
      this.audio = stream.getAudioTracks()[0]
      this.#readHeld()
      // The labels of the devices come after the person allows the media.
      const list = await devices.enumerateDevices()
      if (isDestroying(this)) return
      this.cameras = deviceOptions(list, 'videoinput', this.texts.cameraNumber)
      this.microphones = deviceOptions(list, 'audioinput', this.texts.microphoneNumber)
      this.cameraId = this.#idOf(this.video, this.cameras)
      this.microphoneId = this.#idOf(this.audio, this.microphones)
      this.#inUse = { video: this.cameraId, audio: this.microphoneId }
      this.m.devicesReady()
      const kept = readView(this.args.store).effect
      if (kept && this.args.videoEffect && this.video) this.m.blur(kept)
    } catch {
      if (isDestroying(this)) return
      // The browser can give the media and then no list: the person has no preview of them.
      for (const track of [this.video, this.audio]) track?.stop()
      this.video = undefined
      this.audio = undefined
      this.m.devicesBlocked()
    }
  }

  /** The ids of the devices of the preview. The picker can have a device that did not answer yet. */
  #inUse: { video?: string | undefined; audio?: string | undefined } = {}

  /** The id of the device of `track`, or the first device. */
  #idOf(track: MediaStreamTrack | undefined, options: DeviceOption[]): string | undefined {
    const id = track?.getSettings().deviceId
    return options.find(option => option.id === id)?.id ?? options[0]?.id
  }

  /**
   * Asks for the device `id` of `kind`. When the browser refuses it (another app uses it, or it
   * went away), the picker and the preview keep the device before it. A later choice of the same
   * kind makes this one old.
   */
  async #choose(kind: 'audio' | 'video', id: string): Promise<MediaStreamTrack | undefined> {
    this.#setId(kind, id)
    const old = () => isDestroying(this) || this.#chosen(kind) !== id
    try {
      const stream = await this.args.devices.getUserMedia({
        [kind]: { deviceId: { exact: id }, ...(kind === 'video' ? cameraSize(this.quality) : {}) },
      })
      const next = kind === 'video' ? stream.getVideoTracks()[0] : stream.getAudioTracks()[0]
      if (!old()) {
        this.#inUse[kind] = id
        return next
      }
      next?.stop()
    } catch {
      if (!old()) this.#setId(kind, this.#inUse[kind])
    }
    return undefined
  }

  #chosen(kind: 'audio' | 'video'): string | undefined {
    return kind === 'video' ? this.cameraId : this.microphoneId
  }

  #setId(kind: 'audio' | 'video', id: string | undefined) {
    if (kind === 'video') this.cameraId = id
    else this.microphoneId = id
  }

  chooseCamera = async (id: string) => {
    const next = await this.#choose('video', id)
    if (!next) return
    this.video?.stop()
    next.enabled = this.cameraOn
    this.video = next
    this.#readHeld()
    // The blur of the preview goes to the new camera.
    if (this.m.wanted) this.m.blur(this.m.wanted)
  }

  /** The camera that runs changes its picture size. A camera that cannot keeps its size. */
  chooseQuality = (quality: string) => {
    if (!isCameraQuality(quality)) return
    this.quality = quality
    void this.#askSize()
  }

  /** Asks the camera for the size of the chosen quality, and reads the size that it gives. */
  async #askSize() {
    await this.video?.applyConstraints(cameraSize(this.quality)).catch(() => undefined)
    if (!isDestroying(this)) this.#readHeld()
  }

  #askTimer: ReturnType<typeof setTimeout> | undefined

  /**
   * The person comes back to the page. The browser frees the camera of a closed tab some time
   * later, with no event, so the view asks `tries` times, one second apart.
   */
  #askSizeAgain = async (tries: number) => {
    clearTimeout(this.#askTimer)
    // After the join, the tracks belong to the app.
    if (!this.cameraHeld || this.m.matches(Join.Joined)) return
    await this.#askSize()
    if (isDestroying(this) || !this.cameraHeld || tries <= 1) return
    clearTimeout(this.#askTimer)
    this.#askTimer = setTimeout(() => void this.#askSizeAgain(tries - 1), 1000)
  }

  #cameBack = () => void this.#askSizeAgain(5)

  #readHeld() {
    this.cameraHeld = cameraIsHeld(this.video, this.quality)
  }

  chooseMicrophone = async (id: string) => {
    const next = await this.#choose('audio', id)
    if (!next) return
    this.audio?.stop()
    next.enabled = this.microphoneOn
    this.audio = next
  }

  setMicrophoneMuted = (muted: boolean) => {
    if (muted && this.m.can.muteMicrophone) this.m.muteMicrophone()
    if (!muted && this.m.can.unmuteMicrophone) this.m.unmuteMicrophone()
  }

  setCameraOff = (off: boolean) => {
    if (off && this.m.can.stopCamera) this.m.stopCamera()
    if (!off && this.m.can.startCamera) this.m.startCamera()
  }

  setName = (value: string) => {
    this.name = value
    if (value.trim() !== '' && this.m.can.nameGiven) this.m.nameGiven()
  }

  join = (event: Event) => {
    event.preventDefault()
    if (this.name.trim() === '') {
      this.m.joinWithoutName()
      return
    }
    if (this.m.can.join) this.m.join()
  }

  // ------------------------------------------------------------------ the blur of the preview

  get backgroundChoices(): { id: string; label: string }[] | undefined {
    if (!this.args.videoEffect || !this.video) return undefined
    const texts = this.texts
    return [
      { id: 'off', label: texts.backgroundOff },
      { id: 'light', label: texts.backgroundLight },
      { id: 'strong', label: texts.backgroundStrong },
    ]
  }

  get background(): string {
    void this.machineChanges
    // After a refusal too: the note says so, and a choice of Off is a change.
    return this.m.wanted ?? 'off'
  }

  /** The note under the choice: the blur starts, or it did not start. */
  get backgroundNote(): string | undefined {
    void this.machineChanges
    if (this.m.matches(Effect.Loading)) return this.texts.effectStarting
    return this.m.matches(Effect.Failed) ? this.texts.effectFailed : undefined
  }

  chooseBackground = (id: string | string[]) => {
    if (Array.isArray(id)) return
    // A second press of the pressed item gives no value: the choice stays, or after a refusal
    // the blur tries again.
    if (id === '') {
      if (this.m.matches(Effect.Failed) && this.m.wanted) this.m.blur(this.m.wanted)
      return
    }
    const level = id === 'light' || id === 'strong' ? id : undefined
    if (level) this.m.blur(level)
    else if (this.m.can.clearEffect) this.m.clearEffect()
    keepView(this.args.store, { effect: level })
  }

  async #blurPreview(level: 'light' | 'strong') {
    const camera = this.video
    // A later choice, a new camera or the end of the view replaced this request.
    const old = () => isDestroying(this) || this.m.wanted !== level || this.video !== camera
    try {
      if (!camera || !this.args.videoEffect) throw new Error('No camera or no engine.')
      const run = await this.args.videoEffect.start(camera, level)
      if (old()) return run.stop()
      this.#stopPreviewEffect()
      this.effectRun = run
      if (this.m.can.effectOn) this.m.effectOn()
    } catch {
      if (old()) return
      this.#stopPreviewEffect()
      if (this.m.can.effectRefused) this.m.effectRefused()
    }
  }

  #stopPreviewEffect() {
    this.effectRun?.stop()
    this.effectRun = undefined
  }

  /** The work of `joinCall`: the call gets the tracks of the join screen. */
  #joinCall() {
    // The preview blur ends here. The call starts its own blur from the store.
    this.#stopPreviewEffect()
    this.args.onJoin({
      name: this.name.trim(),
      audio: this.audio,
      video: this.video,
      microphone: this.audio !== undefined && this.microphoneOn,
      camera: this.video !== undefined && this.cameraOn,
      microphoneId: this.audio ? this.microphoneId : undefined,
      cameraId: this.video ? this.cameraId : undefined,
      quality: this.quality,
    })
  }

  <template>
    <section
      data-test-inlay-meeting-prejoin
      data-state={{this.status}}
      aria-labelledby='{{this.id}}-title'
      style={{STYLE}}
      ...attributes
    >
      {{#if this.meetingInfo}}
        {{! A whole row above the preview and the form, so the title does not take a column. }}
        <div
          data-test-inlay-meeting-prejoin-meeting
          style='flex: 1 0 100%; max-width: 75.5rem; text-align: center'
        >
          <p
            data-test-inlay-meeting-prejoin-title
            style='margin: 0; font-size: 1.5rem; font-weight: 700; line-height: 1.2; overflow-wrap: anywhere'
          >{{this.meetingInfo.title}}</p>
          {{#if this.meetingInfo.when}}
            <p
              data-test-inlay-meeting-prejoin-when
              style='margin: 0.25rem 0 0; color: color-mix(in srgb, var(--inlay-meeting-foreground, var(--foreground)) 78%, var(--inlay-meeting-background, var(--background)))'
            >{{this.meetingInfo.when}}</p>
          {{/if}}
        </div>
      {{/if}}
      {{#if this.video}}
        <figure data-test-inlay-meeting-prejoin-preview style={{PREVIEW_STYLE}}>
          {{#if this.preview}}
            <video
              data-test-inlay-meeting-preview
              data-track={{this.preview.id}}
              data-mirrored='true'
              aria-label={{this.texts.preview}}
              autoplay
              muted
              playsinline
              style={{VIDEO_STYLE}}
              {{playTrack this.preview}}
            ></video>
          {{else}}
            <p style='margin: 0'>{{this.texts.cameraIsOff}}</p>
          {{/if}}
          <div style={{SWITCHES_STYLE}}>
            {{#if this.audio}}
              <Toggle
                @variant='outline'
                @pressed={{if this.microphoneOn false true}}
                @onPressedChange={{this.setMicrophoneMuted}}
                aria-label={{this.texts.mute}}
                data-test-inlay-meeting-mute
                style={{if this.microphoneOn SWITCH_ON SWITCH_OFF}}
              >
                <Icon @icon={{if this.microphoneOn MICROPHONE MICROPHONE_OFF}} @size={{22}} />
              </Toggle>
            {{/if}}
            <Toggle
              @variant='outline'
              @pressed={{if this.cameraOn false true}}
              @onPressedChange={{this.setCameraOff}}
              aria-label={{this.texts.cameraOff}}
              data-test-inlay-meeting-camera-off
              style={{if this.cameraOn SWITCH_ON SWITCH_OFF}}
            >
              <Icon @icon={{if this.cameraOn CAMERA CAMERA_OFF}} @size={{22}} />
            </Toggle>
          </div>
        </figure>
      {{else}}
        {{! No preview: its place is one control for each state, so its texts do not move. The
            control asks the browser again when the browser gave no camera. }}
        <button
          type='button'
          data-test-inlay-meeting-ask-again
          aria-busy={{if this.waiting 'true'}}
          aria-disabled={{if this.asking 'true'}}
          style={{PLACEHOLDER_STYLE}}
          {{on 'click' this.askAgain}}
        >
          <span style={{SLOT_STYLE}}>
            {{#if this.waiting}}
              <Spinner @label={{this.texts.asking}} />
            {{else}}
              <Icon @icon={{CAMERA_OFF}} @size={{40}} />
            {{/if}}
          </span>
          {{#if this.asking}}
            <span data-test-inlay-meeting-message role='status'>{{this.texts.asking}}</span>
            <span aria-hidden='true' style={{NOTE_HIDDEN_STYLE}}>{{this.texts.blocked}}</span>
          {{else}}
            <span>{{this.texts.askAgain}}</span>
            <span
              data-test-inlay-meeting-message
              role='status'
              style={{NOTE_STYLE}}
            >{{this.texts.blocked}}</span>
          {{/if}}
        </button>
      {{/if}}

      <form style={{FORM_STYLE}} {{on 'submit' this.join}}>
        <h2
          id='{{this.id}}-title'
          style='margin: 0; font-size: 2rem; font-weight: 700; letter-spacing: -0.01em; line-height: 1.15'
        >
          {{this.texts.prejoinTitle}}
        </h2>

        <div style={{FIELD_STYLE}}>
          <Label for={{this.fieldId 'name'}}>{{this.texts.yourName}}</Label>
          <Input
            id={{this.fieldId 'name'}}
            data-test-inlay-meeting-name
            autocomplete='name'
            aria-invalid={{if this.nameMissing 'true'}}
            aria-describedby={{this.nameProblemId}}
            style={{CONTROL_STYLE}}
            @value={{this.name}}
            @onValueChange={{this.setName}}
          />
          {{#if this.nameMissing}}
            <p
              id={{this.nameProblemId}}
              data-test-inlay-meeting-name-problem
              style='margin: 0; font-size: 0.875rem; color: var(--destructive)'
            >
              {{this.texts.nameProblem}}
            </p>
          {{/if}}
        </div>
        {{#if this.video}}
          <div style={{FIELD_STYLE}}>
            <Label for={{this.fieldId 'camera'}}>{{this.texts.camera}}</Label>
            <NativeSelect
              id={{this.fieldId 'camera'}}
              data-test-inlay-meeting-camera
              style={{CONTROL_STYLE}}
              @value={{this.cameraId}}
              @onValueChange={{this.chooseCamera}}
              as |s|
            >
              {{#each this.cameras key='id' as |camera|}}
                <s.Option @value={{camera.id}} data-test-inlay-meeting-camera-option>
                  {{camera.label}}
                </s.Option>
              {{/each}}
            </NativeSelect>
          </div>
          <div style={{FIELD_STYLE}}>
            <Label for={{this.fieldId 'quality'}}>{{this.texts.quality}}</Label>
            <NativeSelect
              id={{this.fieldId 'quality'}}
              data-test-inlay-meeting-quality
              style={{CONTROL_STYLE}}
              @value={{this.quality}}
              @onValueChange={{this.chooseQuality}}
              as |s|
            >
              {{#each QUALITY_OPTIONS key='id' as |option|}}
                <s.Option @value={{option.id}} data-test-inlay-meeting-quality-option>
                  {{option.label}}
                </s.Option>
              {{/each}}
            </NativeSelect>
            {{#if this.cameraHeld}}
              <p
                role='status'
                data-test-inlay-meeting-camera-held
                style='margin: 0; font-size: 0.875rem'
              >{{this.texts.cameraHeld}}</p>
            {{/if}}
          </div>
          {{#if this.backgroundChoices}}
            <div style={{FIELD_STYLE}}>
              <span id={{this.fieldId 'background'}} style={{BACKGROUND_LABEL_STYLE}}>
                {{this.texts.background}}
              </span>
              <ToggleGroup
                @type='single'
                @variant='outline'
                @value={{this.background}}
                @onValueChange={{this.chooseBackground}}
                aria-labelledby={{this.fieldId 'background'}}
                style='align-self: flex-start'
                as |g|
              >
                {{#each this.backgroundChoices key='id' as |choice|}}
                  <g.Item @value={{choice.id}} data-test-inlay-meeting-prejoin-background>
                    {{choice.label}}
                  </g.Item>
                {{/each}}
              </ToggleGroup>
              {{#if this.backgroundNote}}
                <p
                  role='status'
                  data-test-inlay-meeting-prejoin-background-note
                  style='margin: 0; font-size: 0.875rem'
                >{{this.backgroundNote}}</p>
              {{/if}}
            </div>
          {{/if}}
        {{/if}}
        {{#if this.audio}}
          <div style={{FIELD_STYLE}}>
            <Label for={{this.fieldId 'microphone'}}>{{this.texts.microphone}}</Label>
            <NativeSelect
              id={{this.fieldId 'microphone'}}
              data-test-inlay-meeting-microphone
              style={{CONTROL_STYLE}}
              @value={{this.microphoneId}}
              @onValueChange={{this.chooseMicrophone}}
              as |s|
            >
              {{#each this.microphones key='id' as |microphone|}}
                <s.Option @value={{microphone.id}} data-test-inlay-meeting-microphone-option>
                  {{microphone.label}}
                </s.Option>
              {{/each}}
            </NativeSelect>
          </div>
          {{#unless this.video}}
            <div>
              <Toggle
                @variant='outline'
                @pressed={{if this.microphoneOn false true}}
                @onPressedChange={{this.setMicrophoneMuted}}
                data-test-inlay-meeting-mute
              >
                {{this.texts.mute}}
              </Toggle>
            </div>
          {{/unless}}
        {{/if}}

        <Button
          type='submit'
          data-test-inlay-meeting-join
          disabled={{this.asking}}
          style={{JOIN_STYLE}}
        >
          {{this.texts.join}}
        </Button>
        {{yield}}
      </form>
    </section>
  </template>
}
