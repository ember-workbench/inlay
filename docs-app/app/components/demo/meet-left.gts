// The screen of the meet page after a call: which meeting it was, who is still there, and the
// documents of the meeting for as long as the room is open.
import type { TOC } from '@ember/component/template-only'
import { fn } from '@ember/helper'
import { on } from '@ember/modifier'
import { Button, Icon } from '@ember-joinery/ember'
import type { MeetingDocument } from '@inlay-ts/core'
import { kindIcon, kindTitle } from './meet-document.gts'
import { namesOf } from './meet-present.gts'

/** How long the relay keeps a room open: 24 hours (`ROOM_LIFETIME_MS` of relay/src/rooms.ts). */
export const ROOM_LIFETIME_MS = 24 * 60 * 60 * 1000

/**
 * The time at which the relay closes a room, by the rule of relay/src/rooms.ts: 24 hours after the
 * room opened, or 24 hours after the planned end of its meeting, whichever is later. The relay
 * knows a planned end only when the room has a short link. Undefined when the page cannot know it.
 */
export function roomEnd(
  { opened, plannedEnd }: { opened: number | undefined; plannedEnd: number | undefined },
  now: number,
): number | undefined {
  if (opened !== undefined) return Math.max(opened, plannedEnd ?? 0) + ROOM_LIFETIME_MS
  // The room opened before now. So a planned end that is still to come is the later one.
  return plannedEnd !== undefined && plannedEnd >= now ? plannedEnd + ROOM_LIFETIME_MS : undefined
}

/** `Sun Dec 27, 3:41 AM`, in the time zone of the browser, as each time on this page. */
export function dayAndTime(at: number, timeZone?: string): string {
  const part = (options: Intl.DateTimeFormatOptions) =>
    new Date(at).toLocaleString('en-US', { ...options, timeZone })
  return `${part({ weekday: 'short' })} ${part({ month: 'short', day: 'numeric' })}, ${part({ hour: 'numeric', minute: '2-digit' })}`
}

/** What the screen after the call says about the room. */
export function roomNote(end: number | undefined, closed: boolean): string {
  if (closed) return 'The room is closed, so its documents are not here any more.'
  return end === undefined
    ? 'The room closes 24 hours after it opened.'
    : `The room is open until ${dayAndTime(end)}.`
}

const stillThere = (people: readonly string[]) =>
  people.length === 0 ? '' : `${namesOf(people)} ${people.length === 1 ? 'is' : 'are'} still there.`

/** The kind and the size: `Board, 5 cards`, `Doc`. */
const line = (countOf: (document: MeetingDocument) => string, document: MeetingDocument) =>
  [kindTitle(document.kind), countOf(document)].filter(Boolean).join(', ')

export interface LeftSignature {
  Args: {
    /** The name of the meeting, or an empty text for a room with no name of its own. */
    title: string
    /** The other people who are in the meeting now. */
    people: readonly string[]
    documents: readonly MeetingDocument[]
    /** What is in a document, for example `5 cards`, or an empty text. */
    countOf: (document: MeetingDocument) => string
    /** The relay gave no call, so the person did not leave. */
    unavailable: boolean
    /** The relay closed the room. */
    closed: boolean
    /** Until when the room is open. */
    note: string
    onJoin: () => void
    /** Joins the room again, with the document in the workspace. */
    onOpen: (document: MeetingDocument) => void
    onStart: () => void
  }
}

const heading = (title: string, unavailable: boolean) =>
  unavailable ? 'The call is not available' : `You left ${title || 'the meeting'}`

export const Left: TOC<LeftSignature> = <template>
  <section class='meet-left' data-test-meet-left aria-labelledby='meet-left-title'>
    <h2 id='meet-left-title'>{{heading @title @unavailable}}</h2>
    <p class='meet-left-line'>
      {{#if @unavailable}}The relay gave no call to this page.{{/if}}
      Your camera and microphone are off.
      {{#unless @closed}}{{stillThere @people}}{{/unless}}
    </p>
    <div class='meet-left-actions'>
      {{#unless @closed}}
        <Button {{on 'click' @onJoin}}>Join again</Button>
      {{/unless}}
      <Button @variant='outline' {{on 'click' @onStart}}>Start a new meeting</Button>
    </div>
    <div class='meet-left-room'>
      {{#if @documents.length}}
        <h3>Documents from this meeting</h3>
        <ul>
          {{#each @documents key='id' as |document|}}
            <li data-test-meet-left-document>
              <Icon @icon={{kindIcon document.kind}} @size={{24}} />
              <p>
                <strong>{{document.title}}</strong>
                <span>{{line @countOf document}}</span>
              </p>
              <Button
                @variant='outline'
                aria-label='Open {{document.title}}'
                {{on 'click' (fn @onOpen document)}}
              >Open</Button>
            </li>
          {{/each}}
        </ul>
      {{/if}}
      <p class='meet-left-note' data-test-meet-left-note>{{@note}}</p>
    </div>
  </section>
</template>
