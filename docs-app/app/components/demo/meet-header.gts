// The parts of the header of the meet page.
import type { TOC } from '@ember/component/template-only'
import { on } from '@ember/modifier'
import { Button, Icon } from '@ember-joinery/ember'
import { ICONS } from './meet-icons.ts'
import type MeetRoom from './meet.gts'

const not = (value: unknown) => !value
const and = (a: unknown, b: unknown) => Boolean(a) && Boolean(b)

/** The mark of Inlay or the brand of the room, and the name of the meeting. */
export const HeaderTitle: TOC<{ Args: { page: MeetRoom } }> = <template>
  <h1>
    {{#if @page.brand}}
      <span class='meet-mark meet-brand' data-test-meet-brand>{{@page.brand}}</span>
    {{else}}
      <span class='meet-mark'>Inlay</span>
    {{/if}}
    {{#if @page.inCall}}
      <span class='meet-title' data-test-meet-title>{{@page.meetingTitle}}</span>
    {{else if (and @page.ready (and @page.meetingWhen (not @page.hasLeft)))}}
      <span class='meet-title' data-test-meet-title>{{@page.meetingTitle}}</span>
      <span class='meet-when' data-test-meet-when>{{@page.meetingWhen}}</span>
    {{else if @page.leftTitle}}
      <span class='meet-title' data-test-meet-title>{{@page.leftTitle}}</span>
    {{/if}}
  </h1>
</template>

/** The people of the call, who presents, and if a transcript is on. */
export const CallState: TOC<{ Args: { page: MeetRoom } }> = <template>
  <p class='meet-state'>
    <span
      class='meet-people {{if @page.onStage "meet-wide"}}'
      data-test-meet-people
    >{{@page.peopleLabel}}</span>
    {{#if @page.onStage}}
      {{! A phone has no room for the bar of the stage: the header says who presents. }}
      <span
        class='meet-people meet-phone'
        data-test-meet-phone-presenter
      >{{@page.presenterFirstName}}
        is presenting
        {{@page.presentedTitle}}</span>
    {{/if}}
    {{#if @page.meeting}}
      {{! In each mode, also with the panel closed: a person must know it before they
                      say something that is private. }}
      <span
        class='meet-transcript-state'
        data-state={{if @page.transcribing 'on' 'off'}}
        data-test-meet-transcript-state
      >Transcript {{if @page.transcribing 'on' 'off'}}</span>
    {{/if}}
  </p>
</template>

/** The control of the light and the dark mode. */
export const SchemeControl: TOC<{ Args: { page: MeetRoom } }> = <template>
  <Button
    class='meet-scheme'
    @variant='outline'
    @size='icon'
    aria-label={{if @page.dark 'Use the light mode' 'Use the dark mode'}}
    title={{if @page.dark 'Use the light mode' 'Use the dark mode'}}
    {{on 'click' @page.toggleScheme}}
  >
    <Icon @icon={{if @page.dark ICONS.sun ICONS.moon}} @size={{18}} />
  </Button>
</template>
