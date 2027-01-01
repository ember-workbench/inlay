import Component from '@glimmer/component'
import { cached, tracked } from '@glimmer/tracking'
import { isDestroying, registerDestructor } from '@ember/destroyable'
import { fn } from '@ember/helper'
import { on } from '@ember/modifier'
import type { TOC } from '@ember/component/template-only'
import type Owner from '@ember/owner'
import { htmlSafe } from '@ember/template'
import { Button, DropdownMenu, Icon } from '@ember-joinery/ember'
import { setView, slideField, views } from '@inlay-ts/core'
import type {
  DocRecord,
  JsonValue,
  PeerUser,
  PresenceAwareness,
  RecordHistory,
  Records,
} from '@inlay-ts/core'
import { attach } from '../../attach.ts'
import { initialsOf } from '../../board.ts'
import { FollowMachine, FollowState } from '../../follow.ts'
import { inkOn } from '../../ink.ts'
import { COPY, DOWN, MORE, TRASH, UP } from '../../slide-icons.ts'
import '../../slides.css'

/** What an app can tell a deck to do (`@onReady`). */
export interface SlidesControls {
  /** Shows the slide `id`, as a click on it does: it also ends follow. */
  choose(id: string): void
}

export interface SlidesSignature {
  Args: {
    /** The slide records: `openDoc(handle, 'slides')`. Each slide can have a `title`. */
    slides: Records
    /** The accessible name of the list of slides. */
    label: string
    /** The awareness of the document. With it, the deck writes its slide and can follow. */
    awareness?: PresenceAwareness
    /** The statechart of follow. The deck makes one when it is absent. */
    follow?: FollowMachine
    /** The origin of each move, for example the undo scope of the person. */
    origin?: unknown
    /**
     * The id of the person who presents the deck. With it, the deck is the stage form: it shows
     * the slide of that person, and it has no list of slides and no follow controls. It needs
     * `@awareness`.
     */
    presenter?: string | undefined
    /** False: the deck has no "Follow" buttons. The default is true. */
    followControls?: boolean | undefined
    /** True: the deck has no menus, and no key and no drag moves or deletes a slide. */
    readOnly?: boolean | undefined
    /**
     * The undo of the person. Give the records of `history.map` as `@slides`. The deck puts each
     * action in one step.
     */
    history?: RecordHistory | undefined
    /**
     * Copies the body of the slide with the first field to the second field. The deck does not
     * know the editor of the bodies, so it has "Duplicate" only with this function.
     */
    copyBody?: ((from: string, to: string) => void) | undefined
    /** Called with the title of a slide after the person deletes it. */
    onDelete?: ((title: string) => void) | undefined
    /** Called one time with the controls of the deck. */
    onReady?: ((controls: SlidesControls) => void) | undefined
  }
  Blocks: {
    /** The slide that the deck shows, its Tiptap field `slide:<id>`, and its title. */
    default: [slide: DocRecord, field: string, title: string]
    /** A small picture of a slide in the list. Without it, the list shows the title. */
    thumbnail: [slide: DocRecord, field: string, title: string]
  }
  Element: HTMLElement
}

/** The slide id of a view, or null. A remote view is not trusted. */
function slideOf(view: JsonValue | null | undefined): string | null {
  if (typeof view !== 'object' || view === null || Array.isArray(view)) return null
  return typeof view['slide'] === 'string' ? view['slide'] : null
}

/** The slide under the pointer of a drag, and the side of it where the dragged slide goes. */
interface Drop {
  id: string
  side: 'before' | 'after'
}

/** The colour is a hex colour (`views` checks it), so it is safe in a style. */
const faceStyle = ({ color }: PeerUser) => htmlSafe(`background: ${color}; color: ${inkOn(color)}`)

/** The value of an attribute that is there only when `on` is true. */
const flag = (on: boolean) => (on ? 'true' : undefined)

const isFirst = (index: number) => index === 0

const titleOf = (slide: DocRecord) =>
  typeof slide['title'] === 'string' && slide['title'] !== '' ? slide['title'] : slide.id

const plusOne = (index: number) => index + 1

