import Component from '@glimmer/component'
import { tracked } from '@glimmer/tracking'
import { isDestroying, registerDestructor } from '@ember/destroyable'
import { on } from '@ember/modifier'
import { guidFor } from '@ember/object/internals'
import { htmlSafe } from '@ember/template'
import type Owner from '@ember/owner'
import type { TOC } from '@ember/component/template-only'
import { Button, DropdownMenu, Icon, Input, Label, Spinner, Toggle } from '@ember-joinery/ember'
import type { IconNode } from '@ember-joinery/ember'
import {
  CAMERA_QUALITIES,
  DEFAULT_CAMERA_QUALITY,
  cameraSize,
  deviceOptions,
  fillText,
  initials,
  isCameraQuality,
  meetingTexts,
} from '../../meeting.ts'
import type {
  CameraQuality,
  DeviceOption,
  MeetingDeviceInfo,
  MeetingDevices,
  MeetingTexts,
} from '../../meeting.ts'
import type { CallMediaTrack } from '../../call.ts'
import { Effect } from '../../call-machine.ts'
import { keepView, readView } from '../../view-store.ts'
import type { ViewStore } from '../../view-store.ts'
import type { VideoEffect, VideoEffectRun } from '../../video-effect.ts'
import { playTrack } from '../../media.ts'
import { roomWhen } from '../../setup.ts'
import { watchWidth } from '../../width.ts'
import { MENU_CSS } from './meeting-call.gts'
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
    /** The meeting. With it, the heading is its title, and its time is below (2026-12-17). */
    meeting?: Meeting | undefined
    /** A line below the heading, for example who is in the meeting now. */
    note?: string | undefined
    /** The colour of the person, behind the initials in place of the picture. */
    colour?: string | undefined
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

/** One group of choices in a device menu. */
interface DeviceSection {
  id: 'microphone' | 'camera' | 'quality' | 'background'
  heading: string
  value: string | undefined
  options: readonly { id: string; label: string }[]
  choose: (id: string) => void
}

/** A control that opens a device menu. */
interface DeviceControl {
  id: string
  label: string
  icon: IconNode | undefined
  sections: readonly DeviceSection[]
}

/** With less width than this, the picture is above the form, and one control has the devices. */
const WIDE = 720

/** The colour of a quiet line: 4.5:1 or more on the background of the livery. */
const QUIET =
  'color-mix(in srgb, var(--inlay-meeting-foreground, var(--foreground)) 78%, ' +
  'var(--inlay-meeting-background, var(--background)))'

const STYLE = htmlSafe(
  'width: 100%; box-sizing: border-box; margin-inline: auto; ' +
    'max-width: var(--inlay-meeting-prejoin-width, 77.25rem); ' +
    'font-family: var(--inlay-meeting-font, inherit); ' +
    'background: var(--inlay-meeting-background, var(--background)); ' +
    'color: var(--inlay-meeting-foreground, var(--foreground))',
)

