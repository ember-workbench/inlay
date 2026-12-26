import Component from '@glimmer/component'
import { tracked } from '@glimmer/tracking'
import { module, test } from 'qunit'
import { setupRenderingTest } from 'ember-qunit'
import { render, settled, waitUntil } from '@ember/test-helpers'
import { ember } from '@harnessed-ts/ember'
import { MapFollow, MapTools } from '@inlay-ts/ember'
import type { MapFollowApi } from '@inlay-ts/ember'
import { cursors, MemoryAwareness, setSelection, views } from '@inlay-ts/core'
import { InlayHarness, MapHarness, MapToolsHarness } from '@inlay-ts/test-support'
import type { StoredFeature } from '@inlay-ts/meridian'
import { testId } from '@harnessed-ts/core'

const ben = { id: 'ben', name: 'Ben', color: '#b91c1c' }
const paris = { lng: 2.35, lat: 48.85, zoom: 11, bearing: 0, pitch: 0 }
const rome = { lng: 12.5, lat: 41.9, zoom: 10, bearing: 0, pitch: 0 }
const oslo = { lng: 10.75, lat: 59.91, zoom: 9, bearing: 0, pitch: 0 }

/** Keeps the value that the component yields, so the test can call `onMove` as the map does. */
class Yielded {
  api: MapFollowApi | undefined
  keep = (api: MapFollowApi) => {
    this.api = api
  }
  /** A move event of MapLibre. A move of the user has an original event. */
  move(viewState: typeof paris, user: boolean) {
    this.api!.onMove({ viewState, originalEvent: user ? new Event('mousemove') : undefined })
    return settled()
  }
}

/** Sends each change of the local state of `from` to `to`, as a room does. */
function mirror(from: MemoryAwareness, to: MemoryAwareness, id: string) {
  let sent = ''
  from.onChange(() => {
    const state = from.getStates().get(from.clientId)!
    if (JSON.stringify(state) === sent) return
    sent = JSON.stringify(state)
    to.peer(id, state)
  })
}

const area: StoredFeature = {
  id: 'f1',
  type: 'Feature',
  geometry: {
    type: 'Polygon',
    coordinates: [
      [
        [0, 0],
        [1, 0],
        [1, 1],
        [0, 0],
      ],
    ],
  },
  properties: { mode: 'polygon', label: 'Venue area' },
}
const walk: StoredFeature = {
  id: 'f2',
  type: 'Feature',
  geometry: {
    type: 'LineString',
    coordinates: [
      [0, 0],
      [1, 1],
    ],
  },
  properties: { mode: 'linestring', label: 'Walk from the station' },
}
const lunch: StoredFeature = {
  id: 'f3',
  type: 'Feature',
  geometry: { type: 'Point', coordinates: [0, 0] },
  properties: { mode: 'point' },
}
const features = [area, walk, lunch]
const none: StoredFeature[] = []

/** Keeps the mode that the tools give, as the owner of a map does. */
class Mode {
  @tracked mode = 'select'
  set = (mode: string) => (this.mode = mode)
}

/** Keeps the features that the list shows. */
class Listed {
  @tracked features = features
  remove = (gone: StoredFeature) =>
    (this.features = this.features.filter(feature => feature.id !== gone.id))
}

