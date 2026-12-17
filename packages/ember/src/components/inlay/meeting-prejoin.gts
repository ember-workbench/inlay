import Component from '@glimmer/component'
import { tracked } from '@glimmer/tracking'
import { isDestroying, registerDestructor } from '@ember/destroyable'
import { on } from '@ember/modifier'
import { guidFor } from '@ember/object/internals'
import { htmlSafe } from '@ember/template'
import type Owner from '@ember/owner'
import { Alert, Button, Input, Label, NativeSelect, Spinner, Toggle } from '@ember-joinery/ember'
import { deviceOptions, meetingTexts } from '../../meeting.ts'
import type { DeviceOption, MeetingDevices, MeetingTexts } from '../../meeting.ts'
import { playTrack } from '../../media.ts'
import { roomWhen } from '../../setup.ts'
import type { Meeting } from '@inlay-ts/core'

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
  }
  Element: HTMLElement
}

type Status = 'asking' | 'ready' | 'blocked'

const STYLE = htmlSafe(
  'display: grid; gap: 1rem; padding: 1rem; max-width: 40rem; ' +
    'font-family: var(--inlay-meeting-font, inherit); ' +
    'background: var(--inlay-meeting-background, var(--background)); ' +
    'color: var(--inlay-meeting-foreground, var(--foreground)); ' +
    'border-radius: var(--inlay-meeting-radius, var(--radius))',
)