const CSS =
  '[data-inlay-prejoin]{display:flex;align-items:center;justify-content:center;gap:4rem;padding:1rem}' +
  '[data-inlay-prejoin-side]{flex:1 1 0;min-width:0;max-width:47.5rem;display:grid;gap:0.875rem}' +
  '[data-inlay-prejoin-picture]{position:relative;margin:0;display:grid;place-items:center;' +
  'overflow:hidden;aspect-ratio:16/9;background:var(--inlay-meeting-tile-background,var(--muted));' +
  'border:var(--inlay-meeting-tile-border,1px solid var(--border))}' +
  '[data-inlay-prejoin-face]{display:grid;place-items:center;width:8.25rem;height:8.25rem;' +
  'border-radius:50%;color:#ffffff;font-size:3rem;font-weight:500;line-height:1}' +
  '[data-inlay-prejoin-caption]{position:absolute;inset-inline-start:1rem;bottom:0.875rem;' +
  `margin:0;font-size:0.875rem;line-height:1.25rem;color:${QUIET}}` +
  '[data-inlay-prejoin-switches]{position:absolute;inset-inline:0;bottom:1rem;display:flex;' +
  'justify-content:center;gap:0.625rem;pointer-events:none}' +
  '[data-inlay-prejoin-switches]>*{pointer-events:auto}' +
  '[data-inlay-prejoin-devices]{display:flex;flex-wrap:wrap;gap:0.625rem}' +
  '[data-inlay-prejoin-device]{height:2.75rem;max-width:100%;padding:0 0.875rem;gap:0.75rem;' +
  'border-radius:0.5rem;font-size:0.875rem;font-weight:500}' +
  '[data-inlay-prejoin-device]>span{overflow:hidden;text-overflow:ellipsis}' +
  '[data-inlay-prejoin-trouble]{display:flex;align-items:center;gap:1.25rem;padding:0 1.5rem;' +
  'max-width:30rem;text-align:start}' +
  '[data-inlay-prejoin-trouble]>svg{flex:none}' +
  '[data-inlay-prejoin-trouble] strong{display:block;font-size:1rem;line-height:1.5rem;font-weight:500}' +
  `[data-inlay-prejoin-trouble] span{display:block;font-size:0.875rem;line-height:1.375rem;color:${QUIET}}` +
  '[data-inlay-prejoin] form{flex:0 1 23.75rem;min-width:0;display:grid;gap:0.875rem}' +
  '[data-inlay-prejoin] h2{margin:0;font-size:2rem;line-height:2.5rem;font-weight:600;' +
  'letter-spacing:-0.01em;overflow-wrap:anywhere}' +
  `[data-inlay-prejoin-line]{margin:0;font-size:1rem;line-height:1.5rem;color:${QUIET}}` +
  '[data-inlay-prejoin-head]{display:grid;gap:0.375rem;margin-block-end:0.75rem}' +
  '[data-inlay-prejoin] form input{width:100%;height:3rem;font-size:1.0625rem;border-radius:0.5rem}' +
  '[data-inlay-prejoin] form input:focus-visible{outline:none;border-color:currentColor;' +
  'box-shadow:inset 0 0 0 1px currentColor}' +
  '[data-inlay-prejoin-action]{width:100%;height:3.25rem;border-radius:0.5rem;font-size:1rem;' +
  'font-weight:500}' +
  // The phone: the picture goes from edge to edge, and Join is on the first screen.
  "[data-inlay-prejoin][data-view='narrow']{flex-direction:column;align-items:stretch;" +
  'justify-content:flex-start;gap:0;padding:0}' +
  "[data-view='narrow']>[data-inlay-prejoin-side]{flex:none;max-width:none}" +
  "[data-view='narrow'] [data-inlay-prejoin-picture]{aspect-ratio:auto;" +
  'height:clamp(11rem,42svh,22.5rem);border-width:0 0 1px}' +
  "[data-view='narrow'] [data-inlay-prejoin-face]{width:7rem;height:7rem;font-size:2.5rem}" +
  "[data-view='narrow'] [data-inlay-prejoin-caption]{display:none}" +
  "[data-inlay-prejoin][data-view='narrow'] form{flex:none;padding:1.5rem 1rem 1rem}" +
  "[data-inlay-prejoin][data-view='narrow'] h2{font-size:1.625rem;line-height:2rem}" +
  "[data-view='narrow'] [data-inlay-prejoin-line]{font-size:0.9375rem;line-height:1.375rem}" +
  "[data-view='narrow'] [data-inlay-prejoin-head]{gap:0.125rem;margin-block-end:0.5rem}" +
  "[data-inlay-prejoin][data-view='narrow'] form input{height:3.25rem}" +
  "[data-view='narrow'] [data-inlay-prejoin-action]{height:3.5rem;border-radius:0.75rem}"

// The preview is the own camera, so the user sees it as a mirror does.
const VIDEO_STYLE = htmlSafe(
  'position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; display: block; ' +
    'transform: scaleX(-1)',
)

/** The switches are round buttons on the picture. */
const ROUND = 'width: 3.25rem; height: 3.25rem; padding: 0; border-radius: 50%; '
const SWITCH_ON = htmlSafe(
  `${ROUND}background: var(--foreground); color: var(--background); border: 1px solid var(--foreground)`,
)
// A microphone or a camera that is off is red, so a person sees it before the call.
const SWITCH_OFF = htmlSafe(
  `${ROUND}background: var(--destructive); color: var(--background); border: 1px solid var(--destructive)`,
)
const ROUND_STYLE = htmlSafe(
  `${ROUND}background: var(--background); color: var(--foreground); border: 1px solid var(--border)`,
)

