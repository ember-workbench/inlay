// The Board app of the office suite: the lanes in a window, a button that adds a card, and an
// editor beside the card that the person chooses. Each person sees the cards that the other people
// select, with the colour and the first name of the person. A person can undo their own changes.
import Component from '@glimmer/component'
import { tracked } from '@glimmer/tracking'
import { registerDestructor } from '@ember/destroyable'
import { on } from '@ember/modifier'
import type Owner from '@ember/owner'
import { Button, Icon, Input } from '@ember-joinery/ember'
import type { DocHandle } from '@dovetail-ts/crdt'
import { RecordHistory, openDoc, peopleHere, selections, setSelection } from '@inlay-ts/core'
import type { PeerUser } from '@inlay-ts/core'
import { board } from '@inlay-ts/lattice'
import type { Board, Card } from '@inlay-ts/lattice'
import AppWindow from './app-window.gts'
import { LANES, addCard, addCards, paletteOf } from './board-data.ts'
import CardEditor from './board-editor.gts'
import BoardLanes from './board-lanes.gts'
import EmptyState, { pasteOf, pastedLines } from './empty-state.gts'
import { SEARCH } from './board-icons.ts'
import { BOARD, PLUS } from './icons.ts'
import UndoMessage from './undo-message.gts'
import { onUndoKey } from './undo-key.ts'
import './board-app.css'

const titleOf = (card: Card) => String(card['title'] ?? '')
const firstName = (person: PeerUser) => person.name.trim().split(/\s+/)[0] ?? ''

/** The card of an event in the board: the id, or null outside the cards. */
const cardIdOf = (event: Event): string | null =>
  (event.target instanceof Element ? event.target.closest('[data-item-id]') : null)?.getAttribute(
    'data-item-id',
  ) ?? null

interface BoardAppPaneSignature {
  Args: {
    handle: DocHandle
    name: string
    /** True: the lanes and the cards show, and a person cannot move, add or edit a card. */
    readOnly?: boolean
  }
}

export class BoardAppPane extends Component<BoardAppPaneSignature> {
  readonly history: RecordHistory
  readonly cards: Board
  @tracked items: Card[]
  /** The id of the card in the editor. */
  @tracked selected: string | null = null
  /** The title of the card that this person deleted last, while its message shows. */
  @tracked deleted: string | null = null
  /** The text of the find field of this person. The other people do not see it. */
  @tracked query = ''
  /** Changes at each change of the awareness, so the rings read it again. */
  @tracked private presence = 0
  /**
   * The number of the last edit that starts in the title, with its text selected. Null after a
   * click on a card: the focus stays on the card.
   */
  @tracked startsInTitle: number | null = null
  #edits = 0

  constructor(owner: Owner, args: BoardAppPaneSignature['Args']) {
    super(owner, args)
    this.history = new RecordHistory(openDoc(args.handle, 'board'))
    const cards = board(this.history.map, { lane: 'status' })
    // A move writes two keys of the document. One undo takes back the two.
    this.cards = { ...cards, move: (...to) => this.history.step(() => cards.move(...to)) }
    this.items = cards.items()
    const stops = [
      cards.onChange(() => (this.items = cards.items())),
      args.handle.awareness.onChange(() => this.presence++),
    ]
    registerDestructor(this, () => stops.forEach(stop => stop()))
  }

  get card(): Card | undefined {
    return this.args.readOnly ? undefined : this.items.find(card => card.id === this.selected)
  }

  /** The open card as a list of zero or one item: a different card makes a new editor. */
  get open(): Card[] {
    return this.card ? [this.card] : []
  }

  get status(): string {
    const count = this.items.length
    return count === 1 ? '1 card' : `${count} cards`
  }

  get empty(): boolean {
    return this.items.length === 0
  }

  /** True: the pane says how to start. The stage has a person who only looks, so it shows the lanes. */
  get starts(): boolean {
    return this.empty && !this.args.readOnly
  }

  setQuery = (query: string) => (this.query = query)

  matches = (card: Card) => titleOf(card).toLowerCase().includes(this.query.trim().toLowerCase())

  /** A card that does not match stays in its lane, so the order of the lane is the same. */
  dimOf = (card: Card) => !this.matches(card)

  /** The number of cards that match, while the person looks for a card. */
  get found(): string | null {
    if (!this.query.trim()) return null
    return `${this.items.filter(this.matches).length} of ${this.status}`
  }

  /** The people in the document. */
  get people(): PeerUser[] {
    void this.presence
    return peopleHere(this.args.handle.awareness)
  }

  /** The colours of the tags and of the people of this board. */
  get palette() {
    return paletteOf(this.items, this.people)
  }

  /** The other people who select the card `id`, one time each. */
  peopleOn = (id: string): PeerUser[] => {
    void this.presence
    const seen = new Set<string>()
    return selections(this.args.handle.awareness).flatMap(peer => {
      const on = 'ids' in peer.value && peer.value.kind === 'board' && peer.value.ids.includes(id)
      if (!on || seen.has(peer.user.id)) return []
      seen.add(peer.user.id)
      return [peer.user]
    })
  }

  /** The colour of the ring of a card: the colour of the first person who selects it. */
  ringOf = (id: string) => this.peopleOn(id)[0]?.color

  /** The text of the name tag of the ring: the first name of each person who selects the card. */
  namesOf = (id: string) => this.peopleOn(id).map(firstName).join(', ')

