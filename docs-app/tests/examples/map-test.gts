// The samples of kinds/map.md. Each region is a code block of that page, and
// tests/unit/samples-test.ts checks that the page shows the code that runs here.
import { module, test } from 'qunit'
import { setupRenderingTest } from 'ember-qunit'
import { render, settled } from '@ember/test-helpers'
import Component from '@glimmer/component'
import { tracked } from '@glimmer/tracking'
import { registerDestructor } from '@ember/destroyable'
import type Owner from '@ember/owner'
import { ember } from '@harnessed-ts/ember'
import { MeridianMap } from '@meridian-ts/ember'
import { Draw } from '@meridian-ts/draw'
import type { DrawFeature } from '@meridian-ts/draw'
import type { StyleSpecification } from 'maplibre-gl'
import { createDoc, MemoryAwareness, MemoryMap, openDoc, records } from '@inlay-ts/core'
import type { PresenceAwareness, Records } from '@inlay-ts/core'
import { MapFollow, MapTools } from '@inlay-ts/ember'
import { drawSync } from '@inlay-ts/meridian'
import type { DrawSync, StoredFeature } from '@inlay-ts/meridian'
import { InlayHarness, MapHarness } from '@inlay-ts/test-support'
import { yjsEngine } from '@dovetail-ts/crdt-yjs'

/** A style with only a background, so the test loads nothing from the network. */
const STYLE: StyleSpecification = {
  version: 8,
  sources: {},
  layers: [{ id: 'land', type: 'background', paint: { 'background-color': '#dbe4ea' } }],
}
const camera = { lng: -123.14, lat: 49.3, zoom: 12, bearing: 0, pitch: 0 }
const rome = { lng: 12.5, lat: 41.9, zoom: 10, bearing: 0, pitch: 0 }

// #region component
class SharedMap extends Component<{ Args: { features: Records; awareness: PresenceAwareness } }> {
  /** For Draw: the array that Draw gave last, or the features after a remote change. */
  @tracked features: DrawFeature[]
  /** For the card: the features of the document. */
  @tracked listed: StoredFeature[]
  @tracked mode = 'polygon'
  readonly sync: DrawSync

  constructor(owner: Owner, args: { features: Records; awareness: PresenceAwareness }) {
    super(owner, args)
    this.sync = drawSync(args.features)
    this.features = this.listed = this.sync.features()
    registerDestructor(
      this,
      this.sync.subscribe(() => (this.features = this.listed = this.sync.features())),
    )
  }

  choose = (mode: string) => (this.mode = mode)

  change = (features: DrawFeature[]) => {
    this.sync.onChange(features)
    // With an older array, Draw brings back what the user deleted.
    this.features = features
    this.listed = this.sync.features()
  }

  <template>
    <MapFollow @awareness={{@awareness}} @camera={{camera}} as |follow|>
      <MeridianMap
        style='height: 320px'
        @mapStyle={{STYLE}}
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
      </MeridianMap>
      <MapTools
        @awareness={{@awareness}}
        @features={{this.listed}}
        @mode={{this.mode}}
        @onMode={{this.choose}}
      />
    </MapFollow>
  </template>
}
// #endregion

module('Guide | map', function (hooks) {
  setupRenderingTest(hooks)

  test('drawSync keeps each feature as one record', async function () {
    // #region sync
    const handle = yjsEngine().create()
    createDoc(handle, 'map')
    const sync = drawSync(openDoc(handle, 'map'))
    sync.onChange([
      {
        id: '0b5e9c1e-6d1f-4c39-9a0e-1f2b3c4d5e61',
        type: 'Feature',
        geometry: { type: 'Point', coordinates: [-123.14, 49.3] },
        properties: { mode: 'point', selected: true },
      },
    ])
    sync.features() // the point, without `selected`
    // #endregion
    const count = String(sync.features().length)
    await render(<template><output data-test-inlay data-state={{count}} /></template>)
    await new InlayHarness(ember()).state.should.equal('1')
    handle.destroy()
  })

  test('a shared map with follow', async function () {
    const features = records(new MemoryMap())
    const awareness = new MemoryAwareness({ id: 'ana', name: 'Ana', color: '#1d4ed8' })
    awareness.peer('c2', { user: { id: 'ben', name: 'Ben', color: '#b91c1c' }, view: rome })
    await render(<template><SharedMap @features={{features}} @awareness={{awareness}} /></template>)
    // #region harness
    const map = new MapHarness(ember())
    await map.follow('Ben')
    await map.state.should.equal('following')
    await map.camera.should.deep.equal(rome)
    // #endregion
    await settled()
  })
})