/** Deselects while it renders a new mode, as `<Draw>` does. A real map needs WebGL, which CI has only for e2e. */
class DrawLike extends Component<{ Args: { mode: string; onDeselect: () => void } }> {
  #mode = 'select'
  sync = () => {
    if (this.args.mode === this.#mode) return
    this.#mode = this.args.mode
    this.args.onDeselect()
  }
  <template>{{(this.sync)}}</template>
}

/** The places of the pointer that `awareness` sends, in order. */
class Sent {
  @tracked places: string[] = []
  constructor(awareness: MemoryAwareness) {
    let last = 'none'
    awareness.onChange(() => {
      const cursor = awareness.getStates().get(awareness.clientId)?.['cursor'] ?? null
      const place = cursor === null ? 'none' : JSON.stringify(cursor)
      if (place !== last) this.places = [...this.places, place]
      last = place
    })
  }
  get text() {
    return this.places.join(' ')
  }
}

const nextFrame = () => new Promise(resolve => requestAnimationFrame(resolve))

/** Opens and closes the map of a person. */
class Shown {
  @tracked map = true
}

/** The awareness of a document that the host can close, as the stage of the meet page does. */
class Opened {
  @tracked awareness: MemoryAwareness | undefined
  constructor(awareness: MemoryAwareness) {
    this.awareness = awareness
  }
}

module('Ember | <Inlay::MapFollow>', function (hooks) {
  setupRenderingTest(hooks)

  test('writes its camera to the view, and writes a move of the user (FR-11)', async function () {
    const ana = new MemoryAwareness({ id: 'ana', name: 'Ana', color: '#1d4ed8' })
    // Chi sees the state of Ana, so Chi can follow Ana.
    const chi = new MemoryAwareness({ id: 'chi', name: 'Chi', color: '#0f766e' })
    ana.onChange(() => chi.peer('ana', ana.getStates().get(ana.clientId)!))
    const yielded = new Yielded()
    await render(
      <template>
        <MapFollow @awareness={{ana}} @camera={{paris}} data-test-ana as |map|>
          {{yielded.keep map}}
        </MapFollow>
        <MapFollow @awareness={{chi}} @camera={{oslo}} data-test-chi />
      </template>,
    )
    const anaMap = MapHarness.at(ember(), testId('ana'))
    const chiMap = MapHarness.at(ember(), testId('chi'))
    await anaMap.camera.should.deep.equal(paris)
    await chiMap.people.should.deep.equal(['Ana'])
    await chiMap.follow('Ana')
    await chiMap.camera.should.deep.equal(paris)
    await yielded.move(rome, true)
    await anaMap.camera.should.deep.equal(rome)
    // The write of the camera can wait for the end of its interval of 100 ms.
    await waitUntil(() => JSON.stringify(views(chi)[0]?.value) === JSON.stringify(rome))
    await chiMap.camera.should.deep.equal(rome)
  })

  test('follows the camera of a person until the user pans (FR-11)', async function () {
    const ana = new MemoryAwareness({ id: 'ana', name: 'Ana', color: '#1d4ed8' })
    ana.peer('c2', { user: ben, view: rome })
    const yielded = new Yielded()
    await render(
      <template>
        <MapFollow @awareness={{ana}} @camera={{paris}} as |map|>{{yielded.keep map}}</MapFollow>
      </template>,
    )
    const view = new MapHarness(ember())
    await view.state.should.equal('idle')
    await view.people.should.deep.equal(['Ben'])
    await view.follow('Ben')
    await view.state.should.equal('following')
    await view.status.should.equal('You follow Ben')
    await view.pressed.should.deep.equal(['Following Ben'])
    // The frame of the map has the colour of the person.
    await view.frame.should.equal('#b91c1c')
    await view.camera.should.deep.equal(rome)
    ana.peer('c2', { user: ben, view: oslo })
    await settled()
    await view.camera.should.deep.equal(oslo)
    // The map moves to the new camera: a move of the code does not stop follow.
    await yielded.move(oslo, false)
    await view.state.should.equal('following')
    await yielded.move(paris, true)
    await view.state.should.equal('idle')
    await view.camera.should.deep.equal(paris)
    ana.peer('c2', { user: ben, view: rome })
    await settled()
    await view.camera.should.deep.equal(paris)
  })

  test('stops follow when the person leaves, or when the user stops it', async function () {
    const ana = new MemoryAwareness({ id: 'ana', name: 'Ana', color: '#1d4ed8' })
    ana.peer('c2', { user: ben, view: rome })
    await render(<template><MapFollow @awareness={{ana}} @camera={{paris}} /></template>)
    const view = new MapHarness(ember())
    await view.follow('Ben')
    ana.leave('c2')
    await settled()
    await view.state.should.equal('idle')
    await view.camera.should.deep.equal(rome)
    ana.peer('c2', { user: ben, view: oslo })
    await settled()
    await view.follow('Ben')
    await view.camera.should.deep.equal(oslo)
    await view.unfollow()
    await view.state.should.equal('idle')
    await view.frame.should.equal(null)
    // A click on the pressed chip also stops follow.
    await view.follow('Ben')
    await view.state.should.equal('following')
    await view.follow('Ben')
    await view.state.should.equal('idle')
    await view.pressed.should.deep.equal([])
  })

  test('two maps that see each other render in one page', async function () {
    const ana = new MemoryAwareness({ id: 'ana', name: 'Ana', color: '#1d4ed8' })
    const chi = new MemoryAwareness({ id: 'chi', name: 'Chi', color: '#0f766e' })
    mirror(ana, chi, 'ana')
    mirror(chi, ana, 'chi')
    await render(
      <template>
        <MapFollow @awareness={{ana}} @camera={{paris}} data-test-ana />
        <MapFollow @awareness={{chi}} @camera={{oslo}} data-test-chi />
      </template>,
    )
    await MapHarness.at(ember(), testId('ana')).people.should.deep.equal(['Chi'])
    await MapHarness.at(ember(), testId('chi')).people.should.deep.equal(['Ana'])
  })

  test('ignores a view that is not a camera (the awareness is not trusted)', async function () {
    const ana = new MemoryAwareness({ id: 'ana', name: 'Ana', color: '#1d4ed8' })
    ana.peer('c2', { user: ben, view: { slide: 'intro' } })
    ana.peer('c3', {
      user: { id: 'chi', name: 'Chi', color: '#0f766e' },
      view: { ...rome, lat: 99 },
    })
    await render(<template><MapFollow @awareness={{ana}} @camera={{paris}} /></template>)
    await new MapHarness(ember()).people.should.deep.equal([])
  })

  test('yields the pointer of each other person, and writes the pointer of the user', async function () {
    const ana = new MemoryAwareness({ id: 'ana', name: 'Ana', color: '#1d4ed8' })
    const chi = new MemoryAwareness({ id: 'chi', name: 'Chi', color: '#0f766e' })
    mirror(ana, chi, 'ana')
    ana.peer('c2', { user: ben, view: rome, cursor: { x: 12.4, y: 41.8 } })
    // A latitude that is not on the map is not a pointer: `project` of MapLibre throws for it.
    ana.peer('c4', {
      user: { id: 'eli', name: 'Eli', color: '#7c3aed' },
      cursor: { x: 0, y: 1000 },
    })
    // A cursor that is not a point is not a pointer (the awareness is not trusted).
    ana.peer('c3', { user: { id: 'dee', name: 'Dee', color: '#7c3aed' }, cursor: { x: 'east' } })
    const yielded = new Yielded()
    await render(
      <template>
        <MapFollow @awareness={{ana}} @camera={{paris}} as |map|>{{yielded.keep map}}</MapFollow>
      </template>,
    )
    await new MapHarness(ember()).pointers.should.deep.equal([
      { name: 'Ben', lng: 12.4, lat: 41.8 },
    ])
    // The map gives the place of the pointer of the user, as MapLibre does.
    const listeners: Record<string, (event: { lngLat: { lng: number; lat: number } }) => void> = {}
    yielded.api!.onLoad({
      on: (type, listener) => (listeners[type] = listener),
      project: ([lng, lat]) => ({ x: lng, y: lat }),
    })
    listeners['mousemove']!({ lngLat: { lng: 2.3, lat: 48.8 } })
    await waitUntil(() => cursors(chi)[0]?.value.x === 2.3 && cursors(chi)[0]?.value.y === 48.8)
    // The pointer left the map.
    listeners['mouseout']!({ lngLat: { lng: 0, lat: 0 } })
    await waitUntil(() => cursors(chi).length === 0)
  })

  test('writes the pointer of the user one time in each frame', async function () {
    const ana = new MemoryAwareness({ id: 'ana', name: 'Ana', color: '#1d4ed8' })
    const yielded = new Yielded()
    const sent = new Sent(ana)
    const shown = new Shown()
    await render(
      <template>
        {{#if shown.map}}
          <MapFollow @awareness={{ana}} @camera={{paris}} as |map|>{{yielded.keep map}}</MapFollow>
        {{/if}}
        <output data-test-inlay data-state={{sent.text}} />
      </template>,
    )
    const places = new InlayHarness(ember())
    const listeners: Record<string, (event: { lngLat: { lng: number; lat: number } }) => void> = {}
    yielded.api!.onLoad({
      on: (type, listener) => (listeners[type] = listener),
      project: ([lng, lat]) => ({ x: lng, y: lat }),
    })
    const move = (lng: number) => listeners['mousemove']!({ lngLat: { lng, lat: 48 } })
    move(1)
    move(2)
    move(3)
    await nextFrame()
    await settled()
    await places.state.should.equal('{"x":3,"y":48}')
    // The pointer leaves the map before the frame of its last move.
    move(4)
    listeners['mouseout']!({ lngLat: { lng: 4, lat: 48 } })
    await nextFrame()
    await settled()
    await places.state.should.equal('{"x":3,"y":48} none')
    // The map closes before the frame of the last move.
    move(5)
    shown.map = false
    await settled()
    await nextFrame()
    await settled()
    await places.state.should.equal('{"x":3,"y":48} none')
  })

  test('writes the feature that the user selects, so the others see who edits it', async function () {
    const ana = new MemoryAwareness({ id: 'ana', name: 'Ana', color: '#1d4ed8' })
    const chi = new MemoryAwareness({ id: 'chi', name: 'Chi', color: '#0f766e' })
    mirror(ana, chi, 'ana')
    const yielded = new Yielded()
    const state = new Mode()
    await render(
      <template>
        <MapFollow @awareness={{ana}} @camera={{paris}} as |map|>{{yielded.keep map}}</MapFollow>
        <MapTools
          @awareness={{chi}}
          @features={{features}}
          @mode={{state.mode}}
          @onMode={{state.set}}
        />
      </template>,
    )
    const tools = new MapToolsHarness(ember())
    yielded.api!.onSelect({ id: 'f1' })
    await settled()
    await tools.features.should.deep.include({ name: 'Venue area', detail: 'Area · Ana edits it' })
    yielded.api!.onDeselect()
    await settled()
    await tools.features.should.deep.include({ name: 'Venue area', detail: 'Area' })
  })

  test('a new tool ends the edit of the selected feature', async function () {
    const ana = new MemoryAwareness({ id: 'ana', name: 'Ana', color: '#1d4ed8' })
    const yielded = new Yielded()
    const state = new Mode()
    await render(
      <template>
        <MapFollow @awareness={{ana}} @camera={{paris}} as |map|>
          {{yielded.keep map}}
          <DrawLike @mode={{state.mode}} @onDeselect={{map.onDeselect}} />
          <MapTools
            @awareness={{ana}}
            @features={{features}}
            @mode={{state.mode}}
            @onMode={{state.set}}
          />
        </MapFollow>
      </template>,
    )
    const tools = new MapToolsHarness(ember())
    yielded.api!.onSelect({ id: 'f1' })
    await settled()
    await tools.features.should.deep.include({ name: 'Venue area', detail: 'Area · you edit it' })
    await tools.choose('Line')
    await tools.state.should.equal('linestring')
    await tools.features.should.deep.include({ name: 'Venue area', detail: 'Area' })
  })

  test('removes the camera, the pointer and the selection of the user when the map closes', async function () {
    const ana = new MemoryAwareness({ id: 'ana', name: 'Ana', color: '#1d4ed8' })
    const chi = new MemoryAwareness({ id: 'chi', name: 'Chi', color: '#0f766e' })
    mirror(ana, chi, 'ana')
    const yielded = new Yielded()
    const state = new Mode()
    const shown = new Shown()
    await render(
      <template>
        {{#if shown.map}}
          <MapFollow @awareness={{ana}} @camera={{paris}} data-test-ana as |map|>
            {{yielded.keep map}}
          </MapFollow>
        {{/if}}
        <MapFollow @awareness={{chi}} @camera={{oslo}} data-test-chi />
        <MapTools
          @awareness={{chi}}
          @features={{features}}
          @mode={{state.mode}}
          @onMode={{state.set}}
        />
      </template>,
    )
    const chiMap = MapHarness.at(ember(), testId('chi'))
    const tools = new MapToolsHarness(ember())
    yielded.api!.onLoad({
      on: (type, listener) => {
        if (type === 'mousemove') listener({ lngLat: { lng: 2.3, lat: 48.8 } })
      },
      project: ([lng, lat]) => ({ x: lng, y: lat }),
    })
    yielded.api!.onSelect({ id: 'f1' })
    await nextFrame()
    await settled()
    await chiMap.pointers.should.deep.equal([{ name: 'Ana', lng: 2.3, lat: 48.8 }])
    await chiMap.follow('Ana')
    await chiMap.state.should.equal('following')
    await tools.features.should.deep.include({ name: 'Venue area', detail: 'Area · Ana edits it' })
    shown.map = false
    await settled()
    await chiMap.pointers.should.deep.equal([])
    await chiMap.people.should.deep.equal([])
    await chiMap.state.should.equal('idle')
    await tools.features.should.deep.include({ name: 'Venue area', detail: 'Area' })
  })
  test('removes the camera of the user when the host removes the awareness and the map together', async function () {
    const ana = new MemoryAwareness({ id: 'ana', name: 'Ana', color: '#1d4ed8' })
    const chi = new MemoryAwareness({ id: 'chi', name: 'Chi', color: '#0f766e' })
    mirror(ana, chi, 'ana')
    const opened = new Opened(ana)
    await render(
      <template>
        {{#if opened.awareness}}
          <MapFollow @awareness={{opened.awareness}} @camera={{paris}} data-test-ana />
        {{/if}}
        <MapFollow @awareness={{chi}} @camera={{oslo}} data-test-chi />
      </template>,
    )
    const chiMap = MapHarness.at(ember(), testId('chi'))
    await waitUntil(() => views(chi).length > 0)
    await chiMap.people.should.deep.equal(['Ana'])
    opened.awareness = undefined
    await settled()
    await chiMap.people.should.deep.equal([])
  })

  test('shows a feature: the camera goes to it, and the follow stops', async function () {
    const ana = new MemoryAwareness({ id: 'ana', name: 'Ana', color: '#1d4ed8' })
    ana.peer('c2', { user: ben, view: rome })
    const yielded = new Yielded()
    await render(
      <template>
        <MapFollow @awareness={{ana}} @camera={{paris}} as |map|>{{yielded.keep map}}</MapFollow>
      </template>,
    )
    const map = new MapHarness(ember())
    await map.follow('Ben')
    await map.state.should.equal('following')
    yielded.api!.show({ geometry: { type: 'Point', coordinates: [10, 0] } })
    await settled()
    await map.state.should.equal('idle')
    await map.camera.should.deep.equal({ ...rome, lng: 10, lat: 0 })
  })

  test('says that the map did not load, and tries again', async function () {
    const ana = new MemoryAwareness({ id: 'ana', name: 'Ana', color: '#1d4ed8' })
    const yielded = new Yielded()
    await render(
      <template>
        <MapFollow @awareness={{ana}} @camera={{paris}} as |map|>
          {{yielded.keep map}}
          <output data-test-inlay data-state={{if map.failed "failed" "well"}} />
        </MapFollow>
      </template>,
    )
    const map = new MapHarness(ember())
    await map.fault.should.equal('')
    // One picture that is lost is not a map that did not load.
    yielded.api!.onError({ type: 'error', error: new Error('a picture'), tile: {} })
    await settled()
    await map.fault.should.equal('')
    yielded.api!.onError({ type: 'error', error: new Error('the style') })
    await settled()
    await map.fault.should.equal('The map did not load')
    await new InlayHarness(ember()).state.should.equal('failed')
    await map.retry()
    await map.fault.should.equal('')
    await new InlayHarness(ember()).state.should.equal('well')
  })
})

module('Ember | <Inlay::MapTools>', function (hooks) {
  setupRenderingTest(hooks)

  test('shows the four tools, and gives the mode of a tool to its owner', async function () {
    const ana = new MemoryAwareness({ id: 'ana', name: 'Ana', color: '#1d4ed8' })
    const state = new Mode()
    await render(
      <template>
        <MapTools
          @awareness={{ana}}
          @features={{none}}
          @mode={{state.mode}}
          @onMode={{state.set}}
        />
      </template>,
    )
    const tools = new MapToolsHarness(ember())
    await tools.tools.should.deep.equal(['Select', 'Point', 'Line', 'Area'])
    await tools.state.should.equal('select')
    await tools.pressed.should.deep.equal(['Select'])
    await tools.choose('Line')
    await tools.state.should.equal('linestring')
    await tools.pressed.should.deep.equal(['Line'])
    await tools.choose('Area')
    await tools.state.should.equal('polygon')
    await tools.total.should.equal('0')
    await tools.features.should.deep.equal([])
  })

  test('the card shows each feature, and who edits it', async function () {
    const ana = new MemoryAwareness({ id: 'ana', name: 'Ana', color: '#1d4ed8' })
    const state = new Mode()
    await render(
      <template>
        <MapTools
          @awareness={{ana}}
          @features={{features}}
          @mode={{state.mode}}
          @onMode={{state.set}}
        />
      </template>,
    )
    const tools = new MapToolsHarness(ember())
    await tools.total.should.equal('3')
    await tools.features.should.deep.equal([
      { name: 'Venue area', detail: 'Area' },
      { name: 'Walk from the station', detail: 'Line' },
      { name: 'Point', detail: 'Point' },
    ])
    setSelection(ana, { kind: 'feature', ids: ['f1'] })
    ana.peer('c2', { user: ben, selection: { kind: 'feature', ids: ['f2'] } })
    // A selection of a different kind, and a selection of a field, are not an edit of a feature.
    ana.peer('c3', { user: ben, selection: { kind: 'card', ids: ['f3'] } })
    await settled()
    await tools.features.should.deep.equal([
      { name: 'Venue area', detail: 'Area · you edit it' },
      { name: 'Walk from the station', detail: 'Line · Ben edits it' },
      { name: 'Point', detail: 'Point' },
    ])
    setSelection(ana, null)
    ana.leave('c2')
    await settled()
    await tools.features.should.deep.equal([
      { name: 'Venue area', detail: 'Area' },
      { name: 'Walk from the station', detail: 'Line' },
      { name: 'Point', detail: 'Point' },
    ])
  })

  test('with @readOnly the card shows each feature, and the tools do not show', async function () {
    const ana = new MemoryAwareness({ id: 'ana', name: 'Ana', color: '#1d4ed8' })
    const state = new Mode()
    await render(
      <template>
        <MapTools
          @awareness={{ana}}
          @features={{features}}
          @mode={{state.mode}}
          @onMode={{state.set}}
          @readOnly={{true}}
        />
      </template>,
    )
    const tools = new MapToolsHarness(ember())
    await tools.tools.should.deep.equal([])
    await tools.total.should.equal('3')
    await tools.features.should.deep.equal([
      { name: 'Venue area', detail: 'Area' },
      { name: 'Walk from the station', detail: 'Line' },
      { name: 'Point', detail: 'Point' },
    ])
  })

  test('a button opens and closes the list of the card', async function () {
    const ana = new MemoryAwareness({ id: 'ana', name: 'Ana', color: '#1d4ed8' })
    const state = new Mode()
    await render(
      <template>
        <MapTools
          @awareness={{ana}}
          @features={{features}}
          @mode={{state.mode}}
          @onMode={{state.set}}
        />
      </template>,
    )
    const tools = new MapToolsHarness(ember())
    await tools.open.should.equal(false)
    await tools.toggle()
    await tools.open.should.equal(true)
    await tools.toggle()
    await tools.open.should.equal(false)
  })

  test('a row selects its feature, and only the selected feature has Delete', async function () {
    const ana = new MemoryAwareness({ id: 'ana', name: 'Ana', color: '#1d4ed8' })
    const state = new Mode()
    const shown = new Listed()
    const select = (feature: StoredFeature) =>
      setSelection(ana, { kind: 'feature', ids: [feature.id] })
    await render(
      <template>
        <MapTools
          @awareness={{ana}}
          @features={{shown.features}}
          @mode={{state.mode}}
          @onMode={{state.set}}
          @onSelect={{select}}
          @onDelete={{shown.remove}}
        />
      </template>,
    )
    const tools = new MapToolsHarness(ember())
    await tools.selected.should.deep.equal([])
    await tools.deletes.should.equal(null)
    await tools.select('Walk from the station')
    await tools.selected.should.deep.equal(['Walk from the station'])
    await tools.deletes.should.equal('Delete Walk from the station')
    await tools.remove()
    await tools.features.should.deep.equal([
      { name: 'Venue area', detail: 'Area' },
      { name: 'Point', detail: 'Point' },
    ])
    await tools.deletes.should.equal(null)
  })
})