  select = (id: string | null) => {
    if (id === this.selected) return
    this.selected = id
    setSelection(this.args.handle.awareness, id === null ? null : { kind: 'board', ids: [id] })
  }

  /** A click on a card opens its editor. A click in a different place of the board closes it. */
  click = (event: MouseEvent) => {
    // The add button of a lane opens the editor of its new card.
    if (event.target instanceof Element && event.target.closest('button')) return
    const id = cardIdOf(event)
    this.startsInTitle = null
    this.select(id)
  }

  /** The keys of a card with the focus. Space and the arrows are of the board. */
  keydown = (event: KeyboardEvent) => {
    onUndoKey(event, this.history)
    if (this.args.readOnly || event.defaultPrevented) return
    const id = cardIdOf(event)
    if (id === null) return
    if (event.key === 'Escape') this.select(null)
    else if (event.key === 'Delete' || event.key === 'Backspace') this.remove(id)
    else if (event.key === 'Enter') {
      event.preventDefault()
      this.edit(id)
    }
  }

  /** Opens the editor of a card, with the focus in its title. */
  edit = (id: string) => {
    this.startsInTitle = ++this.#edits
    if (this.selected === id) this.selected = null
    this.select(id)
  }

  /** Closes the editor. The focus goes back to the card. */
  close = (event?: Event) => {
    const id = this.selected
    const root = event?.currentTarget instanceof HTMLElement ? event.currentTarget : null
    root
      ?.closest('.board-app')
      ?.querySelector<HTMLElement>(`[data-item-id="${CSS.escape(id ?? '')}"]`)
      ?.focus()
    this.select(null)
  }

  /** Adds a card to a lane, and opens it, so the person can type its title. */
  addTo = (lane: string) => this.edit(this.history.step(() => addCard(this.cards, lane)))

  addCard = () => this.addTo('todo')

  /** In an empty board, a pasted list makes a card of each line. */
  paste = (event: ClipboardEvent) => {
    const text = this.empty && !this.args.readOnly ? pasteOf(event) : null
    if (text === null) return
    event.preventDefault()
    this.history.step(() => addCards(this.cards, 'todo', pastedLines(text)))
  }

  remove = (id: string) => {
    const card = this.items.find(item => item.id === id)
    if (!card) return
    if (this.selected === id) this.select(null)
    this.history.step(() => this.cards.remove(id))
    this.deleted = titleOf(card)
  }

  undo = () => {
    this.history.undo()
    this.endMessage()
  }

  redo = () => this.history.redo()

  endMessage = () => (this.deleted = null)

  <template>
    <AppWindow @app='Board' @handle={{@handle}} @status={{this.status}}>
      <:toolbar>
        {{#unless @readOnly}}
          <Button class='board-app-add' @variant='ghost' @size='sm' {{on 'click' this.addCard}}>
            <Icon @icon={{PLUS}} @size={{16}} />
            New card
          </Button>
          {{#unless this.empty}}
            <span class='board-app-find'>
              <Icon @icon={{SEARCH}} @size={{16}} />
              <Input
                aria-label='Find a card'
                placeholder='Find a card'
                autocomplete='off'
                @value={{this.query}}
                @onValueChange={{this.setQuery}}
              />
              {{#if this.found}}
                <span class='board-app-found' data-test-demo-board-found>{{this.found}}</span>
              {{/if}}
            </span>
          {{/unless}}
        {{/unless}}
      </:toolbar>
      <:default>
        {{! The group gets the keys that its cards do not use, and a paste. }}
        <div
          class='board-app'
          role='group'
          aria-label='Board of {{@name}}'
          tabindex='-1'
          {{on 'keydown' this.keydown}}
          {{on 'paste' this.paste}}
        >
          {{#if this.starts}}
            <EmptyState
              @icon={{BOARD}}
              @title='No cards yet'
              @hint='Add one, or paste a list to get a card per line'
              @action='New card'
              @onStart={{this.addCard}}
            />
          {{else}}
            {{! The cards take the keys. The click is of the pointer only: Enter opens a card. }}
            <div class='board-app-lanes' role='presentation' {{on 'click' this.click}}>
              <BoardLanes
                @cards={{this.cards}}
                @items={{this.items}}
                @label='Lanes of {{@name}}'
                @lanes={{LANES}}
                @palette={{this.palette}}
                @readOnly={{@readOnly}}
                @onAdd={{unless @readOnly this.addTo}}
                @selected={{this.selected}}
                @ringOf={{this.ringOf}}
                @ringLabelOf={{this.namesOf}}
                @dimOf={{this.dimOf}}
              />
            </div>
          {{/if}}
          {{#each this.open key='id' as |card|}}
            <CardEditor
              @card={{card}}
              @cards={{this.cards}}
              @items={{this.items}}
              @people={{this.people}}
              @palette={{this.palette}}
              @name={{@name}}
              @startsInTitle={{this.startsInTitle}}
              @onClose={{this.close}}
              @onDelete={{this.remove}}
            />
          {{/each}}
          {{#if this.deleted}}
            <UndoMessage @what={{this.deleted}} @onUndo={{this.undo}} @onEnd={{this.endMessage}} />
          {{/if}}
        </div>
      </:default>
    </AppWindow>
  </template>
}

export default BoardAppPane
