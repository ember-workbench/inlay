# Map

A map document keeps the features that people draw on a Meridian map. Each feature is one
record of `records:map`, with its id as the key, so the changes of two different features merge.
It works on each engine.

## Bind Meridian Draw

`drawSync(records)` of `@inlay-ts/meridian` binds `<Draw>` of `@meridian-ts/draw` to the records:

```ts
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
```

- `onChange` goes to `@onChange` of `<Draw>`. It writes only the features that changed.
  Give the same array back to `<Draw>` as `@features`: with an older array, `<Draw>` brings back a
  feature that the user deleted.
- It does not write a feature that the user still draws (`properties.currentlyDrawing`), or the
  helper points of terra-draw.
- It removes a feature only when the user deletes it.
- `features()` goes to `@features`. It reads only valid features from the document: an id that is
  a UUID v4, a point, a line or a polygon with valid coordinates, and a known mode.
- `subscribe(listener)` calls the listener after each remote change. It does not call it for the
  changes of the user, so a list of the features reads `features()` again after `onChange`.

`<Draw>` changes only the features with a changed id, so the feature that a person draws stays.
A remote change drops the selection in `<Draw>`.

## Follow a person

`<MapFollow>` of `@inlay-ts/ember` owns the camera. It gives `camera` and `onMove` to the map in
its block, and writes the camera to the awareness field `view`, at most 10 times each second. It
uses the follow statechart of the slides:

```ts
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
```

While the user follows a person, the camera is the camera of that person. A move that the map
makes to follow has no original event, so it does not stop follow. When the user pans or zooms,
follow stops, and the component writes the camera of the user again.

Each other person has a chip on the map. A click on a chip follows the person, and a click on the
chip of the person stops follow. During follow, the map has a frame in the colour of the person and the
note "You follow Ben". In a map narrower than 760 px, only the chip shows the follow.

## The pointers, the tools and the list

`<MapFollow>` also yields what the other controls of the map need:

- `onLoad` goes to `@onLoad` of the map. The component then writes the place of the pointer of the
  user to the awareness field `cursor`, as a longitude and a latitude, and shows the pointer of
  each other person on the map. The map must be the first element of the block.
- `onSelect` and `onDeselect` go to `<Draw>`. They write the feature that the user edits to the
  awareness field `selection`, with the kind `feature`.

- `show` moves the map to a feature. The zoom stays, but a feature that is too large for it gets a
  smaller zoom.
- `onError` goes to `@onError` of the map. When the style or the pictures of the map do not load,
  the component shows "The map did not load" with the button **Try again**. `failed` is true during
  that time: show a new map with a style that has no pictures then, so the features stay. A map
  whose first style did not load does not take a different style.

`<MapTools>` goes in the block of `<MapFollow>`, after the map. It shows the tools Select, Point,
Line and Area in a row above the map. At the side of the map, the list "On the map" has the name and
the type of each feature, and the initial of the person who edits it. In a map narrower than 640 px,
the list is below the map, and a button opens it.

With `@onSelect`, each row of the list is a button that gives you its feature: select the feature in
Draw, and call `show`. With `@onDelete`, the list has the button **Delete** for the feature that the
user edits.

`MapHarness` reads the camera and the people to follow, and `MapToolsHarness` reads the tools and
the card:

```ts
const map = new MapHarness(ember())
await map.follow('Ben')
await map.state.should.equal('following')
await map.camera.should.deep.equal(rome)
```
