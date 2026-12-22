# @inlay-ts/lattice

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