/** The menu of one slide: duplicate, move and delete, with the keys that do the same. */
const SlideMenu: TOC<{
  Args: {
    slide: DocRecord
    /** The number of the slide in the deck, from 1. */
    number: number
    first: boolean
    last: boolean
    onDuplicate: ((slide: DocRecord) => void) | undefined
    onShift: (id: string, by: -1 | 1) => void
    onRemove: (id: string) => void
  }
  Element: HTMLAnchorElement | HTMLButtonElement
}> = <template>
  <DropdownMenu @placement='bottom-start' as |m|>
    <Button
      class='inlay-slides-more'
      @variant='ghost'
      @size='icon-sm'
      aria-label='Actions of slide {{@number}}'
      {{m.trigger}}
      ...attributes
    ><Icon @icon={{MORE}} @size={{16}} /></Button>
    <m.Content class='inlay-slides-menu'>
      {{#if @onDuplicate}}
        <m.Item @onSelect={{fn @onDuplicate @slide}}>
          <Icon @icon={{COPY}} @size={{16}} />
          Duplicate
        </m.Item>
      {{/if}}
      <m.Item @disabled={{@first}} @onSelect={{fn @onShift @slide.id -1}}>
        <Icon @icon={{UP}} @size={{16}} />
        Move up
        <m.Shortcut>Alt ↑</m.Shortcut>
      </m.Item>
      <m.Item @disabled={{@last}} @onSelect={{fn @onShift @slide.id 1}}>
        <Icon @icon={{DOWN}} @size={{16}} />
        Move down
        <m.Shortcut>Alt ↓</m.Shortcut>
      </m.Item>
      <m.Separator />
      <m.Item @variant='destructive' @onSelect={{fn @onRemove @slide.id}}>
        <Icon @icon={{TRASH}} @size={{16}} />
        Delete
      </m.Item>
    </m.Content>
  </DropdownMenu>
</template>

/**
 * A deck of slides (FR-7) with follow mode (FR-11, ADR 0002). Each slide is a record with a rank,
 * and the app shows its body in the block, with the Tiptap field `slide:<id>`. Alt+ArrowUp and
 * Alt+ArrowDown move a slide, Delete removes it, and so do the menu of each slide and a drag. The
 * deck writes its slide to the awareness field `view`, and can
 * follow the slide of a different person until the user changes slide.
 */
export default class Slides extends Component<SlidesSignature> {
  /** Changes at each change of the slides, the awareness or follow, so the getters read again. */
  @tracked private changes = 0
  /** The id of the slide that the user chose. */
  @tracked private chosen: string | null = null
  readonly machine: FollowMachine
  /** The id of the slide that the person drags. */
  @tracked private dragged: string | null = null
  @tracked private drop: Drop | null = null
  /** The slide of the last write of the local view, so a write happens only on a change. */
  #written: string | null = null

  constructor(owner: Owner, args: SlidesSignature['Args']) {
    super(owner, args)
    this.machine = args.follow ?? new FollowMachine()
    args.onReady?.({ choose: this.choose })
    // Write the slide soon, so a person can follow a presenter who did not click yet. The write
    // waits for a microtask: a deck that sees this awareness can already be in this render.
    void Promise.resolve().then(() => {
      const first = args.slides.children(null)[0]
      if (first && !this.#written && !isDestroying(this)) this.#write(first.id)
    })
    // Only the handlers below send events to the statechart, and each one changes `changes`.
    const stops = [args.slides.onChange(() => this.changes++)]
    if (args.awareness) stops.push(args.awareness.onChange(() => this.#remote()))
    registerDestructor(this, () => stops.forEach(stop => stop()))
    // The stage form follows the presenter from the start. The follow waits for a microtask,
    // as the write above, because the statechart cannot change in a render.
    if (args.presenter !== undefined)
      void Promise.resolve().then(() => {
        if (!isDestroying(this)) this.#remote()
      })
  }

  /** The deck shows the people to follow. */
  get showsFollow(): boolean {
    return this.args.awareness !== undefined && this.followControls
  }

  /** True: the person can move, copy and delete the slides. */
  get editable(): boolean {
    return !this.staged && this.args.readOnly !== true
  }

  /** True for the stage form of the deck. */
  get staged(): boolean {
    return this.args.presenter !== undefined
  }

  get followControls(): boolean {
    return !this.staged && this.args.followControls !== false
  }

  /** The number of the shown slide in the deck, from 1. */
  get place(): number {
    return this.index + 1
  }

  /** The index of the shown slide in the deck, from 0. */
  get index(): number {
    return this.slides.findIndex(slide => slide.id === this.current?.id)
  }

  @cached
  get slides(): DocRecord[] {
    void this.changes
    return this.args.slides.children(null)
  }

  @cached
  get current(): DocRecord | undefined {
    void this.changes
    const slides = this.slides
    const id = this.following ? slideOf(this.machine.lastView) : this.chosen
    return slides.find(slide => slide.id === id) ?? slides[0]
  }

  get field(): string {
    return this.current ? slideField(this.current.id) : ''
  }

  get following(): boolean {
    void this.changes
    return this.machine.matches(FollowState.Following)
  }

  /** The other people with a slide in their view, one time each. */
  get people() {
    void this.changes
    if (!this.args.awareness) return []
    const seen = new Set<string>()
    return views(this.args.awareness).filter(peer => {
      if (slideOf(peer.value) === null || seen.has(peer.user.id)) return false
      seen.add(peer.user.id)
      return true
    })
  }

  get status(): string {
    void this.changes
    const person = this.people.find(peer => peer.user.id === this.machine.person)
    return this.following && person ? `Following ${person.user.name}` : ''
  }

  titleOf = titleOf
  fieldOf = (slide: DocRecord) => slideField(slide.id)
  isLast = (index: number) => index === this.slides.length - 1

  /** The other people who look at the slide. */
  peopleOn = (slide: DocRecord): PeerUser[] =>
    this.people.flatMap(({ user, value }) => (slideOf(value) === slide.id ? [user] : []))

  isCurrent = (slide: DocRecord) => slide.id === this.current?.id

  choose = (id: string) => {
    if (this.staged) return
    if (this.machine.can.moved) this.machine.moved()
    this.chosen = id
    this.changes++
    // A slide changes only on a click or a key, so the writes stay under 10 each second.
    this.#write(id)
  }

  follow = (person: string) => {
    this.machine.follow(person)
    this.#remote()
  }

  unfollow = () => {
    if (this.machine.can.unfollow) this.machine.unfollow()
    this.changes++
  }

  keydown = (id: string, event: KeyboardEvent) => {
    if (!this.editable) return
    if (event.key === 'Delete' || event.key === 'Backspace') {
      event.preventDefault()
      this.remove(id)
    } else if (event.altKey && (event.key === 'ArrowUp' || event.key === 'ArrowDown')) {
      event.preventDefault()
      this.shift(id, event.key === 'ArrowUp' ? -1 : 1)
    }
  }

  /** One action of the person: one undo takes back all its writes. */
  #step(run: () => void): void {
    if (this.args.history) this.args.history.step(run)
    else run()
  }

  /** The button of the slide gets the focus after the render: the DOM order changes. */
  #focus(id: string | undefined): void {
    const list = this.#list
    if (id === undefined || !list) return
    setTimeout(() => list.querySelector<HTMLElement>(`[data-id="${CSS.escape(id)}"]`)?.focus(), 0)
  }

  /** The element of the list, for the focus. */
  #list: HTMLElement | null = null
  takeList = (list: HTMLElement) => {
    this.#list = list
    return () => (this.#list = null)
  }

  /** Moves a slide one place up (-1) or down (1). */
  shift = (id: string, by: -1 | 1) => {
    const slides = this.slides
    const other = slides[slides.findIndex(slide => slide.id === id) + by]
    if (!other) return
    this.#step(() =>
      this.args.slides.move(
        id,
        by === -1 ? { before: other.id } : { after: other.id },
        this.args.origin,
      ),
    )
    this.#focus(id)
  }

  /** Puts a copy of the slide after it, and shows the copy. */
  duplicate = (slide: DocRecord) => {
    const { id: from, rank: _rank, parent: _parent, ...fields } = slide
    const id = crypto.randomUUID()
    this.#step(() => this.args.slides.put({ ...fields, id }, { after: from }, this.args.origin))
    this.args.copyBody?.(slideField(from), slideField(id))
    this.choose(id)
    this.#focus(id)
  }

  /**
   * Deletes a slide, and shows the next one. The body of the slide stays in the document, so an
   * undo gives the slide back with its text.
   */
  remove = (id: string) => {
    const slides = this.slides
    const at = slides.findIndex(slide => slide.id === id)
    const slide = slides[at]
    if (!slide) return
    const next = slides[at + 1] ?? slides[at - 1]
    if (this.isCurrent(slide) && next) this.choose(next.id)
    this.#step(() => this.args.slides.remove(id, this.args.origin))
    this.#focus(this.current?.id)
    this.args.onDelete?.(titleOf(slide))
  }

  dragStart = (id: string, event: DragEvent) => {
    this.dragged = id
    event.dataTransfer?.setData('text/plain', id)
    if (event.dataTransfer) event.dataTransfer.effectAllowed = 'move'
  }

  /** The dragged slide goes before the slide under the pointer, or after it from its middle. */
  dragOver = (id: string, event: DragEvent) => {
    if (this.dragged === null) return
    event.preventDefault()
    const item = event.currentTarget as HTMLElement
    const box = item.getBoundingClientRect()
    const row = getComputedStyle(item.parentElement ?? item).flexDirection.startsWith('row')
    const past = row
      ? event.clientX > box.left + box.width / 2
      : event.clientY > box.top + box.height / 2
    const side = past ? 'after' : 'before'
    if (this.drop?.id !== id || this.drop.side !== side) this.drop = { id, side }
  }

  dropHere = (event: DragEvent) => {
    const { dragged, drop } = this
    this.dragEnd()
    if (dragged === null || !drop) return
    event.preventDefault()
    if (drop.id === dragged) return
    this.#step(() => this.args.slides.move(dragged, { [drop.side]: drop.id }, this.args.origin))
    this.#focus(dragged)
  }

  dragEnd = () => {
    this.dragged = null
    this.drop = null
  }

  dropOf = (slide: DocRecord) => (this.drop?.id === slide.id ? this.drop.side : undefined)
  isDragged = (slide: DocRecord) => this.dragged === slide.id

  /** Gives the view of the followed person to the statechart, or stops when the person left. */
  #remote(): void {
    this.changes++
    if (!this.args.awareness) return
    // The stage form follows the presenter again when the presenter comes into the document.
    const presenter = this.args.presenter
    if (
      presenter !== undefined &&
      this.machine.person !== presenter &&
      views(this.args.awareness).some(peer => peer.user.id === presenter)
    )
      this.machine.follow(presenter)
    if (!this.machine.matches(FollowState.Following)) return
    const person = views(this.args.awareness).find(peer => peer.user.id === this.machine.person)
    const slide = person ? slideOf(person.value) : null
    if (person && slide !== null) {
      this.machine.view(person.value)
      this.chosen = slide
      // A follower shows the slide of the person, so a person who follows the follower sees it.
      this.#write(slide)
    } else {
      this.machine.left()
    }
  }

  /** Writes the local view when its slide changes. */
  #write(slide: string): void {
    if (!this.args.awareness || slide === this.#written) return
    this.#written = slide
    setView(this.args.awareness, { slide })
  }

  <template>
    <section
      class='inlay-slides'
      data-test-inlay-slides
      data-state={{if this.following 'following' 'idle'}}
      ...attributes
    >
      {{#unless this.staged}}
        <ol class='inlay-slides-list' aria-label={{@label}} {{attach this.takeList}}>
          {{#each this.slides key='id' as |slide index|}}
            <li
              class='inlay-slides-item'
              draggable={{flag this.editable}}
              data-current={{flag (this.isCurrent slide)}}
              data-drop={{this.dropOf slide}}
              data-dragged={{flag (this.isDragged slide)}}
              {{on 'dragstart' (fn this.dragStart slide.id)}}
              {{on 'dragover' (fn this.dragOver slide.id)}}
              {{on 'drop' this.dropHere}}
              {{on 'dragend' this.dragEnd}}
            >
              {{#if (has-block 'thumbnail')}}
                {{! The button is over the picture and has the name of the slide. The words of the
                  picture are too small to read, so they are not in the button. }}
                <span class='inlay-slides-frame'>
                  <span class='inlay-slides-picture' aria-hidden='true'>
                    {{yield slide (this.fieldOf slide) (this.titleOf slide) to='thumbnail'}}
                  </span>
                  <SlideOverButton @slides={{this}} @slide={{slide}} />
                </span>
              {{else}}
                <SlideButton @slides={{this}} @slide={{slide}} />
              {{/if}}
              <SlideFaces @slides={{this}} @slide={{slide}} />
              <SlideItemMenu @slides={{this}} @slide={{slide}} @index={{index}} />
            </li>
          {{/each}}
        </ol>
      {{/unless}}
      {{#if this.current}}
        <div
          class='inlay-slides-body'
          data-test-inlay-slides-body
          data-slide={{this.place}}
          data-slides={{this.slides.length}}
        >
          {{yield this.current this.field (this.titleOf this.current)}}
        </div>
        <SlideFoot @slides={{this}} @slide={{this.current}} />
      {{/if}}
      <SlidePeople @slides={{this}} />
    </section>
  </template>
}

/** The button over the picture of a slide. It has the name of the slide. */
const SlideOverButton: TOC<{ Args: { slides: Slides; slide: Slides['slides'][number] } }> =
  <template>
    <Button
      class='inlay-slides-slide'
      @variant='ghost'
      aria-current={{if (@slides.isCurrent @slide) 'true' 'false'}}
      aria-label={{@slides.titleOf @slide}}
      data-id={{@slide.id}}
      data-title={{@slides.titleOf @slide}}
      data-test-inlay-slides-slide
      {{on 'click' (fn @slides.choose @slide.id)}}
      {{on 'keydown' (fn @slides.keydown @slide.id)}}
    />
  </template>

/** The button of a slide that has no picture. */
const SlideButton: TOC<{ Args: { slides: Slides; slide: Slides['slides'][number] } }> = <template>
  <Button
    class='inlay-slides-slide'
    @variant={{if (@slides.isCurrent @slide) 'default' 'outline'}}
    aria-current={{if (@slides.isCurrent @slide) 'true' 'false'}}
    data-id={{@slide.id}}
    data-title={{@slides.titleOf @slide}}
    data-test-inlay-slides-slide
    {{on 'click' (fn @slides.choose @slide.id)}}
    {{on 'keydown' (fn @slides.keydown @slide.id)}}
  >{{@slides.titleOf @slide}}</Button>
</template>

/** The people who look at a slide. */
const SlideFaces: TOC<{ Args: { slides: Slides; slide: Slides['slides'][number] } }> = <template>
  <span class='inlay-slides-faces'>
    {{#each (@slides.peopleOn @slide) key='id' as |person|}}
      <span
        class='inlay-slides-face'
        style={{faceStyle person}}
        title={{person.name}}
        data-test-inlay-slides-face
      >{{initialsOf person.name}}</span>
    {{/each}}
  </span>
</template>

/** The actions of a slide in the list. */
const SlideItemMenu: TOC<{
  Args: { slides: Slides; slide: Slides['slides'][number]; index: number }
}> = <template>
  {{#if @slides.editable}}
    <SlideMenu
      @slide={{@slide}}
      @number={{plusOne @index}}
      @first={{isFirst @index}}
      @last={{@slides.isLast @index}}
      @onDuplicate={{if @slides.args.copyBody @slides.duplicate}}
      @onShift={{@slides.shift}}
      @onRemove={{@slides.remove}}
      data-test-inlay-slides-menu
    />
  {{/if}}
</template>

/** The number of the slide, and its actions. */
const SlideFoot: TOC<{ Args: { slides: Slides; slide: Slides['slides'][number] } }> = <template>
  {{#if @slides.editable}}
    <div class='inlay-slides-foot' data-test-inlay-slides-foot>
      Slide
      {{@slides.place}}
      of
      {{@slides.slides.length}}
      <SlideMenu
        @slide={{@slide}}
        @number={{@slides.place}}
        @first={{isFirst @slides.index}}
        @last={{@slides.isLast @slides.index}}
        @onDuplicate={{if @slides.args.copyBody @slides.duplicate}}
        @onShift={{@slides.shift}}
        @onRemove={{@slides.remove}}
      />
    </div>
  {{/if}}
</template>

/** The people to follow, and the state of the follow. */
const SlidePeople: TOC<{ Args: { slides: Slides } }> = <template>
  {{#if @slides.showsFollow}}
    <div class='inlay-slides-people'>
      {{#each @slides.people key='clientId' as |peer|}}
        <Button
          @variant='secondary'
          @size='sm'
          data-test-inlay-slides-follow
          {{on 'click' (fn @slides.follow peer.user.id)}}
        >Follow <span data-test-inlay-slides-person>{{peer.user.name}}</span></Button>
      {{/each}}
      <span role='status' data-test-inlay-slides-status>{{@slides.status}}</span>
      {{#if @slides.following}}
        <Button
          @variant='ghost'
          @size='sm'
          data-test-inlay-slides-unfollow
          {{on 'click' @slides.unfollow}}
        >Stop follow</Button>
      {{/if}}
    </div>
  {{/if}}
</template>
