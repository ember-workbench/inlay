// The demo of a deck: the Slides app of the office suite. Each slide is a record with a rank and
// a title. Its body is the Tiptap field `slide:<id>` (FR-7), so two people can type on one slide,
// and a move of a slide does not change its body. A person can follow the slide of another.
import Component from '@glimmer/component'
import { tracked } from '@glimmer/tracking'
import { htmlSafe } from '@ember/template'
import type { SafeString } from '@ember/template'
import { registerDestructor } from '@ember/destroyable'
import { fn } from '@ember/helper'
import { on } from '@ember/modifier'
import type Owner from '@ember/owner'
import { Button, Icon } from '@ember-joinery/ember'
import type { DocHandle } from '@dovetail-ts/crdt'
import { modifier } from 'ember-modifier'
import { RecordHistory, createDoc, openDoc, records, slideField } from '@inlay-ts/core'
import type { DocRecord, JsonObject, JsonValue, Records } from '@inlay-ts/core'
import { FollowMachine, Slides } from '@inlay-ts/ember'
import type { SlidesControls } from '@inlay-ts/ember'
import { DEMO_MAP } from '../../demos/room.ts'
import AppWindow from './app-window.gts'
import { DeckUndo } from './deck-undo.ts'
import { focusOnce } from './focus-once.ts'
import EmptyState, { pasteOf, pastedLines } from './empty-state.gts'
import { PLUS, SLIDES } from './icons.ts'
import DemoRoom from './room.gts'
import { FormatToolbar, RichText } from './rich-text.gts'
import {
  bullets,
  copyRichText,
  drawRichText,
  paragraph,
  RichTextState,
  writeRichText,
} from './rich-text-state.ts'
import UndoMessage from './undo-message.gts'
import { onUndoKey } from './undo-key.ts'
import './slides-app.css'

const SLIDES_ENGINES = ['yjs'] as const

const SAMPLE = [
  {
    id: 'intro',
    title: 'Intro',
    body: [
      paragraph('Two people edit this deck at the same time.'),
      bullets('Type on a slide: the other window shows the text', 'Choose a slide in the list'),
    ],
  },
  {
    id: 'plan',
    title: 'Plan',
    body: [
      paragraph('The initials on a small slide are the people who look at it.'),
      bullets('Open the menu of a slide to copy, move or delete it', 'Drag a slide to move it'),
    ],
  },
  {
    id: 'ship',
    title: 'Ship',
    body: [
      paragraph('Click New slide to add a slide at the end of the deck.'),
      bullets('Alt+ArrowUp and Alt+ArrowDown move a slide'),
    ],
  },
]

export function seedSlides(handle: DocHandle): void {
  createDoc(handle, 'slides')
  handle.map(DEMO_MAP).set('title', 'Launch deck')
  const slides = openDoc(handle, 'slides')
  for (const { id, title, body } of SAMPLE) {
    slides.put({ id, title })
    writeRichText(handle, slideField(id), { type: 'doc', content: body })
  }
}

const EMPTY_BODY = { type: 'doc', content: [{ type: 'paragraph' }] }

/** Draws the text of a slide, with no editor. */
const richTextPicture = modifier(
  (element: HTMLElement, [handle, field]: [handle: DocHandle, field: string]) =>
    drawRichText(element, handle, field),
)

/** The focus goes to the title of a new slide, with its text selected. */
const startInTitle = modifier((input: HTMLInputElement, [slide]: [string | undefined]) => {
  if (focusOnce(input, slide)) input.select()
})

const titleOf = (slide: DocRecord) => (typeof slide['title'] === 'string' ? slide['title'] : '')

/**
 * The presence field of the pointer on a slide. The field `cursor` is the caret of the text
 * editor, so the pointer has a field of its own.
 */
const POINTER = 'pointer'

/**
 * Writes the place of the pointer on the slide to the presence of the document, as fractions of
 * the width and the height of the slide. The stage of each other person shows it. With `on`
 * false it writes nothing.
 */
const sharePointer = modifier((slide: HTMLElement, [handle, on]: [DocHandle, boolean]) => {
  if (!on) return
  let frame = 0
  const move = (event: PointerEvent) => {
    cancelAnimationFrame(frame)
    frame = requestAnimationFrame(() => {
      const box = slide.getBoundingClientRect()
      if (box.width === 0 || box.height === 0) return
      handle.awareness.setLocalStateField(POINTER, {
        x: Math.round(((event.clientX - box.left) / box.width) * 1000) / 1000,
        y: Math.round(((event.clientY - box.top) / box.height) * 1000) / 1000,
      })
    })
  }
  const leave = () => {
    cancelAnimationFrame(frame)
    handle.awareness.setLocalStateField(POINTER, null)
  }
  slide.addEventListener('pointermove', move)
  slide.addEventListener('pointerleave', leave)
  return () => {
    slide.removeEventListener('pointermove', move)
    slide.removeEventListener('pointerleave', leave)
    cancelAnimationFrame(frame)
    // Ember can remove the modifier in the middle of a render, and the components that show the
    // presence must not change then.
    queueMicrotask(leave)
  }
})

