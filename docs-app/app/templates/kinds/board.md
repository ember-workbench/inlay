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
  tags: ['Docs'],
  assignee: 'Jo Grant',
  due: '2027-01-08',
})
```

| Field      | Value                                    |
| ---------- | ---------------------------------------- |
| `title`    | The title of the card.                   |
| `tags`     | A list of tag names. Optional.           |
| `assignee` | The name of the person. Optional.        |
| `due`      | The due date, as `YYYY-MM-DD`. Optional. |

## Show the board

`@inlay-ts/ember` has the look of the board:

- `<Inlay::BoardCard>` is the content of a card: the tag chips, the title, the avatar of the
  assignee and the due date. `@ring` and `@ringLabel` show a ring and a name tag when a
  different person selects the card.
- `<Inlay::BoardLaneHeader>` is the title of a lane: a status dot, the name, the count and an
  add button (with `@onAdd`).
- `boardCardOf(card, palette)` reads the fields of a card record. The palette gives the colour
  of each tag and of each person.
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