const VIDEO_STYLE = htmlSafe(
  'width: 100%; aspect-ratio: 16 / 9; object-fit: cover; background: var(--muted); ' +
    'border-radius: var(--inlay-meeting-radius, var(--radius))',
)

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

  @tracked status: Status = 'asking'
  @tracked cameras: DeviceOption[] = []
  @tracked microphones: DeviceOption[] = []
  @tracked cameraId: string | undefined
  @tracked microphoneId: string | undefined
  @tracked video: MediaStreamTrack | undefined
  @tracked audio: MediaStreamTrack | undefined
  @tracked cameraOn = true
  @tracked microphoneOn = true
  @tracked name: string
  @tracked nameMissing = false
  /** Changes at each change of the meeting, so the getters read it again. */
  @tracked private changes = 0
  #joined = false

  constructor(owner: Owner, args: MeetingPrejoinSignature['Args']) {
    super(owner, args)
    this.name = args.name ?? ''
    const stop = args.meeting?.onChange(() => this.changes++)
    if (stop) registerDestructor(this, stop)
    registerDestructor(this, () => {
      if (!this.#joined) for (const track of [this.video, this.audio]) track?.stop()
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

  get asking(): boolean {
    return this.status === 'asking'
  }

  get blocked(): boolean {
    return this.status === 'blocked'
  }

  get preview(): MediaStreamTrack | undefined {
    return this.cameraOn ? this.video : undefined
  }

  get nameProblemId(): string | undefined {
    return this.nameMissing ? `${this.id}-name-problem` : undefined
  }

  fieldId = (field: string) => `${this.id}-${field}`

  async start() {
    const { devices } = this.args
    try {
      const stream = await devices.getUserMedia({ audio: true, video: true })
      if (isDestroying(this)) {
        for (const track of stream.getTracks()) track.stop()
        return
      }
      this.video = stream.getVideoTracks()[0]
      this.audio = stream.getAudioTracks()[0]
      // The labels of the devices come after the person allows the media.
      const list = await devices.enumerateDevices()
      if (isDestroying(this)) return
      this.cameras = deviceOptions(list, 'videoinput', this.texts.cameraNumber)
      this.microphones = deviceOptions(list, 'audioinput', this.texts.microphoneNumber)
      this.cameraId = this.#idOf(this.video, this.cameras)
      this.microphoneId = this.#idOf(this.audio, this.microphones)
      this.status = 'ready'
    } catch {
      if (!isDestroying(this)) this.status = 'blocked'
    }
  }

  /** The id of the device of `track`, or the first device. */
  #idOf(track: MediaStreamTrack | undefined, options: DeviceOption[]): string | undefined {
    const id = track?.getSettings().deviceId
    return options.find(option => option.id === id)?.id ?? options[0]?.id
  }

  /**
   * Asks for the device `id` of `kind`. When the browser refuses it (another app uses it, or it
   * went away), the picker and the preview keep the device before it.
   */
  async #choose(kind: 'audio' | 'video', id: string): Promise<MediaStreamTrack | undefined> {
    const before = kind === 'video' ? this.cameraId : this.microphoneId
    this.#setId(kind, id)
    try {
      const stream = await this.args.devices.getUserMedia({ [kind]: { deviceId: { exact: id } } })
      const next = kind === 'video' ? stream.getVideoTracks()[0] : stream.getAudioTracks()[0]
      if (isDestroying(this)) {
        next?.stop()
        return undefined
      }
      return next
    } catch {
      if (!isDestroying(this)) this.#setId(kind, before)
      return undefined
    }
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
  }

  chooseMicrophone = async (id: string) => {
    const next = await this.#choose('audio', id)
    if (!next) return
    this.audio?.stop()
    next.enabled = this.microphoneOn
    this.audio = next
  }

  setMicrophoneMuted = (muted: boolean) => {
    this.microphoneOn = !muted
    if (this.audio) this.audio.enabled = !muted
  }

  setCameraOff = (off: boolean) => {
    this.cameraOn = !off
    if (this.video) this.video.enabled = !off
  }

  setName = (value: string) => {
    this.name = value
    if (value.trim() !== '') this.nameMissing = false
  }

  join = (event: Event) => {
    event.preventDefault()
    if (this.name.trim() === '') {
      this.nameMissing = true
      document.getElementById(this.fieldId('name'))?.focus()
      return
    }
    this.#joined = true
    this.args.onJoin({
      name: this.name.trim(),
      audio: this.audio,
      video: this.video,
      microphone: this.audio !== undefined && this.microphoneOn,
      camera: this.video !== undefined && this.cameraOn,
      microphoneId: this.audio ? this.microphoneId : undefined,
      cameraId: this.video ? this.cameraId : undefined,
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
        <div data-test-inlay-meeting-prejoin-meeting>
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
      <h2 id='{{this.id}}-title' style='margin: 0; font-size: 1.25rem; font-weight: 600'>
        {{this.texts.prejoinTitle}}
      </h2>

      {{#if this.asking}}
        <p
          data-test-inlay-meeting-message
          role='status'
          style='display: flex; align-items: center; gap: 0.5rem; margin: 0'
        >
          <Spinner @label={{this.texts.asking}} />
          <span aria-hidden='true'>{{this.texts.asking}}</span>
        </p>
      {{/if}}
      {{#if this.blocked}}
        <Alert data-test-inlay-meeting-message role='status' as |a|>
          <a.Description>{{this.texts.blocked}}</a.Description>
        </Alert>
      {{/if}}

      {{#if this.preview}}
        <video
          data-test-inlay-meeting-preview
          data-track={{this.preview.id}}
          aria-label={{this.texts.preview}}
          autoplay
          muted
          playsinline
          style={{VIDEO_STYLE}}
          {{playTrack this.preview}}
        ></video>
      {{else if this.video}}
        <p
          style='display: grid; place-items: center; margin: 0; aspect-ratio: 16 / 9; background: var(--muted); color: var(--foreground); border-radius: var(--inlay-meeting-radius, var(--radius))'
        >
          {{this.texts.cameraIsOff}}
        </p>
      {{/if}}

      <form style='display: grid; gap: 0.75rem' {{on 'submit' this.join}}>
        {{#if this.video}}
          <div style='display: grid; gap: 0.375rem'>
            <Label for={{this.fieldId 'camera'}}>{{this.texts.camera}}</Label>
            <NativeSelect
              id={{this.fieldId 'camera'}}
              data-test-inlay-meeting-camera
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
        {{/if}}
        {{#if this.audio}}
          <div style='display: grid; gap: 0.375rem'>
            <Label for={{this.fieldId 'microphone'}}>{{this.texts.microphone}}</Label>
            <NativeSelect
              id={{this.fieldId 'microphone'}}
              data-test-inlay-meeting-microphone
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
        {{/if}}

        {{#if this.audio}}
          <div style='display: flex; flex-wrap: wrap; gap: 0.5rem'>
            <Toggle
              @variant='outline'
              @pressed={{if this.microphoneOn false true}}
              @onPressedChange={{this.setMicrophoneMuted}}
              data-test-inlay-meeting-mute
            >
              {{this.texts.mute}}
            </Toggle>
            {{#if this.video}}
              <Toggle
                @variant='outline'
                @pressed={{if this.cameraOn false true}}
                @onPressedChange={{this.setCameraOff}}
                data-test-inlay-meeting-camera-off
              >
                {{this.texts.cameraOff}}
              </Toggle>
            {{/if}}
          </div>
        {{else if this.video}}
          <div>
            <Toggle
              @variant='outline'
              @pressed={{if this.cameraOn false true}}
              @onPressedChange={{this.setCameraOff}}
              data-test-inlay-meeting-camera-off
            >
              {{this.texts.cameraOff}}
            </Toggle>
          </div>
        {{/if}}

        <div style='display: grid; gap: 0.375rem'>
          <Label for={{this.fieldId 'name'}}>{{this.texts.yourName}}</Label>
          <Input
            id={{this.fieldId 'name'}}
            data-test-inlay-meeting-name
            autocomplete='name'
            aria-invalid={{if this.nameMissing 'true'}}
            aria-describedby={{this.nameProblemId}}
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

        <div>
          <Button
            type='submit'
            data-test-inlay-meeting-join
            disabled={{this.asking}}
            style='background: var(--inlay-meeting-accent, var(--primary)); color: var(--inlay-meeting-accent-foreground, var(--primary-foreground)); border-radius: var(--inlay-meeting-radius, var(--radius))'
          >
            {{this.texts.join}}
          </Button>
        </div>
      </form>
    </section>
  </template>
}
