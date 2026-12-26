---
'@inlay-ts/ember': minor
'@inlay-ts/test-support': minor
---

`<Inlay::Outline>` edits its items in place: a click, Enter or F2 starts the edit, Enter adds an item
below, Tab and Shift+Tab move it, and Delete deletes it with the items in it. An item with children
has a button that opens and closes it, and a closed item tells how many items are in it. New
arguments: `@history` (a `RecordHistory`) for an undo of one person, `@onDelete` for a message, and
`@onReady` for a tool row of your own. The styles are in the package.
