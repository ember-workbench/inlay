---
'@inlay-ts/ember': minor
'@inlay-ts/lattice': minor
'@inlay-ts/test-support': minor
---

The board and the slides:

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
