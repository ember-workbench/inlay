# Presence

Each client writes what it selects to the awareness field `selection`: the ids of records of a
kind, or the id of a field. The components show the selection of each other person.

## Write the selection

```ts
setSelection(awareness, { kind: 'outline', ids: ['plan'] })
```

`awareness` is the awareness of a Dovetail document (`handle.awareness`). `setSelection(awareness,
null)` removes the selection. `selections(awareness)` gives the selection of each other client,
with its user. Inlay checks each remote state, and shows a color that is not a hex color as
gray.

## Show who selects a record

`<PresenceRing>` puts a ring around its content, with the name of each other person who selects
`@target`. A person with two tabs shows one time. The name goes when the awareness of the person
goes, for example when the person closes the tab.

```ts
await render(
  <template>
    <PresenceRing @awareness={{awareness}} @target='plan'>Plan the release</PresenceRing>
  </template>,
)
```

## Test it

`PresenceRingHarness` reads the state (`selected` or `idle`) and the names:

```ts
const ring = new PresenceRingHarness(ember())
await ring.state.should.equal('selected')
await ring.names.should.deep.equal(['Ben'])
```

## The view

Each client can also write its view to the awareness field `view`: a canvas viewport, a map
camera or a slide id. `setView(awareness, view)` writes it, and `views(awareness)` reads the
view of each other client. The slides, the whiteboard and the map use it to follow a person.

## The cursor

Each client can write its pointer to the awareness field `cursor`: a point in the units of the
canvas, and the place of each record that the person drags. `setCursor(awareness, cursor)` writes
it, and `setCursor(awareness, null)` removes it. `cursors(awareness)` reads the cursor of each
other client, with its user. The [whiteboard demo](../demos/whiteboard.md) uses it to show the cursor
of each person, and a note at the place of a drag before the drop.
