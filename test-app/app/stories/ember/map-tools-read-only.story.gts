// The tools of a read-only map, as the audience of a presentation sees them: the card shows the
// features, and the draw tools do not show.
import { MemoryAwareness } from '@inlay-ts/core'
import { MapFollow, MapTools } from '@inlay-ts/ember'
import type { StoredFeature } from '@inlay-ts/meridian'
import Surface from './surface.gts'

const awareness = new MemoryAwareness({ id: 'ben', name: 'Ben', color: '#b91c1c' })
const features: StoredFeature[] = [
  {
    id: 'f1',
    type: 'Feature',
    geometry: {
      type: 'Polygon',
      coordinates: [
        [
          [-123.155, 49.305],
          [-123.135, 49.306],
          [-123.133, 49.296],
          [-123.155, 49.305],
        ],
      ],
    },
    properties: { mode: 'polygon', label: 'Venue area' },
  },
  {
    id: 'f2',
    type: 'Feature',
    geometry: { type: 'Point', coordinates: [-123.12, 49.29] },
    properties: { mode: 'point', label: 'Lunch' },
  },
]
const noMode = () => undefined
const camera = { lng: -123.14, lat: 49.3, zoom: 12, bearing: 0, pitch: 0 }
const SIZE = 'height: 320px'
const LAND = 'background: var(--muted)'

export const story = { name: 'Inlay/Map/Tools, read-only' }

export const template = <template>
  <Surface @title="The tools of a read-only map. The card shows the features, with no draw tools.">
    {{! The follow has the layout. Its first element is the place of the map. }}
    <MapFollow @awareness={{awareness}} @camera={{camera}} style={{SIZE}}>
      <div style={{LAND}}></div>
      <MapTools
        @awareness={{awareness}}
        @features={{features}}
        @mode="static"
        @onMode={{noMode}}
        @readOnly={{true}}
      />
    </MapFollow>
  </Surface>
</template>
