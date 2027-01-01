# Board

A board document keeps cards in lanes, for a Lattice board (`@ember-lattice/ember`). Each card
is one value of the map `records:board`, with its id as the key. It works on each engine.

## Make a board

`board(map, { lane })` of `@inlay-ts/lattice` gives the cards. `lane` is the field of a card
that is its lane key:

```ts
const handle = engine.create()
createDoc(handle, 'board')
const cards = board(openDoc(handle, 'board'), { lane: 'status' })
cards.add({ id: 'c1', title: 'Write the PRD', status: 'todo' })
```

A card can also have tags, an assignee and a due date:

```ts
cards.add({
  id: 'c2',
  title: 'Build the relay',
  status: 'todo',
  'tag:Docs': true,
  assignee: 'Jo Grant',
  due: '2027-01-08',
})
```

| Field        | Value                                                                          |
| ------------ | ------------------------------------------------------------------------------ |
| `title`      | The title of the card.                                                         |
| `tag:<name>` | `true` when the card has the tag `<name>`, `false` when not. Optional.         |
| `tags`       | A list of tag names: the tags of a card of 0.8 or earlier. The board reads it. |
| `assignee`   | The name of the person. Optional.                                              |
| `due`        | The due date, as `YYYY-MM-DD`. Optional.                                       |

Each tag has its own field, so two people who change two different tags of one card at the same
time keep the two changes. `tagField(name)` of `@inlay-ts/ember` gives the field of a tag.
`cardTags(card, order)` gives the tags of a card: the tags of `order` first, then the other tags.
A tag field changes one tag of the `tags` list of an old card.

## Change a card