interface SlidesPaneArgs {
  handle: DocHandle
  name: string
  /** False: the deck has no "Follow" buttons. The meet page shows a presentation on its stage. */
  followControls?: boolean
  /** True: the pane writes the place of the pointer on the slide, for the stage of the others. */
  pointer?: boolean
}

export class SlidesPane extends Component<{ Args: SlidesPaneArgs }> {
  readonly follow = new FollowMachine()
  readonly slides: Records
  readonly history: RecordHistory
  readonly text: RichTextState
  readonly undoing: DeckUndo
  @tracked count: number
  /** The title of the slide that this person deleted last, while its message shows. */
  @tracked deleted: string | null = null
  /** The id of the slide that this person added last: its title takes the focus. */
  @tracked added: string | null = null
  #deck: SlidesControls | null = null
  /** The field of the slide that shows. */
  #field = ''

  constructor(owner: Owner, args: SlidesPaneArgs) {
    super(owner, args)
    this.history = new RecordHistory(openDoc(args.handle, 'slides').map)
    this.slides = records(this.history.map)
    this.text = new RichTextState({ onEdit: () => this.undoing.textChanged() })
    this.undoing = new DeckUndo(this.history, this.text)
    this.count = this.slides.children(null).length
    const stops = [
      this.slides.onChange(() => (this.count = this.slides.children(null).length)),
      this.history.onChange(change => this.undoing.slidesChanged(change)),
    ]
    registerDestructor(this, () => stops.forEach(stop => stop()))
  }

  get status(): string {
    return this.count === 1 ? '1 slide' : `${this.count} slides`
  }

  get empty(): boolean {
    return this.count === 0
  }

  takeDeck = (deck: SlidesControls) => (this.#deck = deck)

  /** Puts a slide with an empty body at the end. The id is unique, so two people each keep theirs. */
  #put(title: string): string {
    const id = crypto.randomUUID()
    this.slides.put({ id, title })
    writeRichText(this.args.handle, slideField(id), EMPTY_BODY)
    return id
  }

