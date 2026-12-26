// The documents of the workspace of the meet page: each kind that a person can start, with its
// icon and its first content, the start menu, and the pane that shows a document of a kind.
import type { TOC } from '@ember/component/template-only'
import { fn } from '@ember/helper'
import { on } from '@ember/modifier'
import { Icon } from '@ember-joinery/ember'
import type { IconNode } from '@ember-joinery/ember'
import type { DocHandle } from '@dovetail-ts/crdt'
import { createDoc } from '@inlay-ts/core'
import type { Kind } from '@inlay-ts/core'
import type { PollDraft } from '@inlay-ts/ember'
import { DEMO_MAP } from '../../demos/room.ts'
import { DocsPane, seedDocs } from './docs.gts'
import { BOARD, SHEETS, SLIDES } from './icons.ts'
import { BoardAppPane, MapPane, seedMap } from './rich.gts'
import { seedSheet } from './sheet.gts'
import { SheetPane } from './sheet-pane.gts'
import {
  CodePane,
  FormPane,
  OutlinePane,
  PollPane,
  seedCode,
  seedForm,
  seedOutline,
} from './simple.gts'
import { SlidesPane, seedSlides } from './slides.gts'
import { WhiteboardPane, seedWhiteboard } from './whiteboard.gts'

const path = (d: string) => ['path', { d }] as const

// The icons have the shapes of `lucide`, drawn here because the docs app does not depend on it.
const OUTLINE: IconNode = [
  path('M21 12h-8'),
  path('M21 6H8'),
  path('M21 18h-8'),
  path('M3 6v4c0 1.1.9 2 2 2h3'),
  path('M3 10v6c0 1.1.9 2 2 2h3'),
]
const WHITEBOARD: IconNode = [
  ['rect', { x: 3, y: 3, width: 8, height: 8, rx: 2 }] as const,
  path('M7 11v4a2 2 0 0 0 2 2h4'),
  ['rect', { x: 13, y: 13, width: 8, height: 8, rx: 2 }] as const,
]
const CODE: IconNode = [path('m16 18 6-6-6-6'), path('m8 6-6 6 6 6')]
const MAP: IconNode = [
  path('M20 10c0 5-5.5 10.2-7.4 11.8a1 1 0 0 1-1.2 0C9.5 20.2 4 15 4 10a8 8 0 0 1 16 0'),
  ['circle', { cx: 12, cy: 10, r: 3 }] as const,
]
const POLL: IconNode = [
  path('M3 3v16a2 2 0 0 0 2 2h16'),
  path('M7 16h8'),
  path('M7 11h12'),
  path('M7 6h3'),
]
const TEXT: IconNode = [
  path('M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z'),
  path('M14 2v4a2 2 0 0 0 2 2h4'),
  path('M10 9H8'),
  path('M16 13H8'),
  path('M16 17H8'),
]
const FORM: IconNode = [
  path('m3 17 2 2 4-4'),
  path('m3 7 2 2 4-4'),
  path('M13 6h8'),
  path('M13 12h8'),
  path('M13 18h8'),
]

/** A kind of document that a person can start in the workspace. */
export interface MeetKind {
  id: Kind
  title: string
  /** What the document is for, in a few words. */
  hint: string
  icon: IconNode
  /** Writes the first content of a new document. */
  seed: (handle: DocHandle) => void
}

export const MEET_KINDS: readonly MeetKind[] = [
  {
    id: 'text',
    title: 'Doc',
    hint: 'Text with headings',
    icon: TEXT,
    seed: handle => {
      createDoc(handle, 'text')
      seedDocs(handle)
    },
  },
  {
    id: 'board',
    title: 'Board',
    hint: 'Cards in lanes',
    icon: BOARD,
    seed: handle => {
      createDoc(handle, 'board')
      handle.map(DEMO_MAP).set('title', 'Board')
    },
  },
  { id: 'slides', title: 'Slides', hint: 'A deck to present', icon: SLIDES, seed: seedSlides },
  { id: 'sheet', title: 'Sheet', hint: 'Cells and formulas', icon: SHEETS, seed: seedSheet },
  { id: 'outline', title: 'Outline', hint: 'A list with levels', icon: OUTLINE, seed: seedOutline },
  {
    id: 'whiteboard',
    title: 'Whiteboard',
    hint: 'Boxes and arrows',
    icon: WHITEBOARD,
    seed: seedWhiteboard,
  },
  { id: 'code', title: 'Code', hint: 'One file for all', icon: CODE, seed: seedCode },
  { id: 'map', title: 'Map', hint: 'Points and areas', icon: MAP, seed: seedMap },
  {
    id: 'poll',
    title: 'Poll',
    hint: 'One question, one vote',
    icon: POLL,
    // No question: the person writes it in the form of the poll.
    seed: handle => {
      createDoc(handle, 'poll')
      handle.map(DEMO_MAP).set('title', 'Poll')
    },
  },
  { id: 'form', title: 'Form', hint: 'Answers in fields', icon: FORM, seed: seedForm },
]

