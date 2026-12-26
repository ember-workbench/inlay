// The menus of the call bar on a phone (step 1 of the design audit): More, which has Present, React
// and the devices, and the panel "Devices and background". A wide window has a control for Present
// and for React, and the devices are at the arrows of the microphone and of the camera.
import Component from '@glimmer/component'
import type Owner from '@ember/owner'
import { on } from '@ember/modifier'
import type { TOC } from '@ember/component/template-only'
import { DropdownMenu, Icon, Label, NativeSelect } from '@ember-joinery/ember'
import type { DropdownMenuBlockParams, IconNode } from '@ember-joinery/ember'
import type { DeviceMenuModel, MeetingCallControls } from '@inlay-ts/ember'

const hasNone = (microphone: unknown, camera: unknown) => !microphone && !camera

/** One choice of a native select. */
interface Choice {
  id: string
  label: string
}

/** A row of the page in the More menu. */
export interface MoreRow {
  label: string
  icon: IconNode
  run: () => void
}

interface MoreSignature {
  Args: {
    controls: MeetingCallControls
    open: boolean
    onOpenChange: (open: boolean) => void
    /** Where the menu opens: above the bar of a phone, or beside the rail. */
    placement: 'top-end' | 'right'
    /** True in a phone, where the bar has no control for Present and React. */
    phone: boolean
    /** True when the meeting is there, so the person can react. */
    canReact: boolean
    /** More rows of the page. */
    rows: readonly MoreRow[]
    /** The picture quality, for example `720p`. Empty with no camera. */
    quality: string
    icons: { present: IconNode; react: IconNode; devices: IconNode }
    onPresent: () => void
    onReact: () => void
    onDevices: () => void
    /** The menu closed, and is going to give the focus back to its control. */
    onCloseAutoFocus: (event: Event) => void
  }
  Blocks: { default: [trigger: DropdownMenuBlockParams['trigger']] }
}

const hidesSelf = (controls: MeetingCallControls) =>
  controls.moreItems.filter(({ name }) => name === controls.texts.hideSelf)
const others = (controls: MeetingCallControls) =>
  controls.moreItems.filter(({ name }) => name !== controls.texts.hideSelf)

/** The More menu of the bar of a phone, and of the rail of a low window. */
export const MeetMore: TOC<MoreSignature> = <template>
  <DropdownMenu @placement={{@placement}} @open={{@open}} @onOpenChange={{@onOpenChange}} as |m|>
    {{yield m.trigger}}
    <m.Content
      data-inlay-meeting-menu
      class='meet-more'
      data-test-meet-more
      @onCloseAutoFocus={{@onCloseAutoFocus}}
    >
      {{#if @phone}}
        <m.Item @onSelect={{@onPresent}} data-test-meet-more-present>
          <Icon @icon={{@icons.present}} />
          Present
        </m.Item>
        {{#if @canReact}}
          <m.Item @onSelect={{@onReact}} data-test-meet-more-react>
            <Icon @icon={{@icons.react}} />
            React
          </m.Item>
        {{/if}}
      {{/if}}
      {{#each (hidesSelf @controls) key='name' as |item|}}
        <m.CheckboxItem
          @checked={{item.on}}
          @disabled={{item.disabled}}
          @onCheckedChange={{item.toggle}}
        >
          <Icon @icon={{item.icon}} />
          {{item.name}}
        </m.CheckboxItem>
      {{/each}}
      <m.Item @onSelect={{@onDevices}} data-test-meet-more-devices>
        <Icon @icon={{@icons.devices}} />
        Devices and background
        <span class='meet-more-value'>{{@quality}}</span>
      </m.Item>
      {{#each @rows key='label' as |row|}}
        <m.Item @onSelect={{row.run}} data-test-meet-more-row>
          <Icon @icon={{row.icon}} />
          {{row.label}}
        </m.Item>
      {{/each}}
      <m.Separator />
      {{#each (others @controls) key='name' as |item|}}
        <m.CheckboxItem
          @checked={{item.on}}
          @disabled={{item.disabled}}
          @onCheckedChange={{item.toggle}}
        >
          <Icon @icon={{item.icon}} />
          {{item.name}}
        </m.CheckboxItem>
      {{/each}}
    </m.Content>
  </DropdownMenu>
</template>

interface FieldSignature {
  Args: {
    name: string
    label: string
    value: string | undefined
    choices: readonly Choice[]
    onChoose: (id: string) => void
  }
}

const DeviceField: TOC<FieldSignature> = <template>
  <div class='meet-device-field'>
    <Label for='meet-device-{{@name}}'>{{@label}}</Label>
    <NativeSelect id='meet-device-{{@name}}' @value={{@value}} @onValueChange={{@onChoose}} as |s|>
      {{#each @choices key='id' as |choice|}}
        <s.Option @value={{choice.id}}>{{choice.label}}</s.Option>
      {{/each}}
    </NativeSelect>
  </div>
</template>

interface DevicesSignature {
  Args: {
    controls: MeetingCallControls
    qualities: readonly Choice[]
    quality: string
    onQuality: (quality: string) => void
    onDone: () => void
  }
}

/** The devices of the call on a phone: each choice is a native select, which a finger can hit. */
export class MeetDevices extends Component<DevicesSignature> {
  constructor(owner: Owner, args: DevicesSignature['Args']) {
    super(owner, args)
    // The browser gives the list of the devices when the panel opens.
    this.microphone?.opened(true)
    this.camera?.opened(true)
  }

  get microphone(): DeviceMenuModel | undefined {
    return this.args.controls.microphoneMenu
  }

  get camera(): DeviceMenuModel | undefined {
    return this.args.controls.cameraMenu
  }

  <template>
    <div class='meet-device-panel' data-test-meet-devices>
      <h2 class='meet-device-title' id='meet-devices-title'>Devices and background</h2>
      {{#if this.microphone}}
        <DeviceField
          @name='microphone'
          @label={{this.microphone.heading}}
          @value={{this.microphone.value}}
          @choices={{this.microphone.devices}}
          @onChoose={{this.microphone.choose}}
        />
        {{#if this.microphone.speakers.length}}
          <DeviceField
            @name='speaker'
            @label={{this.microphone.speakerHeading}}
            @value={{this.microphone.speakerId}}
            @choices={{this.microphone.speakers}}
            @onChoose={{this.microphone.chooseSpeaker}}
          />
        {{/if}}
      {{/if}}
      {{#if this.camera}}
        <DeviceField
          @name='camera'
          @label={{this.camera.heading}}
          @value={{this.camera.value}}
          @choices={{this.camera.devices}}
          @onChoose={{this.camera.choose}}
        />
        <DeviceField
          @name='quality'
          @label='Picture quality'
          @value={{@quality}}
          @choices={{@qualities}}
          @onChoose={{@onQuality}}
        />
        {{#if this.camera.background}}
          <DeviceField
            @name='background'
            @label={{this.camera.background.heading}}
            @value={{this.camera.background.value}}
            @choices={{this.camera.background.options}}
            @onChoose={{this.camera.background.choose}}
          />
        {{/if}}
      {{/if}}
      {{#if (hasNone this.microphone this.camera)}}
        <p class='meet-device-none'>You joined with no camera and no microphone.</p>
      {{/if}}
      <button type='button' class='meet-device-done' {{on 'click' @onDone}}>Done</button>
    </div>
  </template>
}
