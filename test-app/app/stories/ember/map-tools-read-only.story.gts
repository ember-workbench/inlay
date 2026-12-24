// The tools of a read-only map, as the audience of a presentation sees them: the card shows the
// features, and the draw tools do not show.
import { MemoryAwareness } from '@inlay-ts/core'
import { MapTools } from '@inlay-ts/ember'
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
const AREA =
  'position: relative; height: 320px; container-type: inline-size; background: var(--muted)'

export const story = { name: 'Inlay/Map/Tools, read-only' }

export const template = <template>
  <Surface @title="The tools of a read-only map. The card shows the features, with no draw tools.">
    <div style={{AREA}}>
      <MapTools
        @awareness={{awareness}}
        @features={{features}}
        @mode="static"
        @onMode={{noMode}}
        @readOnly={{true}}
      />
    </div>
  </Surface>
</template>
