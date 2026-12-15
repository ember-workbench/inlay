// The demos of the board, the whiteboard and the map (work item I14). Each pane keeps
// the state that its component needs, as the stories of `test-app` do.
import Component from '@glimmer/component'
import { tracked } from '@glimmer/tracking'
import { registerDestructor } from '@ember/destroyable'
import { fn } from '@ember/helper'
import { on } from '@ember/modifier'
import type Owner from '@ember/owner'
import { htmlSafe } from '@ember/template'
import { Button, Icon, Input, Label, NativeSelect } from '@ember-joinery/ember'
import { LatticeBoard } from '@ember-lattice/ember'
import { MeridianMap } from '@meridian-ts/ember'
import { Draw } from '@meridian-ts/draw'
import { Flow } from '@spline-ts/ember'
import type { StyleSpecification } from 'maplibre-gl'
import type { DocHandle } from '@dovetail-ts/crdt'
import { createDoc, openDoc, selections, setSelection } from '@inlay-ts/core'
import type { PeerUser, RecordMap } from '@inlay-ts/core'
import { MapFollow } from '@inlay-ts/ember'
import { board } from '@inlay-ts/lattice'
import type { Board, Card } from '@inlay-ts/lattice'
import { drawSync } from '@inlay-ts/meridian'
import type { DrawSync, StoredFeature } from '@inlay-ts/meridian'
import { applyEdgeChanges, applyNodeChanges, splineSync } from '@inlay-ts/spline'
import type { EdgeChange, FlowEdge, FlowNode, NodeChange, SplineSync } from '@inlay-ts/spline'
import { DEMO_MAP } from '../../demos/room.ts'
import AppWindow from './app-window.gts'
import { PLUS } from './icons.ts'
import { initialOf } from './people.ts'
import DemoRoom from './room.gts'
// The layout of the board. An app loads the styles of `@ember-lattice/theme`.
import './lattice-board.css'

interface PaneSignature {
  Args: { handle: DocHandle; label: string }
}

const LANES = ['todo', 'doing', 'done']
const LABELS: Record<string, string> = { todo: 'To do', doing: 'Doing', done: 'Done' }
const laneLabel = (lane: string) => LABELS[lane] ?? lane
const statusOf = (card: Card) => String(card['status'])
const titleOf = (card: Card) => String(card['title'])

function seedBoard(handle: DocHandle): void {
  createDoc(handle, 'board')
  handle.map(DEMO_MAP).set('title', 'Release board')
  const cards = board(openDoc(handle, 'board'), { lane: 'status' })
  cards.add({ id: 'c1', title: 'Write the PRD', status: 'done' })
  cards.add({ id: 'c2', title: 'Build the relay', status: 'doing' })
  cards.add({ id: 'c3', title: 'Ship the demos', status: 'todo' })
  cards.add({ id: 'c4', title: 'Record the demo video', status: 'todo' })
  cards.add({ id: 'c5', title: 'Write the release notes', status: 'todo' })
  cards.add({ id: 'c6', title: 'Choose the engines', status: 'done' })
}

class BoardPane extends Component<PaneSignature> {
  readonly cards: Board
  @tracked items: Card[]

  constructor(owner: Owner, args: PaneSignature['Args']) {
    super(owner, args)
    this.cards = board(openDoc(args.handle, 'board'), { lane: 'status' })
    this.items = this.cards.items()
    registerDestructor(
      this,
      this.cards.onChange(() => (this.items = this.cards.items())),
    )
  }

  <template>
    <div class='demo-pane-board'>
      <LatticeBoard
        @items={{this.items}}
        @label={{@label}}
        @lanes={{LANES}}
        @laneOf={{statusOf}}
        @laneLabel={{laneLabel}}
        @onMove={{this.cards.move}}
        as |card|
      >
        {{titleOf card}}
      </LatticeBoard>
    </div>
  </template>
}

/**
 * The Board app of the office suite: the board in a window, a button that adds a card, and a
 * panel that edits the card that has the focus. Each person sees the cards that the other people
 * select, with the colour and the initial of the person.
 */
