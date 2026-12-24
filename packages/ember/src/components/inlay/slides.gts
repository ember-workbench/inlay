import Component from '@glimmer/component'
import { cached, tracked } from '@glimmer/tracking'
import { isDestroying, registerDestructor } from '@ember/destroyable'
import { fn } from '@ember/helper'
import { on } from '@ember/modifier'
import type Owner from '@ember/owner'
import { Button } from '@ember-joinery/ember'
import { setView, slideField, views } from '@inlay-ts/core'
import type { DocRecord, JsonValue, PresenceAwareness, Records } from '@inlay-ts/core'
import { FollowMachine, FollowState } from '../../follow.ts'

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
  }
  /** The slide that the deck shows, its Tiptap field `slide:<id>`, and its title. */
  Blocks: { default: [slide: DocRecord, field: string, title: string] }
  Element: HTMLElement
}

/** The slide id of a view, or null. A remote view is not trusted. */
function slideOf(view: JsonValue | null | undefined): string | null {
  if (typeof view !== 'object' || view === null || Array.isArray(view)) return null
  return typeof view['slide'] === 'string' ? view['slide'] : null
}

const titleOf = (slide: DocRecord) =>
  typeof slide['title'] === 'string' && slide['title'] !== '' ? slide['title'] : slide.id

/**
 * A deck of slides (FR-7) with follow mode (FR-11, ADR 0002). Each slide is a record with a rank,
 * and the app shows its body in the block, with the Tiptap field `slide:<id>`. Alt+ArrowUp and
 * Alt+ArrowDown move a slide. The deck writes its slide to the awareness field `view`, and can
 * follow the slide of a different person until the user changes slide.
 */
export default class Slides extends Component<SlidesSignature> {
  /** Changes at each change of the slides, the awareness or follow, so the getters read again. */
  @tracked private changes = 0
  /** The id of the slide that the user chose. */
  @tracked private chosen: string | null = null
  readonly machine: FollowMachine
  /** The slide of the last write of the local view, so a write happens only on a change. */
  #written: string | null = null

  constructor(owner: Owner, args: SlidesSignature['Args']) {
    super(owner, args)
    this.machine = args.follow ?? new FollowMachine()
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

  /** True for the stage form of the deck. */
  get staged(): boolean {
    return this.args.presenter !== undefined
  }

  get followControls(): boolean {
    return !this.staged && this.args.followControls !== false
  }

  /** The number of the shown slide in the deck, from 1. */
  get place(): number {
    return this.slides.findIndex(slide => slide.id === this.current?.id) + 1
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
    if (!event.altKey || (event.key !== 'ArrowUp' && event.key !== 'ArrowDown')) return
    const slides = this.slides
    const at = slides.findIndex(slide => slide.id === id)
    const other = slides[at + (event.key === 'ArrowUp' ? -1 : 1)]
    if (!other) return
    event.preventDefault()
    const button = event.currentTarget as HTMLElement
    this.args.slides.move(
      id,
      event.key === 'ArrowUp' ? { before: other.id } : { after: other.id },
      this.args.origin,
    )
    // The move changes the DOM order: keep the focus on the moved slide after the render.
    const list = button.closest('ol')
    setTimeout(() => list?.querySelector<HTMLElement>(`[data-id="${CSS.escape(id)}"]`)?.focus(), 0)
  }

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
      data-test-inlay-slides
      data-state={{if this.following 'following' 'idle'}}
      style='display: grid; gap: 0.75rem'
      ...attributes
    >
      {{#unless this.staged}}
        <ol
          aria-label={{@label}}
          style='display: flex; flex-wrap: wrap; gap: 0.5rem; margin: 0; padding: 0; list-style: none'
        >
          {{#each this.slides key='id' as |slide|}}
            <li>
              <Button
                @variant={{if (this.isCurrent slide) 'default' 'outline'}}
                aria-current={{if (this.isCurrent slide) 'true' 'false'}}
                data-id={{slide.id}}
                data-test-inlay-slides-slide
                {{on 'click' (fn this.choose slide.id)}}
                {{on 'keydown' (fn this.keydown slide.id)}}
              >{{this.titleOf slide}}</Button>
            </li>
          {{/each}}
        </ol>
      {{/unless}}
      {{#if this.current}}
        <div
          data-test-inlay-slides-body
          data-slide={{this.place}}
          data-slides={{this.slides.length}}
        >
          {{yield this.current this.field (this.titleOf this.current)}}
        </div>
      {{/if}}
      {{#if this.showsFollow}}
        <div style='display: flex; flex-wrap: wrap; align-items: center; gap: 0.5rem'>
          {{#each this.people key='clientId' as |peer|}}
            <Button
              @variant='secondary'
              @size='sm'
              data-test-inlay-slides-follow
              {{on 'click' (fn this.follow peer.user.id)}}
            >Follow <span data-test-inlay-slides-person>{{peer.user.name}}</span></Button>
          {{/each}}
          <span role='status' data-test-inlay-slides-status>{{this.status}}</span>
          {{#if this.following}}
            <Button
              @variant='ghost'
              @size='sm'
              data-test-inlay-slides-unfollow
              {{on 'click' this.unfollow}}
            >Stop follow</Button>
          {{/if}}
        </div>
      {{/if}}
    </section>
  </template>
}
