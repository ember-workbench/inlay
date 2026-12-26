// The controls of the call on the meet page: the bar at the end, and the rail of the workspace.
import type { TOC } from '@ember/component/template-only'
import { fn } from '@ember/helper'
import { on } from '@ember/modifier'
import { Popover, RailButton } from '@ember-joinery/ember'
import {
  CAMERA_QUALITIES,
  MeetingDeviceMenu,
  MeetingMoreMenu,
  REACTION_SYMBOLS,
  meetingTexts,
} from '@inlay-ts/ember'
import type { MeetingCallControls } from '@inlay-ts/ember'
import { REACTIONS } from '@inlay-ts/core'
import { send } from '@switchyard-ts/ember'
import { MeetDevices, MeetMore } from './meet-devices.gts'
import { ICONS } from './meet-icons.ts'
import { PresentMenu } from './meet-present.gts'
import type MeetRoom from './meet.gts'

/** The id of the More control in a small bar. */
export const MORE_ID = 'meet-more-control'

/** The icons of the More menu of a phone. */
const MORE_ICONS = { present: ICONS.share, react: ICONS.react, devices: ICONS.devices }

const TEXTS = meetingTexts(undefined)
/** The reactions of the menu of the React control. */
const REACTION_ITEMS = REACTIONS.map(id => ({
  id,
  label: TEXTS[id],
  symbol: REACTION_SYMBOLS[id],
}))

/** The picture qualities of the camera, for a menu. */
export const QUALITY_OPTIONS = Object.entries(CAMERA_QUALITIES).map(([id, { label }]) => ({
  id,
  label,
}))

