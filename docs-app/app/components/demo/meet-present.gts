// "Present a document on the stage" of the meet page (docs/design/meet-present): the content of
// the Present menu, the bar of the presenter, the stage of the audience and the take-over
// question. The meet page gives each part its state from `MeetMachine`, and sends each click to
// the machine. These parts keep no state of the flow.
import Component from '@glimmer/component'
import { tracked } from '@glimmer/tracking'
import { registerDestructor } from '@ember/destroyable'
import { fn } from '@ember/helper'
import { on } from '@ember/modifier'
import type Owner from '@ember/owner'
import type { TOC } from '@ember/component/template-only'
import { AlertDialog, Avatar, Badge, Button, Icon, Separator } from '@ember-joinery/ember'
import type { IconNode } from '@ember-joinery/ember'
import type { DocHandle } from '@dovetail-ts/crdt'
import { openDoc, views } from '@inlay-ts/core'
import type { MeetingDocument } from '@inlay-ts/core'
import { MeetDocument, kindIcon } from './meet-document.gts'
import { SlidesStage } from './slides.gts'

/** One row of the Present menu: a document of the meeting. */
export interface PresentRow {
  document: MeetingDocument
  /** `Open now`, `Not open` or `Stop presenting`. */
  note: string
  /** True for the document that the workspace shows. */
  open: boolean
  /** True for the document that this person presents. */
  presented: boolean
}

interface PresentMenuSignature {
  Args: {
    rows: readonly PresentRow[]
    /** False when the browser cannot share a screen: the menu has no screen row. */
    canShare: boolean
    /** True while this person shares the screen: the screen row stops the share. */
    sharing: boolean
    screenIcon: IconNode
    onDocument: (document: MeetingDocument) => void
    onScreen: () => void
  }
}