export const meetKind = (id: string): MeetKind | undefined =>
  MEET_KINDS.find(kind => kind.id === id)

/** The name of a kind, for example `Board`. */
export const kindTitle = (id: string): string => meetKind(id)?.title ?? 'Document'

export const kindIcon = (id: string): IconNode => meetKind(id)?.icon ?? BOARD

const lower = (text: string) => text.toLowerCase()

/** The start menu: one control for each kind, with its icon, its name and what it is for. */
export const MeetStart = <template>
  <ul class='meet-start' aria-label='Kinds of document' ...attributes>
    {{#each MEET_KINDS as |kind|}}
      <li>
        <button
          type='button'
          class='meet-start-kind'
          aria-label='New {{lower kind.title}}'
          {{on 'click' (fn @onStart kind.id)}}
        >
          <span class='meet-start-icon'><Icon @icon={{kind.icon}} @size={{28}} /></span>
          <span class='meet-start-name'>{{kind.title}}</span>
          <span class='meet-start-hint'>{{kind.hint}}</span>
        </button>
      </li>
    {{/each}}
  </ul>
</template> satisfies TOC<{ Args: { onStart: (kind: string) => void }; Element: HTMLUListElement }>

const is = (kind: string, id: Kind) => kind === id

/** The document of `handle`, in the pane of its kind. */
export const MeetDocument = <template>
  <div class='meet-document' data-test-meet-document data-kind={{@kind}}>
    {{#if (is @kind 'text')}}
      <DocsPane @handle={{@handle}} @name={{@name}} @readOnly={{@readOnly}} />
    {{else if (is @kind 'board')}}
      <BoardAppPane @handle={{@handle}} @name={{@name}} @readOnly={{@readOnly}} />
    {{else if (is @kind 'slides')}}
      <SlidesPane
        @handle={{@handle}}
        @name={{@name}}
        @followControls={{false}}
        @pointer={{@presenting}}
      />
    {{else if (is @kind 'sheet')}}
      <SheetPane @handle={{@handle}} @label='Sheet of {{@name}}' @readOnly={{@readOnly}} />
    {{else if (is @kind 'outline')}}
      <OutlinePane @handle={{@handle}} @name={{@name}} @readOnly={{@readOnly}} />
    {{else if (is @kind 'whiteboard')}}
      <WhiteboardPane
        @handle={{@handle}}
        @label='Whiteboard of {{@name}}'
        @readOnly={{@readOnly}}
      />
    {{else if (is @kind 'code')}}
      <CodePane @handle={{@handle}} @name={{@name}} @readOnly={{@readOnly}} />
    {{else if (is @kind 'map')}}
      <MapPane @handle={{@handle}} @label='Map of {{@name}}' @readOnly={{@readOnly}} />
    {{else if (is @kind 'poll')}}
      <PollPane
        @handle={{@handle}}
        @name={{@name}}
        @readOnly={{@readOnly}}
        @showVoters={{true}}
        @draft={{@pollDraft}}
        @onAnnounce={{@onPollStart}}
      />
    {{else if (is @kind 'form')}}
      <FormPane @handle={{@handle}} @name={{@name}} @readOnly={{@readOnly}} />
    {{/if}}
  </div>
</template> satisfies TOC<{
  Args: {
    kind: string
    handle: DocHandle
    name: string
    /** True while this person presents the document: the others see the pointer on a slide. */
    presenting?: boolean
    /**
     * True on the stage of the audience: each kind shows its content, and a person cannot change
     * it. A screen reader reads the content. Slides has its own stage form (`SlidesStage`).
     */
    readOnly?: boolean
    /** The draft of the person for a poll. The page keeps it while the person is on other tabs. */
    pollDraft?: PollDraft | undefined
    /** Tells the others in the chat that a poll started. */
    onPollStart?: ((question: string) => void) | undefined
  }
}>
