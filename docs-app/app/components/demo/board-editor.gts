// The editor of one card of the Board app, beside the card: the title, the lane, the owner, the due
// date, the tags and Delete. Each change writes only its field (ADR 0013), so a parallel change of
// a different field stays.
import Component from '@glimmer/component'
import { tracked } from '@glimmer/tracking'
import { fn } from '@ember/helper'
import { on } from '@ember/modifier'
import { guidFor } from '@ember/object/internals'
import { htmlSafe } from '@ember/template'
import { Button, Icon, NativeSelect } from '@ember-joinery/ember'
import { modifier } from 'ember-modifier'
import type { PeerUser } from '@inlay-ts/core'
import { cardTags, initialsOf, safeColor, tagField } from '@inlay-ts/ember'
import type { BoardPalette } from '@inlay-ts/ember'
import type { Board, Card } from '@inlay-ts/lattice'
import { beside } from './beside.ts'
import { LANES, ownersOf, tagNamed, tagsOf } from './board-data.ts'
import { focusOnce } from './focus-once.ts'
import { CLOSE, TRASH } from './icons.ts'

const textOf = (card: Card, field: string): string => {
  const value = card[field]
  return typeof value === 'string' ? value : ''
}
const titleOf = (card: Card) => textOf(card, 'title')
const statusOf = (card: Card) => textOf(card, 'status')

/** The focus goes to the title, with its text selected, so the first key replaces it. */
const startInTitle = modifier((input: HTMLInputElement, [start]: [number | null]) => {
  if (focusOnce(input, start)) input.select()
})

interface CardEditorSignature {
  Args: {
    card: Card
    cards: Board
    /** All the cards: their owners and their tags are the choices. */
    items: Card[]
    /** The people in the document. */
    people: PeerUser[]
    palette: BoardPalette
    /** The name of the person of the pane. */
    name: string
    /** The number of the start, when the title takes the focus. Null: the focus stays. */
    startsInTitle: number | null
    onClose: (event?: Event) => void
    onDelete: (id: string) => void
  }
}

export default class CardEditor extends Component<CardEditorSignature> {
  readonly id = guidFor(this)
  @tracked tag = ''

  anchor = (pane: HTMLElement) =>
    pane.querySelector(`[data-item-id="${CSS.escape(this.args.card.id)}"] .inlay-board-card`)

  get owner(): string {
    return textOf(this.args.card, 'assignee')
  }

  get owners(): string[] {
    return ownersOf(this.args.items, this.args.people)
  }

  /** The colour is a hex colour (`safeColor` checks it), so it is safe in a style. */
  get ownerStyle() {
    return htmlSafe(`background: ${safeColor(this.args.palette.people?.[this.owner])}`)
  }

  get tags(): string[] {
    return cardTags(this.args.card)
  }

  /** The tags of the other cards: the browser offers them while the person types. */
  get otherTags(): string[] {
    return tagsOf(this.args.items).filter(tag => !this.tags.includes(tag))
  }

  /** An empty value removes the field. */
  private setField(field: string, value: string) {
    this.args.cards.setField(this.args.card.id, field, value.length === 0 ? undefined : value)
  }

  rename = (event: Event) => {
    const title = (event.target as HTMLInputElement).value
    this.args.cards.setField(this.args.card.id, 'title', title)
  }

  setOwner = (name: string) => this.setField('assignee', name)

  setLane = (lane: string) => {
    const { card, cards, items } = this.args
    if (card['status'] === lane) return
    const end = items.filter(item => item['status'] === lane).length
    void cards.move(card, lane, end, card['status'] ?? null)
  }

  /**
   * The text of the date field while the person changes it, or null. The other people do not see
   * it. Chrome sends `input` and `change` at each key of a date field, so a typed year gives the
   * dates of the years 0002, 0020 and 0202 before the year 2027. The document gets only the
   * complete date.
   */
  @tracked private dueDraft: string | null = null
  /** True while the person types a date. A date from the calendar of the browser has no keys. */
  #typesDue = false

  /** The value of the date field: the draft, or the due date of the card. */
  get due(): string {
    return this.dueDraft ?? textOf(this.args.card, 'due')
  }

  draftDue = (event: Event) => (this.dueDraft = (event.target as HTMLInputElement).value)

  /** Writes the draft to the card, if it is different from the due date of the card. */
  writeDue = () => {
    const due = this.dueDraft
    this.dueDraft = null
    this.#typesDue = false
    if (due !== null && due !== textOf(this.args.card, 'due')) this.setField('due', due)
  }