class BoardAppPane extends Component<{ Args: { handle: DocHandle; name: string } }> {
  readonly map: RecordMap
  readonly cards: Board
  @tracked items: Card[]
  @tracked selected: string | null = null
  /** The text of the find field of this person. The other people do not see it. */
  @tracked query = ''
  /** Changes at each change of the awareness, so the rings read it again. */
  @tracked private presence = 0

  constructor(owner: Owner, args: { handle: DocHandle; name: string }) {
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
  dimOf = (card: Card) => (this.matches(card) ? undefined : 'true')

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

  /** The colour is a hex color (`selections` checks it), so it is safe in a style. */
  ringOf = (id: string) => {
    const first = this.peopleOn(id)[0]
    return htmlSafe(first ? `--demo-person: ${first.color}` : '')
  }

  initialsOf = (id: string) =>
    this.peopleOn(id)
      .map(person => initialOf(person.name))
      .join(' ')

  /** The card that gets the focus is the selected card, here and in the presence. */
  focus = (event: FocusEvent) => {
    const id = (event.target as HTMLElement).closest('[data-item-id]')?.getAttribute('data-item-id')
    if (!id || id === this.selected) return
    this.selected = id
    setSelection(this.args.handle.awareness, { kind: 'board', ids: [id] })
  }

  addCard = () => {
    let number = this.items.length + 1
    while (this.map.get(`card-${number}`) !== undefined) number++
    const id = `card-${number}`
    this.cards.add({ id, title: `Card ${number}`, status: 'todo' })
    this.selected = id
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
      </:toolbar>
      <:default>
        <div class='demo-board'>
          <div class='demo-pane-board' {{on 'focusin' this.focus}}>
            <LatticeBoard
              @items={{this.items}}
              @label='Lanes of {{@name}}'
              @lanes={{LANES}}
              @laneOf={{statusOf}}
              @laneLabel={{laneLabel}}
              @onMove={{this.cards.move}}
              @cardLabel={{titleOf}}
              as |card|
            >
              <span
                class='demo-card'
                style={{this.ringOf card.id}}
                data-people={{this.initialsOf card.id}}
                data-dim={{this.dimOf card}}
              >{{titleOf card}}</span>
            </LatticeBoard>
          </div>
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
                    <s.Option @value={{lane}}>{{laneLabel lane}}</s.Option>
                  {{/each}}
                </NativeSelect>
              </div>
            {{else}}
              <p class='demo-board-hint'>Click a card to edit its title and its lane.</p>
            {{/if}}
          </div>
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

function seedWhiteboard(handle: DocHandle): void {
  createDoc(handle, 'whiteboard')
  handle.map(DEMO_MAP).set('title', 'Release ideas')
  const records = openDoc(handle, 'whiteboard')
  records.put({ id: 'n1', element: 'node', position: { x: 20, y: 40 }, data: { label: 'Idea' } })
  records.put({ id: 'n2', element: 'node', position: { x: 220, y: 40 }, data: { label: 'Plan' } })
  records.put({ id: 'n3', element: 'node', position: { x: 40, y: 170 }, data: { label: 'Build' } })
  records.put({
    id: 'n4',
    element: 'node',
    position: { x: 220, y: 170 },
    data: { label: 'Review' },
  })
  records.put({ id: 'e1', element: 'edge', source: 'n1', target: 'n2' })
  records.put({ id: 'e2', element: 'edge', source: 'n1', target: 'n3' })
  records.put({ id: 'e3', element: 'edge', source: 'n2', target: 'n4' })
}

class WhiteboardPane extends Component<PaneSignature> {
  readonly sync: SplineSync
  @tracked nodes: FlowNode[]
  @tracked edges: FlowEdge[]

  constructor(owner: Owner, args: PaneSignature['Args']) {
    super(owner, args)
    this.sync = splineSync(openDoc(args.handle, 'whiteboard'))
    this.nodes = this.sync.nodes()
    this.edges = this.sync.edges()
    registerDestructor(
      this,
      this.sync.subscribe(changes => {
        this.nodes = applyNodeChanges(this.nodes, changes.nodes)
        this.edges = applyEdgeChanges(this.edges, changes.edges)
      }),
    )
  }

  onNodesChange = (changes: NodeChange[]) => {
    this.nodes = applyNodeChanges(this.nodes, changes)
    this.sync.onNodesChange(changes)
  }

  onEdgesChange = (changes: EdgeChange[]) => {
    this.edges = applyEdgeChanges(this.edges, changes)
    this.sync.onEdgesChange(changes)
  }

  <template>
    <div class='demo-pane-whiteboard'>
      <Flow
        @nodes={{this.nodes}}
        @edges={{this.edges}}
        @ariaLabel={{@label}}
        @onNodesChange={{this.onNodesChange}}
        @onEdgesChange={{this.onEdgesChange}}
      />
    </div>
  </template>
}

export const WhiteboardDemo = <template>
  <DemoRoom @kind='whiteboard' @seed={{seedWhiteboard}} as |handle name|>
    <AppWindow @app='Whiteboard' @handle={{handle}}>
      <WhiteboardPane @handle={{handle}} @label='Whiteboard of {{name}}' />
    </AppWindow>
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
const MODES = ['select', 'point', 'linestring', 'polygon']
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

function seedMap(handle: DocHandle): void {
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

/** The label of a feature of the sample, or the type of the geometry of a drawn feature. */
const featureName = (feature: StoredFeature) => {
  const name = feature.properties['label']
  return typeof name === 'string' ? name : feature.geometry.type
}

class MapPane extends Component<PaneSignature> {
  @tracked features: StoredFeature[]
  @tracked mode = 'select'
  readonly sync: DrawSync

  constructor(owner: Owner, args: PaneSignature['Args']) {
    super(owner, args)
    this.sync = drawSync(openDoc(args.handle, 'map'))
    this.features = this.sync.features()
    registerDestructor(
      this,
      this.sync.subscribe(() => (this.features = this.sync.features())),
    )
  }

  /** A different accessible name for each map canvas. */
  get options() {
    return { locale: { 'Map.Title': `The canvas of the ${this.args.label}` } }
  }

  get status(): string {
    const count = this.features.length
    return count === 1 ? '1 feature' : `${count} features`
  }

  choose = (mode: string) => (this.mode = mode)
  isMode = (mode: string) => mode === this.mode

  <template>
    <AppWindow @app='Map' @handle={{@handle}} @status={{this.status}}>
      <:sidebar>
        <div class='demo-map-features' data-test-demo-map-features>
          <h5>Features</h5>
          <ul aria-label='Features of the {{@label}}'>
            {{#each this.features key='id' as |feature|}}
              <li data-geometry={{feature.geometry.type}}>{{featureName feature}}</li>
            {{else}}
              <li>No features</li>
            {{/each}}
          </ul>
        </div>
      </:sidebar>
      <:default>
        {{! A group, not a section: the window of the app is the landmark with this name. }}
        <div role='group' aria-label={{@label}} class='demo-pane-map'>
          <div role='toolbar' aria-label='Draw mode of {{@label}}' class='demo-pane-tools'>
            {{#each MODES as |mode|}}
              <Button
                @size='sm'
                @variant={{if (this.isMode mode) 'default' 'outline'}}
                aria-pressed={{if (this.isMode mode) 'true' 'false'}}
                {{on 'click' (fn this.choose mode)}}
              >{{mode}}</Button>
            {{/each}}
          </div>
          <MapFollow @awareness={{@handle.awareness}} @camera={{CAMERA}} as |follow|>
            <MeridianMap
              class='demo-pane-canvas'
              @mapStyle={{STYLE}}
              @options={{this.options}}
              @viewState={{follow.camera}}
              @onMove={{follow.onMove}}
              as |map|
            >
              <Draw
                @map={{map}}
                @mode={{this.mode}}
                @features={{this.features}}
                @onChange={{this.sync.onChange}}
              />
            </MeridianMap>
          </MapFollow>
        </div>
      </:default>
    </AppWindow>
  </template>
}

export const MapDemo = <template>
  <DemoRoom @kind='map' @seed={{seedMap}} as |handle name|>
    <MapPane @handle={{handle}} @label='Map of {{name}}' />
  </DemoRoom>
</template>