  /** Adds a slide at the end, and shows it with its title selected: the person can type. */
  addSlide = () => {
    const id = this.history.step(() => this.#put(`Slide ${this.count + 1}`))
    this.added = id
    this.#deck?.choose(id)
  }

  /** In an empty deck, a pasted outline makes a slide of each line. */
  paste = (event: ClipboardEvent) => {
    const text = this.empty ? pasteOf(event) : null
    if (text === null) return
    event.preventDefault()
    this.history.step(() => pastedLines(text).forEach(line => this.#put(line)))
  }

  /** Writes only the title, so a parallel move of the slide stays. */
  rename = (slide: DocRecord, event: Event) => {
    this.slides.setField(slide.id, 'title', (event.target as HTMLInputElement).value)
  }

  /** The id of a slide that this person added last, so its title takes the focus one time. */
  addedOf = (slide: DocRecord) => (slide.id === this.added ? slide.id : undefined)

  copyBody = (from: string, to: string) => copyRichText(this.args.handle, from, to)

  showDeleted = (title: string) => (this.deleted = title)
  endMessage = () => (this.deleted = null)

  undo = () => {
    this.undoing.undo()
    this.endMessage()
  }

  /** The Undo of the message takes back the delete, also when the person typed after it. */
  undoDelete = () => {
    this.history.undo()
    this.endMessage()
  }

  redo = () => this.undoing.redo()

  keydown = (event: KeyboardEvent) => onUndoKey(event, this)

  /** A different slide has a different editor: the text of the slide before it has no undo now. */
  fieldShown = modifier((_: HTMLElement, [field]: [string]) => {
    if (this.#field && this.#field !== field) this.undoing.opened()
    this.#field = field
  })

  <template>
    <AppWindow @app='Slides' @handle={{@handle}} @status={{this.status}}>
      <:toolbar>
        <div class='demo-slides-tools deck-tools'>
          <Button class='deck-add' @variant='ghost' @size='sm' {{on 'click' this.addSlide}}>
            <Icon @icon={{PLUS}} @size={{16}} />
            New slide
          </Button>
          {{#unless this.empty}}
            <span class='deck-line' aria-hidden='true'></span>
            <FormatToolbar
              @state={{this.text}}
              @label='Format of {{@name}}'
              @undo={{this.undo}}
              @redo={{this.redo}}
            />
          {{/unless}}
        </div>
      </:toolbar>
      <:default>
        <div
          class='deck-app'
          role='group'
          aria-label='Slides of {{@name}}'
          tabindex='-1'
          {{on 'keydown' this.keydown}}
          {{on 'paste' this.paste}}
        >
          {{#if this.empty}}
            <EmptyState
              @icon={{SLIDES}}
              @title='No slides yet'
              @hint='Start with a title, or paste an outline to get a slide per line'
              @action='New slide'
              @onStart={{this.addSlide}}
            />
          {{else}}
            <Slides
              class='deck'
              @slides={{this.slides}}
              @label='Deck of {{@name}}'
              @awareness={{@handle.awareness}}
              @follow={{this.follow}}
              @followControls={{@followControls}}
              @history={{this.history}}
              @copyBody={{this.copyBody}}
              @onDelete={{this.showDeleted}}
              @onReady={{this.takeDeck}}
            >
              <:thumbnail as |slide field title|>
                <span class='deck-picture' aria-hidden='true'>
                  <span class='deck-picture-title'>{{title}}</span>
                  <span class='deck-picture-text' {{richTextPicture @handle field}}></span>
                </span>
              </:thumbnail>
              <:default as |slide field|>
                <div
                  class='demo-slide deck-slide'
                  {{sharePointer @handle (if @pointer true false)}}
                  {{this.fieldShown field}}
                >
                  <input
                    class='demo-slide-title'
                    aria-label='Slide title'
                    placeholder='Title'
                    autocomplete='off'
                    value={{titleOf slide}}
                    {{startInTitle (this.addedOf slide)}}
                    {{on 'input' (fn this.rename slide)}}
                  />
                  <RichText
                    @state={{this.text}}
                    @handle={{@handle}}
                    @field={{field}}
                    @label='Slide of {{@name}}'
                  />
                </div>
              </:default>
            </Slides>
          {{/if}}
          {{#if this.deleted}}
            <UndoMessage
              @what={{this.deleted}}
              @onUndo={{this.undoDelete}}
              @onEnd={{this.endMessage}}
            />
          {{/if}}
        </div>
      </:default>
    </AppWindow>
  </template>
}

interface SlidesStageArgs {
  handle: DocHandle
  name: string
  /** The id of the presenter in the presence of the document, for the slide. */
  presenter: string
  /** The id of the presenter in the meeting: the presence field `person` has it. */
  person: string
}

/** A number of a remote presence state from 0 to 1, or undefined. A remote state is not trusted. */
const fraction = (value: unknown): number | undefined =>
  typeof value === 'number' && Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : undefined

const isObject = (value: JsonValue | undefined): value is JsonObject =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

/** The pointer in the state of a person, or undefined. A remote state is not trusted. */
function pointerOf(state: JsonObject): { style: SafeString; name: string } | undefined {
  const { [POINTER]: pointer, user } = state
  if (!isObject(pointer) || !isObject(user) || typeof user['name'] !== 'string') return undefined
  const x = fraction(pointer['x'])
  const y = fraction(pointer['y'])
  if (x === undefined || y === undefined) return undefined
  return {
    style: htmlSafe(`left: ${(x * 100).toFixed(1)}%; top: ${(y * 100).toFixed(1)}%`),
    name: user['name'].trim().split(/\s+/)[0] ?? '',
  }
}

/**
 * The deck on the stage of the meet page: the slide of the presenter, read-only, with the
 * pointer of the presenter. It has no window, no tools and no list of slides.
 */
export class SlidesStage extends Component<{ Args: SlidesStageArgs }> {
  readonly text = new RichTextState({ readOnly: true })
  readonly slides: Records
  /** Changes at each change of the presence of the document. */
  @tracked private changes = 0

  constructor(owner: Owner, args: SlidesStageArgs) {
    super(owner, args)
    this.slides = openDoc(args.handle, 'slides')
    registerDestructor(
      this,
      args.handle.awareness.onChange(() => this.changes++),
    )
  }

  /** The pointer of the presenter: its place on the slide and the first name. */
  get pointer(): { style: SafeString; name: string } | undefined {
    void this.changes
    for (const state of this.args.handle.awareness.getStates().values()) {
      const pointer = state['person'] === this.args.person ? pointerOf(state) : undefined
      if (pointer) return pointer
    }
    return undefined
  }

  <template>
    <Slides
      class='demo-deck meet-stage-deck'
      @slides={{this.slides}}
      @label='Deck of {{@name}}'
      @awareness={{@handle.awareness}}
      @presenter={{@presenter}}
      as |slide field|
    >
      <div class='demo-slide meet-stage-slide'>
        <input class='demo-slide-title' aria-label='Slide title' readonly value={{titleOf slide}} />
        <RichText
          @state={{this.text}}
          @handle={{@handle}}
          @field={{field}}
          @label='Slide of {{@name}}'
        />
        {{#if this.pointer}}
          <span
            class='meet-stage-pointer'
            aria-hidden='true'
            style={{this.pointer.style}}
            data-test-meet-stage-pointer
          >
            <svg viewBox='0 0 24 24' width='20' height='20'><path d='M5 3l14 7-6 2-2 6z' /></svg>
            <span>{{this.pointer.name}}</span>
          </span>
        {{/if}}
      </div>
    </Slides>
  </template>
}

export const SlidesDemo = <template>
  <DemoRoom @kind='slides' @seed={{seedSlides}} @engines={{SLIDES_ENGINES}} as |handle name|>
    <SlidesPane @handle={{handle}} @name={{name}} />
  </DemoRoom>
</template>
