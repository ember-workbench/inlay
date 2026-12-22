---
'@inlay-ts/ember': minor
'@inlay-ts/test-support': minor
---

The map has its controls on the map. `<Inlay::MapFollow>` shows a chip for each person, a frame
and a note during follow, and the pointers of the other people. It also yields `onLoad` for the map,
and `onSelect` and `onDeselect` for `<Draw>`.
The new `<Inlay::MapTools>` shows the draw tools and a card with the features and who edits each
one. The status of follow is now `You follow Ben`, and `MapToolsHarness` reads the tools.
