// The call in one pane of the meeting demo: the camera check, then the call view. Ana uses the
// camera of the computer. Ben uses a test pattern, because two panes of one page cannot both
// use the one camera. The meet page has one pane (`solo`), which uses the camera.
import Component from '@glimmer/component'
import { tracked } from '@glimmer/tracking'
import { registerDestructor } from '@ember/destroyable'
import { service } from '@ember/service'
import type Owner from '@ember/owner'
import type { Meeting } from '@inlay-ts/core'
import { Alert } from '@ember-joinery/ember'
import { MeetingCall, MeetingPrejoin } from '@inlay-ts/ember'
import type { MeetingDevices, MeetingTexts, PrejoinChoice } from '@inlay-ts/ember'
import { paneCall, testPatternDevices } from '../../demos/call.ts'
import type { CallPlace, PaneCall } from '../../demos/call.ts'
import type DemoMediaService from '../../services/demo-media.ts'

const COLORS: Record<string, string> = { Ana: '#1d4ed8', Ben: '#b91c1c' }
const GRAY = '#52525b'

export interface DemoMeetingCallSignature {
  Args: {
    /** The name of the person of the pane: `Ana` or `Ben`. */
    name: string
    /** The id of the person in the meeting. */
    user: string
    meeting?: Meeting
    /** Where the call goes now. The pane reads it when the person joins. */
    place: () => CallPlace
    /** True: the only pane of the page. It uses the camera and the default texts. */
    solo?: boolean
    /** The layout of the call view at the start. */
    layout?: 'grid' | 'speaker'
    /**
     * Called when the person joins, with the name of the person and whether the call has a
     * camera or a microphone of this person.
     */
    onJoined?: (name: string, captures: boolean) => void
    /** Called when the person leaves the call. */
    onLeft?: () => void
  }
}

export default class DemoMeetingCall extends Component<DemoMeetingCallSignature> {
  @service('demo-media') declare media: DemoMediaService

  @tracked current: PaneCall | null = null

  /** Ana uses the camera of the computer, and Ben a test pattern. */
  readonly devices: MeetingDevices | undefined

  constructor(owner: Owner, args: DemoMeetingCallSignature['Args']) {
    super(owner, args)
    this.devices =
      args.solo || args.name === 'Ana'
        ? this.media.devices
        : testPatternDevices(args.name, COLORS[args.name] ?? GRAY)
    registerDestructor(this, () => this.#stop())
  }

  /** Each pane has its own names, so the two landmarks of the page differ. */
  get texts(): Partial<MeetingTexts> {
    if (this.args.solo) return {}
    return {
      prejoinTitle: `Check the camera and the microphone of ${this.args.name}`,
      people: `The call of ${this.args.name}`,
    }
  }

  join = (choice: PrejoinChoice) => {
    const user = { id: this.args.user, name: choice.name, color: COLORS[this.args.name] ?? GRAY }
    const current = paneCall(this.args.place(), user)
    this.#tracks = [choice.audio, choice.video].filter(track => track !== undefined)
    if (choice.audio) current.call.publish('audio', choice.audio)
    if (choice.video) current.call.publish('video', choice.video)
    current.call.mute('audio', !choice.microphone)
    current.call.mute('video', !choice.camera)
    current.call.join()
    this.current = current
    this.args.onJoined?.(choice.name, this.#tracks.length > 0)
  }

  leave = () => {
    this.#stop()
    this.args.onLeft?.()
  }

  #tracks: MediaStreamTrack[] = []

  #stop(): void {
    this.current?.stop()
    this.current = null
    for (const track of this.#tracks) track.stop()
    this.#tracks = []
  }

  <template>
    {{#if this.current}}
      <MeetingCall
        @call={{this.current.call}}
        @name={{@name}}
        @nameOf={{this.current.nameOf}}
        @devices={{this.devices}}
        @layout={{@layout}}
        @meeting={{@meeting}}
        @user={{@user}}
        @onLeave={{this.leave}}
        @texts={{this.texts}}
      />
    {{else if this.devices}}
      <MeetingPrejoin
        @devices={{this.devices}}
        @name={{@name}}
        @onJoin={{this.join}}
        @texts={{this.texts}}
      />
    {{else}}
      <Alert data-test-demo-no-camera as |a|>
        <a.Description>This browser gives no camera to this page. Open the page over HTTPS.</a.Description>
      </Alert>
    {{/if}}
  </template>
}
