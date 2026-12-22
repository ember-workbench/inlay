// The demos of the board and the map (work item I14). Each pane keeps
// the state that its component needs, as the stories of `test-app` do.
import Component from '@glimmer/component'
import { tracked } from '@glimmer/tracking'
import { registerDestructor } from '@ember/destroyable'
import { on } from '@ember/modifier'
import type Owner from '@ember/owner'
import { Button, Checkbox, Icon, Input, Label, NativeSelect } from '@ember-joinery/ember'
import { MeridianMap } from '@meridian-ts/ember'
import { Draw } from '@meridian-ts/draw'
import type { DrawFeature } from '@meridian-ts/draw'
import type { StyleSpecification } from 'maplibre-gl'
import type { DocHandle } from '@dovetail-ts/crdt'
import { createDoc, openDoc, selections, setSelection } from '@inlay-ts/core'
import type { PeerUser, RecordMap } from '@inlay-ts/core'
import { MapFollow, MapTools } from '@inlay-ts/ember'
import { board } from '@inlay-ts/lattice'
import type { Board, Card } from '@inlay-ts/lattice'
import { drawSync } from '@inlay-ts/meridian'
import type { DrawSync, StoredFeature } from '@inlay-ts/meridian'
import { DEMO_MAP } from '../../demos/room.ts'
import AppWindow from './app-window.gts'
import { BOARD_PEOPLE, BOARD_TAGS, LANES, addCard } from './board-data.ts'
import BoardLanes from './board-lanes.gts'
import { PLUS } from './icons.ts'
import DemoRoom from './room.gts'

interface PaneSignature {
  Args: {
    handle: DocHandle
    label: string
    /** True: the content shows, and a person cannot change it. The pane has no tools. */
    readOnly?: boolean
  }
}

const statusOf = (card: Card) => String(card['status'])
const titleOf = (card: Card) => String(card['title'])
const assigneeOf = (card: Card) => (typeof card['assignee'] === 'string' ? card['assignee'] : '')
const dueOf = (card: Card) => (typeof card['due'] === 'string' ? card['due'] : '')
const tagsOf = (card: Card): string[] =>
  Array.isArray(card['tags']) ? card['tags'].filter(tag => typeof tag === 'string') : []
const hasTag = (card: Card, tag: string) => tagsOf(card).includes(tag)

export function seedBoard(handle: DocHandle): void {
  createDoc(handle, 'board')
  handle.map(DEMO_MAP).set('title', 'Release board')
  const cards = board(openDoc(handle, 'board'), { lane: 'status' })
  cards.add({
    id: 'c1',
    title: 'Write the PRD',
    status: 'done',
    tags: ['Docs'],
    assignee: 'Jo Grant',
    due: '2026-12-18',
  })
  cards.add({
    id: 'c2',
    title: 'Build the relay',
    status: 'doing',
    tags: ['Relay'],
    assignee: 'Mara Kim',
    due: '2026-12-29',
  })
  cards.add({
    id: 'c3',
    title: 'Ship the demos',
    status: 'todo',
    tags: ['Site', 'Q/A'],
    assignee: 'Ali Ono',
    due: '2027-01-08',
  })
  cards.add({
    id: 'c4',
    title: 'Record the demo video',
    status: 'todo',
    tags: ['Site'],
    assignee: 'Rui Tan',
  })
  cards.add({
    id: 'c5',
    title: 'Write the release notes',
    status: 'todo',
    tags: ['Docs'],
    assignee: 'Jo Grant',
    due: '2027-01-12',
  })
  cards.add({ id: 'c6', title: 'Choose the engines', status: 'done', assignee: 'Mara Kim' })
}

class BoardPane extends Component<PaneSignature> {
  readonly map: RecordMap
  readonly cards: Board
  @tracked items: Card[]

  constructor(owner: Owner, args: PaneSignature['Args']) {
    super(owner, args)
    this.map = openDoc(args.handle, 'board')
    this.cards = board(this.map, { lane: 'status' })
    this.items = this.cards.items()
    registerDestructor(
      this,
      this.cards.onChange(() => (this.items = this.cards.items())),
    )
  }

  add = (lane: string) => addCard(this.cards, lane)

  <template>
    <BoardLanes
      class='demo-pane-board'
      @cards={{this.cards}}
      @items={{this.items}}
      @label={{@label}}
      @lanes={{LANES}}
      @onAdd={{this.add}}
    />
  </template>
}

/**
 * The Board app of the office suite: the board in a window, a button that adds a card, and a
 * panel that edits the card that has the focus. Each person sees the cards that the other people
 * select, with the colour and the initial of the person.
 */