/** The content of the menu "Present to the meeting": the documents, then the screen. */
export const PresentMenu = <template>
  <div class='meet-present' data-test-meet-present-menu>
    <h2 class='meet-present-title' id='meet-present-title'>Present to the meeting</h2>
    <p class='meet-present-lead'>The other people see what you show. They cannot change it while you
      present.</p>
    {{#if @rows.length}}
      <p class='meet-present-group' id='meet-present-documents'>A document of the meeting</p>
      <ul class='meet-present-rows' aria-labelledby='meet-present-documents'>
        {{#each @rows key='document.id' as |row|}}
          <li>
            <Button
              class='meet-present-row'
              @variant='ghost'
              data-open={{if row.open 'true'}}
              data-presented={{if row.presented 'true'}}
              data-test-meet-present-row
              {{on 'click' (fn @onDocument row.document)}}
            >
              <Icon @icon={{kindIcon row.document.kind}} @size={{20}} />
              <span class='meet-present-text'>
                <strong data-test-meet-present-row-title>{{row.document.title}}</strong>
                <span class='meet-present-note' data-test-meet-present-row-note>{{row.note}}</span>
              </span>
            </Button>
          </li>
        {{/each}}
      </ul>
    {{/if}}
    {{#if @canShare}}
      {{#if @rows.length}}<Separator class='meet-present-line' />{{/if}}
      <Button
        class='meet-present-row'
        @variant='ghost'
        data-test-meet-present-screen
        {{on 'click' @onScreen}}
      >
        <Icon @icon={{@screenIcon}} @size={{20}} />
        <span class='meet-present-text'>
          <strong>Your screen or a window</strong>
          <span class='meet-present-note' data-test-meet-present-screen-note>{{if
              @sharing
              'Stop sharing'
              'The browser asks which one'
            }}</span>
        </span>
      </Button>
    {{/if}}
  </div>
</template> satisfies TOC<PresentMenuSignature>

interface PresenterBarSignature {
  Args: {
    /** The title of the presented document. */
    title: string
    /** The names of the other people in the call. */
    audience: readonly string[]
    /** The title of the open tab, when the presenter looks at a different document. */
    away?: string | undefined
    onPresentThis: () => void
    onStop: () => void
  }
}

/** `Ben`, `Ben and Chidi`, `Ben, Chidi and Dara`. */
function namesOf(names: readonly string[]): string {
  if (names.length <= 1) return names[0] ?? ''
  return `${names.slice(0, -1).join(', ')} and ${names.at(-1) ?? ''}`
}

const seeOf = (names: readonly string[]) => (names.length === 1 ? 'sees' : 'see')

/** The bar of the presenter, below the document tabs: what the others see, and Stop presenting. */
export const PresenterBar = <template>
  <div class='meet-presenter-bar' data-test-meet-presenter-bar>
    <span class='meet-presenter-text' data-test-meet-presenter-text>
      <strong>You present {{@title}}.</strong>
      {{#if @away}}
        You look at
        {{@away}}
        now.
      {{else if @audience.length}}
        {{namesOf @audience}}
        {{seeOf @audience}}
        this document. They cannot change it.
      {{else}}
        No other person is in the meeting.
      {{/if}}
    </span>
    {{#if @away}}
      <Button
        @size='sm'
        @variant='outline'
        data-test-meet-present-this
        {{on 'click' @onPresentThis}}
      >Present this document</Button>
    {{/if}}
    <Button @size='sm' data-test-meet-stop-presenting {{on 'click' @onStop}}>Stop presenting</Button>
  </div>
</template> satisfies TOC<PresenterBarSignature>

/** The document that the stage shows. */
export interface Staged {
  document: MeetingDocument
  handle: DocHandle
}

interface StageSignature {
  Args: {
    /** The name of the presenter. */
    presenter: string
    /** The id of the presenter in the meeting and in the documents. */
    presenterUser: string
    /** The title of the presented document. */
    title: string
    /** `opening`, `shown` or `failed`: the StageDocument region of the machine. */
    state: string
    /** The presented document, when the relay gave it. */
    staged: Staged | null
    /** The name of this person. */
    name: string
    onRetry: () => void
  }
}

const firstName = (name: string) => name.trim().split(/\s+/u)[0] ?? ''
const initial = (name: string) => (name.trim()[0] ?? '?').toUpperCase()
const isSlides = (staged: Staged | null) => staged?.document.kind === 'slides'

/**
 * The stage of the audience, in the place of the workspace: a bar that says who presents, and
 * the presented document, read-only. A slides document shows the slide of the presenter. Each
 * other kind shows its content with no tools, and a person cannot change it.
 */
export class Stage extends Component<StageSignature> {
  /** Changes at each change of the deck and of its presence, so the place reads again. */
  @tracked private changes = 0
  #watched: DocHandle | undefined
  #stop: (() => void) | undefined

  constructor(owner: Owner, args: StageSignature['Args']) {
    super(owner, args)
    registerDestructor(this, () => this.#stop?.())
  }

  /** Follows the deck on the stage. A new deck replaces the one before. */
  #watch(staged: Staged | null): void {
    const handle = staged?.document.kind === 'slides' ? staged.handle : undefined
    if (handle === this.#watched) return
    this.#stop?.()
    this.#watched = handle
    if (!handle) return void (this.#stop = undefined)
    const bump = () => void Promise.resolve().then(() => this.changes++)
    const stops = [openDoc(handle, 'slides').onChange(bump), handle.awareness.onChange(bump)]
    this.#stop = () => stops.forEach(stop => stop())
  }

  /**
   * The id of the presenter in the presence of the staged deck. The relay gives each connection
   * its own user id, and the presence has each connection of the room. So the page of the
   * presenter writes the id of the meeting in the field `person` (meet.gts), and the connection
   * of the deck is the one with a slide in its view. Before it is there, the id of the meeting.
   */
  get presenterId(): string {
    const staged = this.args.staged
    this.#watch(staged)
    void this.changes
    if (!staged) return this.args.presenterUser
    const object = (value: unknown): Record<string, unknown> | undefined =>
      typeof value === 'object' && value !== null && !Array.isArray(value)
        ? (value as Record<string, unknown>)
        : undefined
    for (const state of staged.handle.awareness.getStates().values()) {
      if (state['person'] !== this.args.presenterUser) continue
      const id = object(state['user'])?.['id']
      if (typeof id === 'string' && typeof object(state['view'])?.['slide'] === 'string') return id
    }
    return this.args.presenterUser
  }

  /** `Slide 2 of 3`: the slide that the presenter has open. Empty for the other kinds. */
  get place(): string {
    const staged = this.args.state === 'shown' ? this.args.staged : null
    const presenter = this.presenterId
    if (!staged || staged.document.kind !== 'slides') return ''
    const slides = openDoc(staged.handle, 'slides').children(null)
    if (slides.length === 0) return ''
    const view = views(staged.handle.awareness).find(peer => peer.user.id === presenter)?.value
    const slide =
      typeof view === 'object' && view !== null && !Array.isArray(view) ? view['slide'] : undefined
    const at = slides.findIndex(({ id }) => id === slide)
    return `Slide ${at === -1 ? 1 : at + 1} of ${slides.length}`
  }

  <template>
    <div class='meet-stage' data-test-meet-stage data-state={{@state}}>
      <div class='meet-stage-bar' data-test-meet-stage-bar>
        <Avatar class='meet-stage-face' aria-hidden='true' as |a|>
          <a.Fallback>{{initial @presenter}}</a.Fallback>
        </Avatar>
        <span class='meet-stage-text'>
          <strong data-test-meet-stage-title>{{@presenter}} presents {{@title}}</strong>
          {{#if this.place}}
            <span class='meet-stage-note'>
              <span class='meet-stage-wide' aria-hidden='true'> · </span><span
                data-test-meet-stage-place
              >{{this.place}}</span><span class='meet-stage-wide'>
                ·
                {{firstName @presenter}}
                controls the view</span>
            </span>
          {{/if}}
        </span>
        <Badge class='meet-stage-mark' @variant='outline' data-test-meet-stage-mark>View only</Badge>
      </div>
      {{#if @staged}}
        <h3 class='meet-sr'>{{@staged.document.title}}</h3>
        <div
          class='meet-document meet-stage-document'
          data-test-meet-stage-document
          data-kind={{@staged.document.kind}}
        >
          {{#if (isSlides @staged)}}
            <SlidesStage
              @handle={{@staged.handle}}
              @name={{@name}}
              @presenter={{this.presenterId}}
              @person={{@presenterUser}}
            />
          {{else}}
            {{! The read-only form of the kind: a screen reader reads the content, and a person
                cannot change it. The frame of the window does not show (meet.css). }}
            <div class='meet-stage-view'>
              <MeetDocument
                @kind={{@staged.document.kind}}
                @handle={{@staged.handle}}
                @name={{@name}}
                @readOnly={{true}}
              />
            </div>
          {{/if}}
        </div>
      {{else if (isFailed @state)}}
        <div class='meet-stage-message' role='alert' data-test-meet-stage-failed>
          <p>The relay did not give the document.</p>
          <Button @size='sm' @variant='outline' {{on 'click' @onRetry}}>Retry</Button>
        </div>
      {{else}}
        <p class='meet-stage-message' data-test-meet-stage-opening>The document opens.</p>
      {{/if}}
    </div>
  </template>
}

function isFailed(state: string): boolean {
  return state === 'failed'
}

interface TakeOverSignature {
  Args: {
    open: boolean
    /** The name of the presenter. */
    presenter: string
    /** The title of the document to present, or `your screen`. */
    target: string
    onConfirm: () => void
    onCancel: () => void
  }
}

/** The take-over question, above the stage. Cancel and Esc close it. */
export class TakeOver extends Component<TakeOverSignature> {
  /** The dialog closes itself on Cancel, on Esc and on the action: tell the page a close only. */
  setOpen = (open: boolean) => {
    if (!open && this.args.open) this.args.onCancel()
  }

  <template>
    <AlertDialog @open={{@open}} @onOpenChange={{this.setOpen}} as |d|>
      <d.Content class='meet-take-over' data-test-meet-take-over>
        <d.Header>
          <d.Title data-test-meet-take-over-title>{{@presenter}} presents now</d.Title>
          <d.Description data-test-meet-take-over-text>If you present
            {{@target}}, the presentation of
            {{firstName @presenter}}
            stops. Each person then sees
            {{@target}}.</d.Description>
        </d.Header>
        <d.Footer>
          <d.Cancel @size='sm'>Cancel</d.Cancel>
          {{! A plain button: the page closes the question when the machine takes the answer. }}
          <Button @size='sm' data-test-meet-take-over-confirm {{on 'click' @onConfirm}}>Present
            {{@target}}</Button>
        </d.Footer>
      </d.Content>
    </AlertDialog>
  </template>
}
