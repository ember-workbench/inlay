---
'@inlay-ts/ember': minor
'@inlay-ts/test-support': minor
---

A board can show the steps of one process. `<Inlay::BoardCard>` gets `@subtitle`, `@status`,
`@statusTone` and `@progress`, and `<Inlay::BoardLaneHeader>` gets `@icon` and `@description`. The
class `inlay-board-steps` of `board.css` puts the lane titles on a line that goes from step to step.
`--inlay-board-font` gives the board the font of the host app. `BoardCardHarness` and
`BoardLaneHeaderHarness` read the new parts.

A person can now move a card with the keyboard to a lane that has no card. Before, the card went
back to its old place.

The title and the second line of a card each follow the direction of their own text.