interface BoardAppPaneSignature {
  Args: {
    handle: DocHandle
    name: string
    /** True: the lanes and the cards show, and a person cannot move, add or edit a card. */
    readOnly?: boolean
  }
}

export class BoardAppPane extends Component<BoardAppPaneSignature> {
  readonly map: RecordMap
  readonly cards: Board
  @tracked items: Card[]
  @tracked selected: string | null = null
  /** The text of the find field of this person. The other people do not see it. */
  @tracked query = ''
  /** Changes at each change of the awareness, so the rings read it again. */
  @tracked private presence = 0

  constructor(owner: Owner, args: BoardAppPaneSignature['Args']) {
    super(owner, args)
    this.map = openDoc(args.handle, 'board')
    this.cards = board(this.map, { lane: 'status' })
    this.items = this.cards.items()
    const stops = [
      this.cards.onChange(() => (this.items = this.cards.items())),
      args.handle.awareness.onChange(() => this.presence++),
    ]
    registerDestructor(this, () => stops.forEach(stop => stop()))
  }

  get card(): Card | undefined {
    return this.items.find(card => card.id === this.selected)
  }

  get status(): string {
    const count = this.items.length
    return count === 1 ? '1 card' : `${count} cards`
  }

  setQuery = (query: string) => (this.query = query)

  matches = (card: Card) => titleOf(card).toLowerCase().includes(this.query.trim().toLowerCase())

  /** A card that does not match stays in its lane, so the order of the lane is the same. */
  dimOf = (card: Card) => !this.matches(card)