  /** A change with no keys is from the calendar of the browser: the date is complete. */
  setDue = () => {
    if (!this.#typesDue) this.writeDue()
  }

  /** A typed date is complete when the person presses Enter or leaves the field. */
  dueKey = (event: KeyboardEvent) => {
    if (event.key === 'Enter') this.writeDue()
    else if (event.key !== 'Tab' && event.key !== 'Escape') this.#typesDue = true
  }

  setTag = (event: Event) => (this.tag = (event.target as HTMLInputElement).value)

  /**
   * Puts the tag of the field on the card. Each tag is its own field (`tag:<name>`), so a parallel
   * change of a different tag stays. A name that the board has already, with other capitals, is
   * that tag.
   */
  addTag = () => {
    const name = tagNamed(this.tag, tagsOf(this.args.items))
    this.tag = ''
    if (name) this.args.cards.setField(this.args.card.id, tagField(name), true)
  }

  tagKey = (event: KeyboardEvent) => {
    if (event.key !== 'Enter') return
    event.preventDefault()
    this.addTag()
  }

  /** A card from an old document has a `tags` list: the field of the tag says that it is off. */
  removeTag = (name: string) => this.args.cards.setField(this.args.card.id, tagField(name), false)

  keydown = (event: KeyboardEvent) => {
    if (event.key !== 'Escape') return
    event.stopPropagation()
    this.args.onClose(event)
  }

  remove = () => this.args.onDelete(this.args.card.id)

  <template>
    <div
      class='board-card-editor'
      role='group'
      aria-label='Selected card of {{@name}}'
      data-test-board-card-editor
      {{beside this.anchor @items}}
      {{on 'keydown' this.keydown}}
    >
      <div class='board-card-editor-head'>
        <input
          class='board-card-editor-title'
          aria-label='Card title'
          autocomplete='off'
          value={{titleOf @card}}
          {{startInTitle @startsInTitle}}
          {{on 'input' this.rename}}
        />
        <Button
          class='board-card-editor-close'
          @variant='ghost'
          @size='icon-sm'
          aria-label='Close the card'
          {{on 'click' @onClose}}
        ><Icon @icon={{CLOSE}} @size={{16}} /></Button>
      </div>
      <div class='board-card-editor-row'>
        <label for='{{this.id}}-lane'>Lane</label>
        <NativeSelect
          id='{{this.id}}-lane'
          @value={{statusOf @card}}
          @onValueChange={{this.setLane}}
          as |s|
        >
          {{#each LANES as |lane|}}
            <s.Option @value={{lane.key}}>{{lane.label}}</s.Option>
          {{/each}}
        </NativeSelect>
      </div>
      <div class='board-card-editor-row'>
        <label for='{{this.id}}-owner'>Owner</label>
        <span class='board-card-editor-owner'>
          {{#if this.owner}}
            <span class='board-card-editor-face' aria-hidden='true' style={{this.ownerStyle}}>
              {{initialsOf this.owner}}
            </span>
          {{/if}}
          <NativeSelect
            id='{{this.id}}-owner'
            @value={{this.owner}}
            @onValueChange={{this.setOwner}}
            as |s|
          >
            <s.Option @value=''>Nobody</s.Option>
            {{#each this.owners as |person|}}
              <s.Option @value={{person}}>{{person}}</s.Option>
            {{/each}}
          </NativeSelect>
        </span>
      </div>
      <div class='board-card-editor-row'>
        <label for='{{this.id}}-due'>Due</label>
        <input
          id='{{this.id}}-due'
          type='date'
          value={{this.due}}
          data-empty={{unless this.due 'true'}}
          {{on 'input' this.draftDue}}
          {{on 'change' this.setDue}}
          {{on 'keydown' this.dueKey}}
          {{on 'blur' this.writeDue}}
        />
      </div>
      <div class='board-card-editor-row'>
        <label for='{{this.id}}-tag'>Tags</label>
        <span class='board-card-editor-tags'>
          {{#each this.tags as |tag|}}
            <span class='board-card-editor-tag'>
              {{tag}}
              <button
                type='button'
                aria-label='Remove the tag {{tag}}'
                {{on 'click' (fn this.removeTag tag)}}
              >
                <Icon @icon={{CLOSE}} @size={{12}} />
              </button>
            </span>
          {{/each}}
          <input
            id='{{this.id}}-tag'
            aria-label='Add a tag'
            placeholder='Add a tag'
            autocomplete='off'
            maxlength='40'
            list='{{this.id}}-tags'
            value={{this.tag}}
            {{on 'input' this.setTag}}
            {{on 'keydown' this.tagKey}}
            {{on 'blur' this.addTag}}
          />
          <datalist id='{{this.id}}-tags'>
            {{#each this.otherTags as |tag|}}
              <option value={{tag}}></option>
            {{/each}}
          </datalist>
        </span>
      </div>
      <div class='board-card-editor-foot'>
        <Button class='board-card-editor-delete' @variant='ghost' {{on 'click' this.remove}}>
          <Icon @icon={{TRASH}} @size={{16}} />
          Delete card
        </Button>
      </div>
    </div>
  </template>
}
