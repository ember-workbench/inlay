# @inlay-ts/lattice

## 0.15.1

### Patch Changes

- @inlay-ts/core@0.15.1

## 0.15.0

### Patch Changes

- @inlay-ts/core@0.15.0

## 0.14.1

### Patch Changes

- @inlay-ts/core@0.14.1

## 0.14.0

### Minor Changes

- 9f475f1: The board and the slides:

  - `board()` has `remove(id)`: it removes a card and its field writes.
  - `<BoardCard>` has `@selected`: a dark ring on the card that this person selects. A card with only a
    title has no empty row below it.
  - The lanes of `board.css` run to the bottom of the board, with a hairline between them. Give the
    element with the class `inlay-board` a height. `<BoardLaneHeader>` shows its dot only with `@color`.
  - `<Slides>` has a menu on each slide: Duplicate (with `@copyBody`), Move up, Move down and Delete.
    The Delete key and a drag do the same. `@history` puts each action in one step of the undo,
    `@onDelete` tells the app, `@onReady` gives the controls of the deck, and `@readOnly` takes the
    tools away. The block `:thumbnail` draws a small picture of a slide in the list.
  - The faces of the people show on the slide that they look at.

### Patch Changes

- 8490e28: Fixes of `sheetCollab`:

  - When a workbook refuses an op of an apply, the ops before it have an undo step.
  - The undo of a new name such as `constructor` removes the name. Before, it threw.
  - When the peers remove the last sheet again, the document gets a new empty sheet. Before, the
    workbook kept the removed sheet.

- Updated dependencies [ff66c78]
- Updated dependencies [e625eb8]
- Updated dependencies [0cc9b25]
- Updated dependencies [530e0b5]
- Updated dependencies [f6f4704]
- Updated dependencies [4293391]
- Updated dependencies [b339973]
- Updated dependencies [ec71384]
- Updated dependencies [86a29a5]
- Updated dependencies [cd6c55f]
  - @inlay-ts/core@0.14.0

## 0.13.0

### Patch Changes

- Updated dependencies [bea332e]
  - @inlay-ts/core@0.13.0

## 0.12.0

### Patch Changes

- @inlay-ts/core@0.12.0

## 0.11.0

### Patch Changes

- @inlay-ts/core@0.11.0

## 0.10.0

### Minor Changes

- 13bdef1: A field write keeps the change of one field of a record when a different person moves the record or changes a different field at the same time (ADR 0013).

  - `@inlay-ts/core`: `Records.setField(id, field, value)` writes one field in its own key of the map. `undefined` removes the field. `get`, `all`, `children` and `tree` show the records with their field writes. `move` writes only the rank and the parent, `patch` writes a field that has a field write with a field write, and `remove` deletes the field writes. `withFields`, `fieldKey` and `fieldKeyParts` let a binding read the field writes.
  - `@inlay-ts/lattice`: `Board.setField(id, field, value)` writes one field of a card. `items` shows the cards with their field writes, and `move` keeps them.
  - `@inlay-ts/core`: each `Records` keeps an index of the field keys, so `get` reads only the keys of its record, not all the entries of the map.
  - `@inlay-ts/ember`: each tag of a card has its own field, `tag:<name>` (`true` or `false`), so two people who change two different tags of one card at the same time keep the two changes. `tagField(name)` gives the field of a tag, and `Board.setField(id, tagField(name), on)` writes it. `cardTags(card, order)` gives the tags of a card. `boardCardOf` shows the tags of the palette first, in the order of the palette. The `tags` list of an old card stays, and a tag field changes only its tag.

  Compatibility cost (accepted by the owner on 2026-12-22): a client of version 0.8.x or earlier does not read the field writes and the tag fields. It shows the value of the record without them, for example an old title or the old `tags` list. Use the new version on all the clients of a document.

### Patch Changes

- Updated dependencies [13bdef1]
  - @inlay-ts/core@0.10.0

## 0.9.0

### Patch Changes

- @inlay-ts/core@0.9.0

## 0.8.0

### Patch Changes

- 1a3d93f: The board has the look and the motion of the new design (`docs/design/board`).

  - `@inlay-ts/ember`: `<Inlay::BoardCard>` shows the tag chips, the title, the avatar of the assignee and the due date of a card. It also shows the ring and the name tag of a person who selects the card. `<Inlay::BoardLaneHeader>` shows the status dot, the name, the count and the add button of a lane. `boardCardOf` reads the fields `tags`, `assignee` and `due` of a card record. `@inlay-ts/ember/board.css` has the styles and the motion of a `<LatticeBoard @dropPlace='gap'>`: the pickup, the tilt, the gap, the put-down and the landed ring. With `prefers-reduced-motion`, it has no animation, and the lifted card has no tilt and no larger scale.
  - `@inlay-ts/test-support`: `BoardCardHarness` reads the fields of a card. `BoardHarness` reads the states of a drag (`state`, `dropTarget`, `slot`, `preview`, `landed`) and drags a card (`startDrag`, `moveDrag`, `endDrag`, `drag`). `BoardLaneHarness.cards` gives the titles of the cards, and `await card(title)` gives the `BoardCardHarness` of the card with exactly that title. `select(title)` also finds the card with exactly that title. `BoardLaneHeaderHarness` reads the title of a lane (`label`, `cardCount`, `canAdd`) and clicks its add button (`add`), and `await BoardHarness.header(name)` gives it. `AppWindowHarness` gets `choose`, `toggle` and `isChecked`.
  - `@inlay-ts/lattice`: the README tells how to show a board with the new components. The board needs Lattice 1.6.0 or later for the gap.

- Updated dependencies [aa775bc]
- Updated dependencies [e513db8]
  - @inlay-ts/core@0.8.0

## 0.7.0

### Patch Changes

- Updated dependencies [05027b7]
- Updated dependencies [97907ee]
- Updated dependencies [44b4d09]
  - @inlay-ts/core@0.7.0

## 0.6.0

### Patch Changes

- Updated dependencies [873df6e]
- Updated dependencies [e21df14]
- Updated dependencies [e21df14]
- Updated dependencies [e21df14]
  - @inlay-ts/core@0.6.0

## 0.5.0

### Patch Changes

- @inlay-ts/core@0.5.0

## 0.4.0

### Patch Changes

- @inlay-ts/core@0.4.0

## 0.3.0

### Patch Changes

- Updated dependencies [5b8cc41]
- Updated dependencies [5b8cc41]
  - @inlay-ts/core@0.3.0

## 0.2.0

### Patch Changes

- @inlay-ts/core@0.2.0

## 0.1.0

### Minor Changes

- a4c930c: The sheet kind (I16): `sheet` in the kind registry, and `@inlay-ts/lattice/sheet` with
  `writeSheetOps`, `readSheet` and `sheetCollab`, the `SheetCollab` of the Lattice sheet. New
  `SheetHarness`.
- 4fc830a: `board(map, { lane })` gives a Lattice board on a map of cards with a string rank: `items()`,
  `add`, `move` (the `@onMove` of a `LatticeBoard`) and `onChange`. Number ranks from a board
  before Inlay sort first, and a card that moves gets a string rank. `compareBoardRanks` sorts the
  two kinds of rank.

### Patch Changes

- Updated dependencies [a4c930c]
- Updated dependencies [bad670f]
- Updated dependencies [f7bcf90]
- Updated dependencies [0ff9cd4]
- Updated dependencies [6d67af3]
  - @inlay-ts/core@0.1.0