`setField(id, field, value)` writes one field of a card in its own key of the map
([ADR 0013](https://github.com/ember-workbench/inlay/blob/main/docs/adr/0013-field-writes.md)).
When a different person moves the card or changes a different field at the same time, the two
changes stay. `undefined` removes the field. `setField` does not write `id` or `rank`: `move`
writes them. It gives the card with the change.

To add a tag, write `true` in its field. To remove it, write `false`. On an old card, the
`tags` list stays, and the field of a tag changes only that tag:

```ts
cards.setField('c2', 'assignee', 'Mara Kim')
cards.setField('c2', tagField('Relay'), true)
```

Two parallel writes of the same field keep one value: the last write wins. A client of version
0.8 or earlier does not read the field writes. Use the same version on each client.

## Show the board

`@inlay-ts/ember` has the look of the board:

- `<Inlay::BoardCard>` is the content of a card: the tag chips, the title, the avatar of the
  assignee and the due date. `@ring` and `@ringLabel` show a ring and a name tag when a
  different person selects the card.
- `<Inlay::BoardLaneHeader>` is the title of a lane: a status dot, the name, the count and an
  add button (with `@onAdd`).
- `boardCardOf(card, palette)` reads the fields of a card record. The palette gives the colour
  of each tag and of each person. The tags of the palette come first, in the order of the
  palette.
- `@inlay-ts/ember/board.css` has the styles and the motion. The two components load it. Put
  the board in an element with the class `inlay-board`. Do not load the board styles of
  `@ember-lattice/theme` with it.

`items()` gives the cards by rank, then by id. Give them to `@items`, and read them again after
each `onChange`. `move` is the `@onMove` of `<LatticeBoard>`: it writes the lane and a string rank
of the card, so the moves of two people merge.

`@dropPlace='gap'` is necessary for the motion (Lattice 1.6.0 or later). During a drag the other
cards move to open a gap at the drop place. With no `@dropPlace`, the board shows a line at the
drop place, and the cards do not move.

```gts
const LANES = [
  { key: 'todo', label: 'To do', color: '#8b8b96' },
  { key: 'done', label: 'Done', color: '#059669' },
]
const PALETTE = { tags: { Docs: '#2563eb' }, people: { 'Jo Grant': '#2563eb' } }
const statusOf = (card: Card) => String(card['status'])
const titleOf = (card: Card) => String(card['title'])
const viewOf = (card: Card) => boardCardOf(card, PALETTE)

class SharedBoard extends Component<{ Args: { cards: Board; label: string } }> {
  @tracked items: Card[]

  constructor(owner: Owner, args: { cards: Board; label: string }) {
    super(owner, args)
    this.items = args.cards.items()
    registerDestructor(
      this,
      args.cards.onChange(() => (this.items = args.cards.items())),
    )
  }

  <template>
    <div class='inlay-board'>
      <LatticeBoard
        @items={{this.items}}
        @label={{@label}}
        @laneOf={{statusOf}}
        @onMove={{@cards.move}}
        @cardLabel={{titleOf}}
        @estimateSize={{118}}
        @dropPlace='gap'
        as |b|
      >
        {{#each LANES key='key' as |lane|}}
          <b.Lane @key={{lane.key}} @label={{lane.label}}>
            <:header as |title|>
              <BoardLaneHeader
                @label={{title.label}}
                @count={{title.count}}
                @color={{lane.color}}
              />
            </:header>
          </b.Lane>
        {{/each}}
        <b.Card as |card|>
          {{#let (viewOf card) as |view|}}
            <BoardCard
              @title={{view.title}}
              @tags={{view.tags}}
              @assignee={{view.assignee}}
              @due={{view.due}}
            />
          {{/let}}
        </b.Card>
      </LatticeBoard>
    </div>
  </template>
}
```

`BoardCardHarness` reads the fields of a card. `await BoardHarness.lane(name).card(title)` gives
it:

```ts
const peerBoard = BoardHarness.at(ember(), role('region', { name: 'Peer' }))
const card = await peerBoard.lane('To do').card('Build the relay')
await card.tags.should.deep.equal(['Docs'])
await card.assignee.should.equal('Jo Grant')
await card.due.should.equal('Jan 8')
```

`BoardLaneHeaderHarness` reads the title of a lane: `label`, `cardCount` and `canAdd`. Its
`add` clicks the add button. `await BoardHarness.header(name)` gives it, and `cardCount(name)`
and `add(name)` of `BoardHarness` use it.

## Show the steps of a process

Add the class `inlay-board-steps` when the lanes are the steps of one process. The lane titles are
then on a line that goes from step to step, and the cards are larger.

- `@icon` and `@description` of `<Inlay::BoardLaneHeader>` give the picture of the step and a
  second line, for example where the cards come from.
- `@subtitle` of `<Inlay::BoardCard>` is a second line of the card.
- `@progress` shows a bar with one part for each part of the work. A screen reader does not read
  the bar, so write the same fact in `@status`.
- `@statusTone` is the colour of the status: `neutral`, `good` or `attention`. Do not use the colour
  as the only sign.

The cards can come from a different place than an Inlay document. This board has a plain list:

```gts
const STEPS = [
  { key: 'building', label: 'Building', from: 'Pull requests', icon: buildingIcon },
  { key: 'live', label: 'Live', from: 'Back to the customer', icon: liveIcon },
]
const WORK = [
  {
    id: 'w1',
    step: 'building',
    title: 'Quote to invoice',
    customer: 'Harbor Pantry',
    parts: { done: 3, total: 5 },
    status: '3 of 5 parts merged',
  },
]
const stepOf = (work: (typeof WORK)[number]) => work.step

const StepsBoard = <template>
  <div class='inlay-board inlay-board-steps'>
    <LatticeBoard @items={{WORK}} @label='Steps' @laneOf={{stepOf}} @dropPlace='gap' as |b|>
      {{#each STEPS key='key' as |step|}}
        <b.Lane @key={{step.key}} @label={{step.label}}>
          <:header as |title|>
            <BoardLaneHeader
              @label={{title.label}}
              @count={{title.count}}
              @icon={{step.icon}}
              @description={{step.from}}
            />
          </:header>
        </b.Lane>
      {{/each}}
      <b.Card as |work|>
        <BoardCard
          @title={{work.title}}
          @subtitle={{work.customer}}
          @progress={{work.parts}}
          @status={{work.status}}
        />
      </b.Card>
    </LatticeBoard>
  </div>
</template>
```

The harness reads the new parts:

```ts
const steps = BoardHarness.at(ember(), role('region', { name: 'Steps' }))
await (await steps.header('Building')).description.should.equal('Pull requests')
const work = await steps.lane('Building').card('Quote to invoice')
await work.subtitle.should.equal('Harbor Pantry')
await work.progress.should.deep.equal({ done: 3, total: 5 })
await work.status.should.equal('3 of 5 parts merged')
```

The board has the font Inter. To give it the font of your app, set `--inlay-board-font` on an
element around the board.

## The motion of a drag

Lattice gives the state of a drag as attributes and custom properties, and `board.css` gives the
motion. With `prefers-reduced-motion: reduce`, the style sheet has no animation and no
transition, the lifted card has no tilt and no larger scale, and a drop moves the card at once.

| Step     | What the person sees                                                               |
| -------- | ---------------------------------------------------------------------------------- |
| Pickup   | The card lifts from its place: a larger scale, a deep shadow and an accent border. |
| Move     | The card tilts in the direction of the move. The other cards slide to open a gap.  |
| Target   | The gap shows a soft accent slot, and the lane of the gap gets an accent tint.     |
| Put down | The card moves to the slot. Then the document gets the move.                       |
| Landed   | The card presses down, and an accent ring fades out.                               |

`BoardHarness` reads these states and drags a card. `state()` is `idle`, `dragging` or
`dropping`:

```ts
const mine = BoardHarness.at(ember(), role('region', { name: 'Mine' }))
await mine.startDrag('Write the PRD')
await mine.state.should.equal('dragging')
await mine.moveDrag('Done', 0)
await mine.dropTarget.should.equal('Done')
await mine.slot.should.deep.equal({ lane: 'Done', index: 0 })
await mine.endDrag()
await settled()
await mine.landed.should.equal('Write the PRD')
await peerBoard.lane('Done').cards.should.deep.equal(['Write the PRD', 'Choose the engines'])
```

## The other boards

A move on one board shows on each board of the document. `BoardLaneHarness` reads the titles of
the cards of one lane:

```ts
await cards.move({ id: 'c2' }, 'done', 0, 'todo')
await settled()
const done = BoardLaneHarness.at(ember(), role('listbox', { name: 'Done' }), [
  role('region', { name: 'Peer' }),
])
await done.cards.should.deep.equal(['Build the relay', 'Write the PRD', 'Choose the engines'])
```