/** The microphone, with the menu of its devices. */
const MicrophoneControl: TOC<{ Args: { page: MeetRoom; controls: MeetingCallControls } }> =
  <template>
    <span class='meet-split'>
      <RailButton
        @icon={{if @page.microphoneMuted ICONS.microphoneOff ICONS.microphone}}
        @label={{if @page.microphoneMuted 'Muted' 'Mute'}}
        class={{if @page.microphoneMuted 'meet-off'}}
        aria-label='Mute microphone'
        aria-pressed={{if @page.microphoneMuted 'true' 'false'}}
        data-test-inlay-meeting-mute
        {{on 'click' @page.toggleMicrophone}}
      />
      {{#unless @page.smallBar}}{{#if @controls.microphoneMenu}}
          <MeetingDeviceMenu
            class='meet-devices'
            @menu={{@controls.microphoneMenu}}
            @placement={{@page.reactionsSide}}
          />
        {{/if}}{{/unless}}
    </span>
  </template>

/** The camera, with the menu of its devices. */
const CameraControl: TOC<{ Args: { page: MeetRoom; controls: MeetingCallControls } }> = <template>
  <span class='meet-split'>
    <RailButton
      @icon={{if @page.cameraOff ICONS.cameraOff ICONS.camera}}
      @label='Camera'
      class={{if @page.cameraOff 'meet-off'}}
      aria-label='Turn off camera'
      aria-pressed={{if @page.cameraOff 'true' 'false'}}
      data-test-inlay-meeting-camera-off
      {{on 'click' (fn @page.toggleCamera @controls)}}
    />
    {{#unless @page.smallBar}}{{#if @controls.cameraMenu}}
        <MeetingDeviceMenu
          class='meet-devices'
          @menu={{@controls.cameraMenu}}
          @choice={{@page.qualityChoice}}
          @placement={{@page.reactionsSide}}
        />
      {{/if}}{{/unless}}
  </span>
</template>

/** Present, with the documents and the screen. */
const PresentControl: TOC<{ Args: { page: MeetRoom } }> = <template>
  <Popover @open={{@page.presentOpen}} @onOpenChange={{fn @page.setMenu 'present'}} as |p|>
    {{! On a phone, Present is in the More menu, and this menu is above the bar. }}
    {{#if @page.narrow}}
      <span class='meet-anchor' {{p.anchor}}></span>
    {{else}}
      <RailButton
        @icon={{ICONS.share}}
        @label='Present'
        aria-label='Present'
        aria-pressed={{if @page.presentPressed 'true' 'false'}}
        data-test-meet-present
        {{p.trigger}}
      />
    {{/if}}
    <p.Content
      class='meet-menu meet-present-menu'
      @onCloseAutoFocus={{@page.focusMore}}
      aria-labelledby='meet-present-title'
      @side={{@page.reactionsSide}}
      @align={{if @page.narrow 'end' 'start'}}
      @sideOffset={{11}}
      @alignOffset={{if @page.narrow 0 -12}}
    >
      <PresentMenu
        @rows={{@page.presentRows}}
        @canShare={{@page.canShare}}
        @sharing={{@page.sharing}}
        @screenIcon={{ICONS.share}}
        @onDocument={{@page.present}}
        @onScreen={{@page.presentScreen}}
      />
    </p.Content>
  </Popover>
</template>

/** The hand and the reactions. */
const HandAndReact: TOC<{ Args: { page: MeetRoom } }> = <template>
  <RailButton
    @icon={{ICONS.hand}}
    @label='Hand'
    aria-label='Raise hand'
    aria-pressed={{if @page.handRaised 'true' 'false'}}
    data-test-meet-hand
    {{on 'click' (send @page.m 'toggleHand')}}
  />
  <Popover @open={{@page.reactionsOpen}} @onOpenChange={{fn @page.setMenu 'reactions'}} as |p|>
    {{#if @page.narrow}}
      <span class='meet-anchor' {{p.anchor}}></span>
    {{else}}
      <RailButton @icon={{ICONS.react}} @label='React' data-test-meet-react {{p.trigger}} />
    {{/if}}
    <p.Content
      class='meet-menu meet-reactions-menu'
      @onCloseAutoFocus={{@page.focusMore}}
      aria-label='Reactions'
      @side={{@page.reactionsSide}}
      @sideOffset={{12}}
    >
      <div class='meet-reactions' role='toolbar' aria-label='Reactions'>
        {{#each REACTION_ITEMS as |reaction|}}
          <button
            type='button'
            aria-label={{reaction.label}}
            title={{reaction.label}}
            {{on 'click' (fn @page.react reaction.id)}}
          ><span aria-hidden='true'>{{reaction.symbol}}</span></button>
        {{/each}}
      </div>
      {{#unless @page.narrow}}<p.Arrow class='meet-menu-arrow' />{{/unless}}
    </p.Content>
  </Popover>
</template>

/** More, and on a phone the panel of the devices. */
const MoreControls: TOC<{ Args: { page: MeetRoom; controls: MeetingCallControls } }> = <template>
  {{#if @page.smallBar}}
    <Popover @open={{@page.devicesOpen}} @onOpenChange={{fn @page.setMenu 'devices'}} as |p|>
      <span class='meet-anchor' {{p.anchor}}></span>
      <p.Content
        class='meet-menu meet-devices-menu'
        @onCloseAutoFocus={{@page.focusMore}}
        aria-labelledby='meet-devices-title'
        @side={{@page.reactionsSide}}
        @align='end'
        @sideOffset={{11}}
      >
        <MeetDevices
          @controls={{@controls}}
          @qualities={{QUALITY_OPTIONS}}
          @quality={{@page.quality}}
          @onQuality={{@page.chooseQuality}}
          @onDone={{fn @page.setMenu 'devices' false}}
        />
      </p.Content>
    </Popover>
    <MeetMore
      @controls={{@controls}}
      @open={{@page.moreOpen}}
      @onOpenChange={{fn @page.setMenu 'more'}}
      @phone={{@page.narrow}}
      @placement={{if @page.narrow 'top-end' 'right'}}
      @canReact={{@page.hasMeeting}}
      @rows={{@page.phoneRows}}
      @quality={{@page.qualityLabel}}
      @icons={{MORE_ICONS}}
      @onPresent={{fn @page.openAfterMore 'present'}}
      @onReact={{fn @page.openAfterMore 'reactions'}}
      @onDevices={{fn @page.openAfterMore 'devices'}}
      @onCloseAutoFocus={{@page.moreClosed}}
      as |trigger|
    >
      <RailButton
        id={{MORE_ID}}
        @icon={{ICONS.more}}
        @label='More'
        data-test-inlay-meeting-more
        {{trigger}}
      />
    </MeetMore>
  {{else}}
    <MeetingMoreMenu
      @controls={{@controls}}
      @open={{@page.moreOpen}}
      @onOpenChange={{fn @page.setMenu 'more'}}
      @placement={{@page.reactionsSide}}
      as |trigger|
    >
      <RailButton @icon={{ICONS.more}} @label='More' data-test-inlay-meeting-more {{trigger}} />
    </MeetingMoreMenu>
  {{/if}}
</template>

/** The controls of the call, in the order of the bar. */
export const CallBar: TOC<{ Args: { page: MeetRoom; controls: MeetingCallControls } }> = <template>
  <div class='meet-controls' data-small={{if @page.smallBar 'true'}}>
    <span class='meet-clock' data-test-meet-clock>{{@page.runTime}}</span>
    {{#if @page.hasMicrophone}}<MicrophoneControl @page={{@page}} @controls={{@controls}} />{{/if}}
    {{#if @page.hasCamera}}<CameraControl @page={{@page}} @controls={{@controls}} />{{/if}}
    <PresentControl @page={{@page}} />
    {{#if @page.meeting}}<HandAndReact @page={{@page}} />{{/if}}
    {{#if @page.hasMeeting}}
      <RailButton
        @icon={{ICONS.chat}}
        class='meet-chat'
        @label={{if @page.narrow 'Chat' 'Panel'}}
        aria-pressed={{if @page.panelOpen 'true' 'false'}}
        {{on 'click' (send @page.m 'toggleChat')}}
      />
    {{/if}}
    <MoreControls @page={{@page}} @controls={{@controls}} />
    <RailButton
      class='meet-leave'
      @icon={{ICONS.leave}}
      @label='Leave'
      data-test-inlay-meeting-leave
      {{on 'click' (send @page.m 'leave')}}
    />
  </div>
</template>