/** For a screen reader only. */
const HIDDEN_STYLE = htmlSafe(
  'position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%)',
)
const FIELD_STYLE = htmlSafe('display: grid; gap: 0.375rem')
const JOIN_STYLE = htmlSafe(
  'background: var(--inlay-meeting-accent, var(--primary)); ' +
    'color: var(--inlay-meeting-accent-foreground, var(--primary-foreground))',
)
const AGAIN_STYLE = htmlSafe('background: transparent; color: inherit')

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
const CHEVRON_DOWN: IconNode = [['path', { d: 'm6 9 6 6 6-6' }]]
const SLIDERS: IconNode = [
  ['path', { d: 'M10 7h10M4 7h2M18 17h2M4 17h10' }],
  ['circle', { cx: 8, cy: 7, r: 2 }],
  ['circle', { cx: 16, cy: 17, r: 2 }],
]

const or = (one: boolean, other: boolean) => one || other
const hasMore = (narrow: boolean, controls: readonly DeviceControl[]) =>
  !narrow && controls.length > 0

/** A control with its device menu: a button below the picture, or a round one on it. */
const DeviceMenu: TOC<{ Args: { control: DeviceControl; round?: boolean } }> = <template>
  <DropdownMenu @placement={{if @round 'top' 'bottom-start'}} as |m|>
    {{#if @round}}
      <Button
        @variant='outline'
        type='button'
        aria-label={{@control.label}}
        title={{@control.label}}
        data-test-inlay-meeting-prejoin-devices={{@control.id}}
        style={{ROUND_STYLE}}
        {{m.trigger}}
      >
        {{#if @control.icon}}<Icon @icon={{@control.icon}} @size={{22}} />{{/if}}
      </Button>
    {{else}}
      <Button
        @variant='outline'
        type='button'
        data-inlay-prejoin-device
        data-test-inlay-meeting-prejoin-devices={{@control.id}}
        {{m.trigger}}
      >
        {{#if @control.icon}}<Icon @icon={{@control.icon}} @size={{18}} />{{/if}}
        <span>{{@control.label}}</span>
        <Icon @icon={{CHEVRON_DOWN}} @size={{16}} />
      </Button>
    {{/if}}
    <m.Content data-inlay-meeting-menu>
      {{#each @control.sections key='id' as |section|}}
        <m.Label>{{section.heading}}</m.Label>
        <m.RadioGroup @value={{section.value}} @onValueChange={{section.choose}} as |group|>
          {{#each section.options key='id' as |option|}}
            <group.Item
              @value={{option.id}}
              data-section={{section.id}}
              data-test-inlay-meeting-prejoin-choice
            >{{option.label}}</group.Item>
          {{/each}}
        </m.RadioGroup>
      {{/each}}
    </m.Content>
  </DropdownMenu>
</template>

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
  @tracked name: string
  /** Changes at each change of the meeting, so the getters read it again. */
  @tracked private changes = 0
  /** True when the picture is above the form: the view has the width of a phone. */
  @tracked narrow = false
  /** True when the browser or the person said no. False when no device answered. */
  @tracked refused = true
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

  setWidth = (width: number) => {
    this.narrow = width < WIDE
  }

  /** What happened to the camera, and what the person can do. */
  get trouble(): { title: string; help: string } {
    const texts = this.texts
    if (!this.refused) return { title: texts.noDevices, help: texts.noDevicesHelp }
    return { title: texts.blocked, help: this.narrow ? texts.blockedHelpPhone : texts.blockedHelp }
  }

  /** The initials in place of the picture. Empty while the person has no name. */
  get face(): string {
    return this.name.trim() === '' ? '' : initials(this.name)
  }

  get faceStyle() {
    return htmlSafe(`background: ${this.args.colour ?? 'var(--inlay-meeting-face, #5b6b74)'}`)
  }

  get joinText(): string {
    return this.blocked ? this.texts.joinWithout : this.texts.join
  }

  // ------------------------------------------------------------------ the device menus

  get #microphoneSection(): DeviceSection {
    return {
      id: 'microphone',
      heading: this.texts.microphone,
      value: this.microphoneId,
      options: this.microphones,
      choose: id => void this.chooseMicrophone(id),
    }
  }

  get #cameraSections(): DeviceSection[] {
    return [
      {
        id: 'camera',
        heading: this.texts.camera,
        value: this.cameraId,
        options: this.cameras,
        choose: id => void this.chooseCamera(id),
      },
      {
        id: 'quality',
        heading: this.texts.quality,
        value: this.quality,
        options: QUALITY_OPTIONS,
        choose: this.chooseQuality,
      },
    ]
  }

  /** The controls below the picture. A phone has one control with each choice. */
  get controls(): DeviceControl[] {
    const microphone = this.audio ? [this.#microphoneSection] : []
    const camera = this.video ? this.#cameraSections : []
    const choices = this.backgroundChoices
    const background: DeviceSection[] = choices
      ? [
          {
            id: 'background',
            heading: this.texts.background,
            value: this.background,
            options: choices,
            choose: this.chooseBackground,
          },
        ]
      : []
    if (this.narrow) {
      const sections = [...microphone, ...camera, ...background]
      return sections.length === 0
        ? []
        : [{ id: 'devices', label: this.texts.devices, icon: SLIDERS, sections }]
    }
    return [
      { id: 'microphone', label: this.chosen.microphone, icon: MICROPHONE, sections: microphone },
      {
        id: 'camera',
        label: [this.chosen.camera, this.chosen.quality].join(', '),
        icon: CAMERA,
        sections: camera,
      },
      {
        id: 'background',
        label: fillText(this.texts.backgroundNow, { value: this.chosen.background.toLowerCase() }),
        icon: undefined,
        sections: background,
      },
    ].filter(({ sections }) => sections.length > 0)
  }

  /** The names of the choices, for the controls and for a test. */
  get chosen(): { microphone: string; camera: string; quality: string; background: string } {
    const label = (options: readonly { id: string; label: string }[] = [], id?: string) =>
      options.find(option => option.id === id)?.label ?? ''
    return {
      microphone: label(this.microphones, this.microphoneId),
      camera: label(this.cameras, this.cameraId),
      quality: label(QUALITY_OPTIONS, this.quality),
      background: label(this.backgroundChoices, this.background),
    }
  }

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
      // The labels of the devices come after the person allows the media.
      const list = await devices.enumerateDevices()
      if (isDestroying(this)) return
      this.#showDevices(list)
    } catch (error) {
      if (isDestroying(this)) return
      this.#blocked(error)
    }
  }

  /** Shows the devices of `list`, and turns on the blur that the person had the last time. */
  #showDevices(list: readonly MeetingDeviceInfo[]) {
    this.cameras = deviceOptions(list, 'videoinput', this.texts.cameraNumber)
    this.microphones = deviceOptions(list, 'audioinput', this.texts.microphoneNumber)
    this.cameraId = this.#idOf(this.video, this.cameras)
    this.microphoneId = this.#idOf(this.audio, this.microphones)
    this.#inUse = { video: this.cameraId, audio: this.microphoneId }
    this.m.devicesReady()
    const kept = readView(this.args.store).effect
    if (kept && this.args.videoEffect && this.video) this.m.blur(kept)
  }

  /** The browser gave no media, or no list: the page shows why. */
  #blocked(error: unknown) {
    this.refused = error instanceof DOMException && error.name === 'NotAllowedError'
    // The browser can give the media and then no list: the person has no preview of them.
    for (const track of [this.video, this.audio]) track?.stop()
    this.video = undefined
    this.audio = undefined
    this.m.devicesBlocked()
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
    // The blur of the preview goes to the new camera.
    if (this.m.wanted) this.m.blur(this.m.wanted)
  }

  /** The camera that runs changes its picture size. A camera that cannot keeps its size. */
  chooseQuality = (quality: string) => {
    if (!isCameraQuality(quality)) return
    this.quality = quality
    void this.video?.applyConstraints(cameraSize(quality)).catch(() => undefined)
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

  /** A second choice of the same level after a refusal tries the blur again. */
  chooseBackground = (id: string) => {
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
      data-inlay-prejoin
      data-view={{if this.narrow 'narrow' 'wide'}}
      data-state={{this.status}}
      aria-labelledby='{{this.id}}-title'
      style={{STYLE}}
      {{watchWidth this.setWidth}}
      ...attributes
    >
      <style>{{CSS}}{{MENU_CSS}}</style>
      <div
        data-inlay-prejoin-side
        data-test-inlay-meeting-prejoin-choices
        data-microphone={{this.chosen.microphone}}
        data-camera={{this.chosen.camera}}
        data-quality={{this.chosen.quality}}
        data-background={{this.chosen.background}}
      >
        <PrejoinPicture @prejoin={{this}} />
        {{#if (hasMore this.narrow this.controls)}}
          <div data-inlay-prejoin-devices>
            {{#each this.controls key='id' as |control|}}
              <DeviceMenu @control={{control}} />
            {{/each}}
          </div>
        {{/if}}
        {{#if this.backgroundNote}}
          <p
            role='status'
            data-test-inlay-meeting-prejoin-background-note
            data-inlay-prejoin-note
            style='margin: 0; padding-inline: 1rem; font-size: 0.875rem'
          >{{this.backgroundNote}}</p>
        {{/if}}
      </div>

      <form {{on 'submit' this.join}}>
        <PrejoinHead @prejoin={{this}} />

        <PrejoinName @prejoin={{this}} />

        <Button
          type='submit'
          data-inlay-prejoin-action
          data-test-inlay-meeting-join
          disabled={{this.asking}}
          style={{JOIN_STYLE}}
        >
          {{this.joinText}}
        </Button>
        <PrejoinAskAgain @prejoin={{this}} />
        {{yield}}
      </form>
    </section>
  </template>
}

/** The picture of the person, and the switches on it. */
const PrejoinPicture: TOC<{ Args: { prejoin: MeetingPrejoin } }> = <template>
  <figure data-inlay-prejoin-picture data-test-inlay-meeting-prejoin-preview>
    {{#if @prejoin.asking}}
      <Spinner @label={{@prejoin.texts.asking}} />
      <p
        data-test-inlay-meeting-message
        data-inlay-prejoin-caption
        role='status'
      >{{@prejoin.texts.asking}}</p>
    {{else if @prejoin.blocked}}
      <PrejoinTrouble @prejoin={{@prejoin}} />
    {{else if @prejoin.preview}}
      <PrejoinPreview @prejoin={{@prejoin}} />
    {{else}}
      {{! What the others see of a person with no picture: the initials. }}
      <PrejoinFace @prejoin={{@prejoin}} />
    {{/if}}
    {{#unless (or @prejoin.asking @prejoin.blocked)}}
      <PrejoinSwitches @prejoin={{@prejoin}} />
    {{/unless}}
  </figure>
</template>

/** The title of the meeting, its time and a note. */
const PrejoinHead: TOC<{ Args: { prejoin: MeetingPrejoin } }> = <template>
  <div data-inlay-prejoin-head>
    <h2 id='{{@prejoin.id}}-title'>
      {{#if @prejoin.meetingInfo}}
        <span data-test-inlay-meeting-prejoin-title>{{@prejoin.meetingInfo.title}}</span>
      {{else}}
        {{@prejoin.texts.prejoinTitle}}
      {{/if}}
    </h2>
    {{#if @prejoin.meetingInfo.when}}
      <p
        data-inlay-prejoin-line
        data-test-inlay-meeting-prejoin-when
      >{{@prejoin.meetingInfo.when}}</p>
    {{/if}}
    {{#if @prejoin.args.note}}
      <p
        data-inlay-prejoin-line
        data-test-inlay-meeting-prejoin-note
        role='status'
      >{{@prejoin.args.note}}</p>
    {{/if}}
  </div>
</template>

/** The name of the person. */
const PrejoinName: TOC<{ Args: { prejoin: MeetingPrejoin } }> = <template>
  <div style={{FIELD_STYLE}}>
    <Label for={{@prejoin.fieldId 'name'}}>{{@prejoin.texts.yourName}}</Label>
    <Input
      id={{@prejoin.fieldId 'name'}}
      data-test-inlay-meeting-name
      autocomplete='name'
      aria-invalid={{if @prejoin.nameMissing 'true'}}
      aria-describedby={{@prejoin.nameProblemId}}
      @value={{@prejoin.name}}
      @onValueChange={{@prejoin.setName}}
    />
    {{#if @prejoin.nameMissing}}
      <p
        id={{@prejoin.nameProblemId}}
        data-test-inlay-meeting-name-problem
        style='margin: 0; font-size: 0.875rem; color: var(--destructive)'
      >
        {{@prejoin.texts.nameProblem}}
      </p>
    {{/if}}
  </div>
</template>

/** The button that asks for the camera and the microphone again. */
const PrejoinAskAgain: TOC<{ Args: { prejoin: MeetingPrejoin } }> = <template>
  {{#if @prejoin.blocked}}
    <Button
      @variant='outline'
      type='button'
      data-inlay-prejoin-action
      data-test-inlay-meeting-ask-again
      aria-busy={{if @prejoin.waiting 'true'}}
      style={{AGAIN_STYLE}}
      {{on 'click' @prejoin.askAgain}}
    >
      {{#if @prejoin.waiting}}<Spinner @label={{@prejoin.texts.asking}} />{{/if}}
      {{@prejoin.texts.askAgain}}
    </Button>
  {{/if}}
</template>

/** The browser gives no camera: the reason, and what to do. */
const PrejoinTrouble: TOC<{ Args: { prejoin: MeetingPrejoin } }> = <template>
  <div data-inlay-prejoin-trouble data-test-inlay-meeting-message role='status'>
    <Icon @icon={{CAMERA_OFF}} @size={{32}} />
    <p style='margin: 0'>
      <strong>{{@prejoin.trouble.title}}</strong>
      <span>{{@prejoin.trouble.help}}</span>
    </p>
  </div>
</template>

/** The camera of the person. */
const PrejoinPreview: TOC<{ Args: { prejoin: MeetingPrejoin } }> = <template>
  <video
    data-test-inlay-meeting-preview
    data-track={{@prejoin.preview.id}}
    data-mirrored='true'
    aria-label={{@prejoin.texts.preview}}
    autoplay
    muted
    playsinline
    style={{VIDEO_STYLE}}
    {{playTrack @prejoin.preview}}
  ></video>
</template>

/** What the others see of a person with no picture: the initials. */
const PrejoinFace: TOC<{ Args: { prejoin: MeetingPrejoin } }> = <template>
  <span
    data-inlay-prejoin-face
    data-test-inlay-meeting-prejoin-face
    style={{@prejoin.faceStyle}}
    aria-hidden='true'
  >
    {{#if @prejoin.face}}
      {{@prejoin.face}}
    {{else}}
      <Icon @icon={{CAMERA_OFF}} @size={{44}} />
    {{/if}}
  </span>
  <figcaption data-inlay-prejoin-caption>
    <span style={{HIDDEN_STYLE}}>{{@prejoin.texts.cameraIsOff}}</span>
    {{@prejoin.texts.seenByOthers}}
  </figcaption>
</template>

/** The switches on the picture. */
const PrejoinSwitches: TOC<{ Args: { prejoin: MeetingPrejoin } }> = <template>
  <div data-inlay-prejoin-switches>
    <PrejoinMicrophone @prejoin={{@prejoin}} />
    <PrejoinCamera @prejoin={{@prejoin}} />
    {{#if @prejoin.narrow}}
      {{#each @prejoin.controls key='id' as |control|}}
        <DeviceMenu @control={{control}} @round={{true}} />
      {{/each}}
    {{/if}}
  </div>
</template>

/** The switch of the microphone. */
const PrejoinMicrophone: TOC<{ Args: { prejoin: MeetingPrejoin } }> = <template>
  {{#if @prejoin.audio}}
    <Toggle
      @variant='outline'
      @pressed={{if @prejoin.microphoneOn false true}}
      @onPressedChange={{@prejoin.setMicrophoneMuted}}
      aria-label={{@prejoin.texts.mute}}
      data-test-inlay-meeting-mute
      style={{if @prejoin.microphoneOn SWITCH_ON SWITCH_OFF}}
    >
      <Icon @icon={{if @prejoin.microphoneOn MICROPHONE MICROPHONE_OFF}} @size={{22}} />
    </Toggle>
  {{/if}}
</template>

/** The switch of the camera. */
const PrejoinCamera: TOC<{ Args: { prejoin: MeetingPrejoin } }> = <template>
  {{#if @prejoin.video}}
    <Toggle
      @variant='outline'
      @pressed={{if @prejoin.cameraOn false true}}
      @onPressedChange={{@prejoin.setCameraOff}}
      aria-label={{@prejoin.texts.cameraOff}}
      data-test-inlay-meeting-camera-off
      style={{if @prejoin.cameraOn SWITCH_ON SWITCH_OFF}}
    >
      <Icon @icon={{if @prejoin.cameraOn CAMERA CAMERA_OFF}} @size={{22}} />
    </Toggle>
  {{/if}}
</template>
