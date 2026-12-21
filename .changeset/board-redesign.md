---
'@inlay-ts/ember': minor
'@inlay-ts/test-support': minor
'@inlay-ts/lattice': patch
---

The board has the look and the motion of the new design (`docs/design/board`).

- `@inlay-ts/ember`: `<Inlay::BoardCard>` shows the tag chips, the title, the avatar of the assignee and the due date of a card. It also shows the ring and the name tag of a person who selects the card. `<Inlay::BoardLaneHeader>` shows the status dot, the name, the count and the add button of a lane. `boardCardOf` reads the fields `tags`, `assignee` and `due` of a card record. `@inlay-ts/ember/board.css` has the styles and the motion of a `<LatticeBoard @dropPlace='gap'>`: the pickup, the tilt, the gap, the put-down and the landed ring. With `prefers-reduced-motion`, it has no animation, and the lifted card has no tilt and no larger scale.
- `@inlay-ts/test-support`: `BoardCardHarness` reads the fields of a card. `BoardHarness` reads the states of a drag (`state`, `dropTarget`, `slot`, `preview`, `landed`) and drags a card (`startDrag`, `moveDrag`, `endDrag`, `drag`). `BoardLaneHarness.cards` gives the titles of the cards, and `await card(title)` gives the `BoardCardHarness` of the card with exactly that title. `select(title)` also finds the card with exactly that title. `BoardLaneHeaderHarness` reads the title of a lane (`label`, `cardCount`, `canAdd`) and clicks its add button (`add`), and `await BoardHarness.header(name)` gives it. `AppWindowHarness` gets `choose`, `toggle` and `isChecked`.
- `@inlay-ts/lattice`: the README tells how to show a board with the new components. The board needs Lattice 1.6.0 or later for the gap.
