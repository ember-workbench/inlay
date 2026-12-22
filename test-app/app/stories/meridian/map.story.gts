// Two maps on one map document: Ana and Ben each have a Yjs document, and the two documents send
// each update and each awareness state to the other, as a room does. Each drawn feature is one
// record (FR-10), and each person can follow the camera of the other (FR-11).
import Component from '@glimmer/component'
import { tracked } from '@glimmer/tracking'
import { registerDestructor } from '@ember/destroyable'
import type Owner from '@ember/owner'
import { yjsEngine } from '@dovetail-ts/crdt-yjs'
import { MeridianMap } from '@meridian-ts/ember'
import { Draw } from '@meridian-ts/draw'
import type { DrawFeature } from '@meridian-ts/draw'
import type { StyleSpecification } from 'maplibre-gl'
import { createDoc, openDoc } from '@inlay-ts/core'
import type { PresenceAwareness, Records } from '@inlay-ts/core'
import { pipe, pipeAwareness, sync } from '@inlay-ts/conformance'
import { MapFollow, MapTools } from '@inlay-ts/ember'
import { drawSync } from '@inlay-ts/meridian'
import type { DrawSync, StoredFeature } from '@inlay-ts/meridian'
import Surface from '../ember/surface.gts'

/**
 * A style with only a clear background, so the story loads nothing from the network. The colour
 * of the land is the background of the map element, in the tokens of Joinery.
 */
const STYLE: StyleSpecification = {
  version: 8,
  sources: {},
  layers: [{ id: 'land', type: 'background', paint: { 'background-color': 'rgba(0, 0, 0, 0)' } }],
}
const LAND = 'height: 480px; background: color-mix(in oklch, var(--muted), var(--chart-2) 25%)'

const engine = yjsEngine()
const ana = engine.create()
const ben = engine.create()
createDoc(ana, 'map')
sync(ana, ben)
pipe(ana, ben)
const anaFeatures = openDoc(ana, 'map')
const benFeatures = openDoc(ben, 'map')
pipeAwareness(ana.awareness, ben.awareness)
ana.awareness.setLocalStateField('user', { id: 'ana', name: 'Ana', color: '#1d4ed8' })
ben.awareness.setLocalStateField('user', { id: 'ben', name: 'Ben', color: '#b91c1c' })
// The features of the sample. An id is a UUID v4, as terra-draw makes it.
const sample = drawSync(anaFeatures)
sample.add({
  id: '0b5e9c1e-6d1f-4c39-9a0e-1f2b3c4d5e61',
  type: 'Feature',
  geometry: {
    type: 'Polygon',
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
  properties: { mode: 'polygon', label: 'Venue area' },
})
sample.add({
  id: '0b5e9c1e-6d1f-4c39-9a0e-1f2b3c4d5e62',
  type: 'Feature',
  geometry: {
    type: 'LineString',
    coordinates: [
      [-123.175, 49.285],
      [-123.165, 49.292],
      [-123.152, 49.295],
    ],
  },
  properties: { mode: 'linestring', label: 'Walk from the station' },
})
sample.add({
  id: '0b5e9c1e-6d1f-4c39-9a0e-1f2b3c4d5e63',
  type: 'Feature',
  geometry: { type: 'Point', coordinates: [-123.12, 49.29] },
  properties: { mode: 'point', label: 'Lunch' },
})
const camera = { lng: -123.14, lat: 49.3, zoom: 12, bearing: 0, pitch: 0 }

interface MapPaneSignature {
  Args: { label: string; features: Records; awareness: PresenceAwareness }
}

/** One map of a person: the map with Draw, the pointers, the tools and follow. */
class MapPane extends Component<MapPaneSignature> {
  /** For Draw: the array that Draw gave last, or the features after a remote change. */
  @tracked features: DrawFeature[]
  /** For the card: the features of the document. */
  @tracked listed: StoredFeature[]
  @tracked mode = 'select'
  readonly sync: DrawSync

  constructor(owner: Owner, args: MapPaneSignature['Args']) {
    super(owner, args)
    this.sync = drawSync(args.features)
    this.features = this.listed = this.sync.features()
    const stop = this.sync.subscribe(() => (this.features = this.listed = this.sync.features()))
    registerDestructor(this, stop)
  }

  /** A different accessible name for each map canvas. */
  get options() {
    return { locale: { 'Map.Title': `Map of ${this.args.label}` } }
  }

  choose = (mode: string) => (this.mode = mode)

  change = (features: DrawFeature[]) => {
    this.sync.onChange(features)
    // With an older array, Draw brings back what the user deleted.
    this.features = features
    this.listed = this.sync.features()
  }

  <template>
    <section aria-label={{@label}}>
      <MapFollow @awareness={{@awareness}} @camera={{camera}} as |follow|>
        <MeridianMap
          style={{LAND}}
          @mapStyle={{STYLE}}
          @options={{this.options}}
          @viewState={{follow.camera}}
          @onMove={{follow.onMove}}
          @onLoad={{follow.onLoad}}
          as |map|
        >
          <Draw
            @map={{map}}
            @mode={{this.mode}}
            @features={{this.features}}
            @onChange={{this.change}}
            @onSelect={{follow.onSelect}}
            @onDeselect={{follow.onDeselect}}
          />
          <map.NavigationControl @position="bottom-right" @showCompass={{false}} />
        </MeridianMap>
        <MapTools
          @awareness={{@awareness}}
          @features={{this.listed}}
          @mode={{this.mode}}
          @onMode={{this.choose}}
        />
      </MapFollow>
    </section>
  </template>
}

export const story = { name: 'Inlay/Map/Two maps' }

export const template = <template>
  <Surface
    @title="Draw on one map: the feature shows on the other. Follow a person to see their camera."
  >
    {{! One map in each row: each map has the full width, so a wide page shows the wide layout. }}
    <div style="display: grid; gap: 1rem">
      <MapPane @label="Ana" @features={{anaFeatures}} @awareness={{ana.awareness}} />
      <MapPane @label="Ben" @features={{benFeatures}} @awareness={{ben.awareness}} />
    </div>
  </Surface>
</template>