  get found(): string {
    if (!this.query.trim()) return this.status
    return `${this.items.filter(this.matches).length} of ${this.status}`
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

  /** The text of the name tag of the ring: the name of each person who selects the card. */
  namesOf = (id: string) =>
    this.peopleOn(id)
      .map(person => person.name)
      .join(', ')

  /** The card that gets the focus is the selected card, here and in the presence. */
  focus = (event: FocusEvent) => {
    const id = (event.target as HTMLElement).closest('[data-item-id]')?.getAttribute('data-item-id')
    if (!id || id === this.selected) return
    this.selected = id
    setSelection(this.args.handle.awareness, { kind: 'board', ids: [id] })
  }

  /** Adds a card to a lane. The new card is the selected card, so the inspector shows it. */
  addTo = (lane: string) => {
    this.selected = addCard(this.cards, lane)
  }

  addCard = () => this.addTo('todo')

  /** Writes one field of the selected card. An empty value removes the field. */
  private setField(field: string, value: string | string[]) {
    const card = this.card
    if (!card) return
    const next: Card = { ...card, [field]: value }
    if (value.length === 0) delete next[field]
    this.map.set(card.id, next)
  }

  setAssignee = (name: string) => this.setField('assignee', name)

  /**
   * The text of the date field while the person changes it, or null. The other people do not see
   * it. Chrome sends `input` and `change` at each key of a date field, so a typed year gives the
   * dates of the years 0002, 0020 and 0202 before the year 2027. The document gets only the
   * complete date.
   */
  @tracked private dueDraft: string | null = null
  /** True while the person types a date. A date from the calendar of the browser has no keys. */
  #typesDue = false

  /** The value of the date field: the draft, or the due date of the selected card. */
  get due(): string {
    return this.dueDraft ?? (this.card ? dueOf(this.card) : '')
  }

  draftDue = (due: string) => (this.dueDraft = due)

  /** Writes the draft to the card, if it is different from the due date of the card. */
  private writeDue() {
    const due = this.dueDraft
    this.dueDraft = null
    this.#typesDue = false
    if (due !== null && this.card && due !== dueOf(this.card)) this.setField('due', due)
  }

  /** A change with no keys is from the calendar of the browser: the date is complete. */
  setDue = () => {
    if (!this.#typesDue) this.writeDue()
  }

  /** A typed date is complete when the person presses Enter or leaves the field. */
  dueKey = (event: KeyboardEvent) => {
    if (event.key === 'Enter') this.writeDue()
    else if (event.key !== 'Tab') this.#typesDue = true
  }

  leaveDue = () => this.writeDue()

  /**
   * Adds or removes a tag of the selected card. The tags of the tag list come first, in the order
   * of that list. A tag that is not in the list stays on the card, after them: a card from an old
   * document or from a different client can have one.
   */
  toggleTag = (tag: string, checked: boolean | 'indeterminate') => {
    const card = this.card
    if (!card) return
    const tags = new Set(tagsOf(card))
    if (checked === true) tags.add(tag)
    else tags.delete(tag)
    this.setField('tags', [
      ...BOARD_TAGS.filter(name => tags.has(name)),
      ...[...tags].filter(name => !BOARD_TAGS.includes(name)),
    ])
  }

  rename = (event: Event) => {
    const card = this.card
    if (card) this.map.set(card.id, { ...card, title: (event.target as HTMLInputElement).value })
  }

  setLane = (lane: string) => {
    const card = this.card
    if (!card || card['status'] === lane) return
    const end = this.items.filter(item => item['status'] === lane).length
    void this.cards.move(card, lane, end, card['status'] ?? null)
  }

  <template>
    <AppWindow @app='Board' @handle={{@handle}} @status={{this.status}}>
      <:toolbar>
        {{#unless @readOnly}}
          <Button @variant='ghost' @size='sm' {{on 'click' this.addCard}}>
            <Icon @icon={{PLUS}} @size={{16}} />
            New card
          </Button>
          <Input
            class='demo-board-find'
            aria-label='Find a card'
            placeholder='Find a card'
            autocomplete='off'
            @value={{this.query}}
            @onValueChange={{this.setQuery}}
          />
          <span class='demo-board-found' data-test-demo-board-found>{{this.found}}</span>
        {{/unless}}
      </:toolbar>
      <:default>
        <div class='demo-board'>
          <div class='demo-pane-board' {{on 'focusin' this.focus}}>
            <BoardLanes
              @cards={{this.cards}}
              @items={{this.items}}
              @label='Lanes of {{@name}}'
              @lanes={{LANES}}
              @readOnly={{@readOnly}}
              @onAdd={{unless @readOnly this.addTo}}
              @ringOf={{this.ringOf}}
              @ringLabelOf={{this.namesOf}}
              @dimOf={{this.dimOf}}
            />
          </div>
          {{#unless @readOnly}}
            <div class='demo-board-inspector' role='group' aria-label='Selected card of {{@name}}'>
              {{#if this.card}}
                <div class='demo-board-field'>
                  <Label for='demo-card-title-{{@name}}'>Card title</Label>
                  <Input
                    id='demo-card-title-{{@name}}'
                    @value={{titleOf this.card}}
                    {{on 'input' this.rename}}
                  />
                </div>
                <div class='demo-board-field'>
                  <Label for='demo-card-lane-{{@name}}'>Lane</Label>
                  <NativeSelect
                    id='demo-card-lane-{{@name}}'
                    @size='sm'
                    @value={{statusOf this.card}}
                    @onValueChange={{this.setLane}}
                    as |s|
                  >
                    {{#each LANES as |lane|}}
                      <s.Option @value={{lane.key}}>{{lane.label}}</s.Option>
                    {{/each}}
                  </NativeSelect>
                </div>
                <div class='demo-board-field'>
                  <Label for='demo-card-assignee-{{@name}}'>Assignee</Label>
                  <NativeSelect
                    id='demo-card-assignee-{{@name}}'
                    @size='sm'
                    @value={{assigneeOf this.card}}
                    @onValueChange={{this.setAssignee}}
                    as |s|
                  >
                    <s.Option @value=''>Nobody</s.Option>
                    {{#each BOARD_PEOPLE as |person|}}
                      <s.Option @value={{person}}>{{person}}</s.Option>
                    {{/each}}
                  </NativeSelect>
                </div>
                <div class='demo-board-field'>
                  <Label for='demo-card-due-{{@name}}'>Due date</Label>
                  <Input
                    id='demo-card-due-{{@name}}'
                    type='date'
                    @value={{this.due}}
                    @onValueChange={{this.draftDue}}
                    {{on 'change' this.setDue}}
                    {{on 'keydown' this.dueKey}}
                    {{on 'blur' this.leaveDue}}
                  />
                </div>
                <div class='demo-board-tags' role='group' aria-label='Tags of the card'>
                  {{#each BOARD_TAGS as |tag|}}
                    <span class='demo-board-tag'>
                      <Checkbox
                        id='demo-card-tag-{{tag}}-{{@name}}'
                        @checked={{hasTag this.card tag}}
                        @onCheckedChange={{fn this.toggleTag tag}}
                      />
                      <Label for='demo-card-tag-{{tag}}-{{@name}}'>{{tag}}</Label>
                    </span>
                  {{/each}}
                </div>
              {{else}}
                <p class='demo-board-hint'>Click a card to edit its title, its lane, its assignee,
                  its due date and its tags.</p>
              {{/if}}
            </div>
          {{/unless}}
        </div>
      </:default>
    </AppWindow>
  </template>
}

export const BoardDemo = <template>
  <DemoRoom @kind='board' @seed={{seedBoard}} as |handle name|>
    <BoardAppPane @handle={{handle}} @name={{name}} />
  </DemoRoom>
</template>

/** The board demo with no room controls: the live demo of the landing page (`guide/#hero`). */
export const HeroBoardDemo = <template>
  <DemoRoom @kind='board' @seed={{seedBoard}} @inPageOnly={{true}} as |handle name|>
    <BoardPane @handle={{handle}} @label='Board of {{name}}' />
  </DemoRoom>
</template>

/**
 * A style with only a clear background, so the demo loads no map tiles. The colour of the land is
 * the background of the canvas element (demo.css), in the tokens of Joinery.
 */
const STYLE: StyleSpecification = {
  version: 8,
  sources: {},
  layers: [{ id: 'land', type: 'background', paint: { 'background-color': 'rgba(0, 0, 0, 0)' } }],
}
const CAMERA = { lng: -123.14, lat: 49.3, zoom: 12, bearing: 0, pitch: 0 }

/** The features of the sample, near the centre of the camera. */
const SAMPLE_FEATURES = [
  {
    name: 'Venue area',
    mode: 'polygon',
    geometry: {
      type: 'Polygon' as const,
      coordinates: [
        [
          [-123.155, 49.305],
          [-123.135, 49.306],
          [-123.133, 49.296],
          [-123.15, 49.294],
          [-123.155, 49.305],
        ],
      ],
    },
  },
  {
    name: 'Walk from the station',
    mode: 'linestring',
    geometry: {
      type: 'LineString' as const,
      coordinates: [
        [-123.175, 49.285],
        [-123.165, 49.292],
        [-123.152, 49.295],
      ],
    },
  },
  {
    name: 'Lunch',
    mode: 'point',
    geometry: { type: 'Point' as const, coordinates: [-123.12, 49.29] },
  },
]

export function seedMap(handle: DocHandle): void {
  createDoc(handle, 'map')
  handle.map(DEMO_MAP).set('title', 'Offsite plan')
  const sync = drawSync(openDoc(handle, 'map'))
  for (const { name, mode, geometry } of SAMPLE_FEATURES) {
    sync.add({
      id: crypto.randomUUID(),
      type: 'Feature',
      geometry,
      properties: { mode, label: name },
    })
  }
}

export class MapPane extends Component<PaneSignature> {
  /** For Draw: the array that Draw gave last, or the features after a remote change. */
  @tracked features: DrawFeature[]
  /** For the card: the features of the document. */
  @tracked listed: StoredFeature[]
  @tracked mode = 'select'
  readonly sync: DrawSync

  constructor(owner: Owner, args: PaneSignature['Args']) {
    super(owner, args)
    this.sync = drawSync(openDoc(args.handle, 'map'))
    this.features = this.listed = this.sync.features()
    registerDestructor(
      this,
      this.sync.subscribe(() => (this.features = this.listed = this.sync.features())),
    )
  }

  /** A different accessible name for each map canvas. */
  get options() {
    return { locale: { 'Map.Title': `The canvas of the ${this.args.label}` } }
  }

  get status(): string {
    const count = this.listed.length
    return count === 1 ? '1 feature' : `${count} features`
  }

  choose = (mode: string) => (this.mode = mode)

  change = (features: DrawFeature[]) => {
    this.sync.onChange(features)
    // With an older array, Draw brings back what the user deleted.
    this.features = features
    this.listed = this.sync.features()
  }

  <template>
    <AppWindow @app='Map' @handle={{@handle}} @status={{this.status}}>
      {{! A group, not a section: the window of the app is the landmark with this name. }}
      <div role='group' aria-label={{@label}} class='demo-pane-map'>
        <MapFollow @awareness={{@handle.awareness}} @camera={{CAMERA}} as |follow|>
          <MeridianMap
            class='demo-pane-canvas'
            @mapStyle={{STYLE}}
            @options={{this.options}}
            @viewState={{follow.camera}}
            @onMove={{follow.onMove}}
            @onLoad={{follow.onLoad}}
            as |map|
          >
            {{! Read-only: the static mode draws nothing, and no change goes to the document. }}
            <Draw
              @map={{map}}
              @mode={{if @readOnly 'static' this.mode}}
              @features={{this.features}}
              @onChange={{unless @readOnly this.change}}
              @onSelect={{follow.onSelect}}
              @onDeselect={{follow.onDeselect}}
            />
            <map.NavigationControl @position='bottom-right' @showCompass={{false}} />
          </MeridianMap>
          <MapTools
            @awareness={{@handle.awareness}}
            @features={{this.listed}}
            @mode={{this.mode}}
            @onMode={{this.choose}}
            @readOnly={{@readOnly}}
          />
        </MapFollow>
      </div>
    </AppWindow>
  </template>
}

export const MapDemo = <template>
  <DemoRoom @kind='map' @seed={{seedMap}} as |handle name|>
    <MapPane @handle={{handle}} @label='Map of {{name}}' />
  </DemoRoom>
</template>
