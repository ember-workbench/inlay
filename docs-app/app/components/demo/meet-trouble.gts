// The one pattern for trouble on the meet page: an icon beside a title and a line, with one action
// at the right. The page and the call use it for each notice.
import { on } from '@ember/modifier'
import { Button, Icon } from '@ember-joinery/ember'
import type { IconNode } from '@ember-joinery/ember'
import type { TOC } from '@ember/component/template-only'
import type { MeetingCallNotice, MeetingCallNoticeKind } from '@inlay-ts/ember'

export interface TroubleSignature {
  Args: {
    icon: IconNode
    title: string
    /** What it means for the person, or what the person can do. */
    line?: string | undefined
  }
  Element: HTMLDivElement
  Blocks: {
    /** The one action, at the right. */
    default: []
  }
}

export const Trouble: TOC<TroubleSignature> = <template>
  <div class='meet-trouble' data-test-meet-trouble ...attributes>
    <Icon @icon={{@icon}} @size={{28}} />
    <p class='meet-trouble-text'>
      <strong>{{@title}}</strong>
      {{#if @line}}<span>{{@line}}</span>{{/if}}
    </p>
    {{yield}}
  </div>
</template>

const path = (d: string) => ['path', { d }] as const

const CAMERA: IconNode = [
  ['rect', { x: 2, y: 6, width: 14, height: 12, rx: 2 }],
  path('m16 10 6-3v10l-6-3'),
]
const TRANSCRIPT: IconNode = [
  ['rect', { x: 4, y: 3, width: 16, height: 18, rx: 1 }],
  path('M8 8h8'),
  path('M8 12h8'),
  path('M8 16h5'),
]
export const RECONNECT: IconNode = [
  path('M20 11a8 8 0 0 0-14-5L3 9'),
  path('M3 4v5h5'),
  path('M4 13a8 8 0 0 0 14 5l3-3'),
  path('M21 20v-5h-5'),
]

/** The title of each notice of the call that shows as a row of trouble. */
const TITLES: Partial<Record<MeetingCallNoticeKind, string>> = {
  device: 'Your camera or microphone did not change',
  effect: 'The background did not change',
  transcript: 'Your words do not go into the transcript',
  transcribing: 'Your words go into the transcript',
}
const titleOf = (kind: MeetingCallNoticeKind) => TITLES[kind]
const iconOf = (kind: MeetingCallNoticeKind) =>
  kind === 'transcribing' || kind === 'transcript' ? TRANSCRIPT : CAMERA
const or = (a: string | undefined, b: string) => a || b
const is = (kind: MeetingCallNoticeKind, ...kinds: MeetingCallNoticeKind[]) => kinds.includes(kind)

/**
 * A notice of `<MeetingCall>` on this page. The page itself says that the call reconnects, and that
 * the room is full. "Joining the meeting." is no trouble: it is a short label on the tiles.
 */
export const CallNotice = <template>
  {{#if (is @notice.kind 'transcribing')}}
    <Trouble
      class='meet-transcribing'
      role='status'
      data-test-inlay-meeting-transcribing
      @icon={{iconOf @notice.kind}}
      @title={{or (titleOf @notice.kind) ''}}
      @line={{@notice.text}}
    >
      {{#if @onStop}}
        <Button
          @variant='outline'
          aria-label='Stop the transcript'
          {{on 'click' @onStop}}
        >Stop</Button>
      {{/if}}
    </Trouble>
  {{else if (titleOf @notice.kind)}}
    <Trouble
      class='meet-call-trouble'
      role='alert'
      data-test-inlay-meeting-message
      @icon={{iconOf @notice.kind}}
      @title={{or (titleOf @notice.kind) ''}}
      @line={{@notice.text}}
    >
      {{#if @notice.retry}}
        <Button @variant='outline' {{on 'click' @notice.retry}}>Try again</Button>
      {{/if}}
    </Trouble>
  {{else if (is @notice.kind 'joining')}}
    <p class='meet-call-state' role='status' data-test-inlay-meeting-message>{{@notice.text}}</p>
  {{/if}}
</template> satisfies TOC<{
  Args: {
    notice: MeetingCallNotice
    /** Stops the transcript of the meeting. Only a host has it. */
    onStop?: (() => void) | undefined
  }
}>
