// The demos of the board and the map (work item I14). Each pane keeps
// the state that its component needs, as the stories of `test-app` do.
import Component from '@glimmer/component'
import { tracked } from '@glimmer/tracking'
import { registerDestructor } from '@ember/destroyable'
import type Owner from '@ember/owner'
import { MeridianMap } from '@meridian-ts/ember'
import { Draw } from '@meridian-ts/draw'
import type { DrawFeature } from '@meridian-ts/draw'
import type { StyleSpecification } from 'maplibre-gl'
import type { DocHandle } from '@dovetail-ts/crdt'
import { createDoc, openDoc } from '@inlay-ts/core'
import type { RecordMap } from '@inlay-ts/core'
import { MapFollow, MapTools } from '@inlay-ts/ember'
import { board } from '@inlay-ts/lattice'
import type { Board, Card } from '@inlay-ts/lattice'
import { drawSync } from '@inlay-ts/meridian'
import type { DrawSync, StoredFeature } from '@inlay-ts/meridian'
import { DEMO_MAP } from '../../demos/room.ts'
import AppWindow from './app-window.gts'
import { BoardAppPane } from './board-app.gts'
import { LANES, addCard, tagsOn } from './board-data.ts'
import BoardLanes from './board-lanes.gts'
import DemoRoom from './room.gts'

interface PaneSignature {
  Args: {
    handle: DocHandle
    label: string
    /** True: the content shows, and a person cannot change it. The pane has no tools. */
    readOnly?: boolean
  }
}

// The meet page and the tests take the Board app from here.
export { BoardAppPane }

export function seedBoard(handle: DocHandle): void {
  createDoc(handle, 'board')
  handle.map(DEMO_MAP).set('title', 'Release board')
  const cards = board(openDoc(handle, 'board'), { lane: 'status' })
  cards.add({
    id: 'c1',
    title: 'Write the PRD',
    status: 'done',
    ...tagsOn('Docs'),
    assignee: 'Jo Grant',
    due: '2026-12-18',
  })
  cards.add({
    id: 'c2',
    title: 'Build the relay',
    status: 'doing',
    ...tagsOn('Relay'),
    assignee: 'Mara Kim',
    due: '2026-12-29',
  })
  cards.add({
    id: 'c3',
    title: 'Ship the demos',
    status: 'todo',
    ...tagsOn('Site', 'Q/A'),
    assignee: 'Ali Ono',
    due: '2027-01-08',
  })
  cards.add({
    id: 'c4',
    title: 'Record the demo video',
    status: 'todo',
    ...tagsOn('Site'),
    assignee: 'Rui Tan',
  })
  cards.add({
    id: 'c5',
    title: 'Write the release notes',
    status: 'todo',
    ...tagsOn('Docs'),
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
