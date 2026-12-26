---
'@inlay-ts/ember': minor
'@inlay-ts/meridian': minor
'@inlay-ts/test-support': minor
---

The map has a list that works, and the poll has neutral colours.

- `<Inlay::MapTools>` shows the tools in a row above the map and the list of the features at its
  side. With `@onSelect` a row is a button, and with `@onDelete` the selected feature has a button
  that deletes it.
- `<Inlay::MapFollow>` also yields `show`, which moves the map to a feature, and `onError` with
  `failed`, which tell the user that the map did not load. It writes the pointer of the user one
  time in each frame, and a chip has no pressed state: its name says what a click does.
- `cameraOn` of `@inlay-ts/meridian` gives the camera that shows a feature.
- `<Inlay::Poll>` shows the counts of the votes in neutral colours, and says who can close the poll.
