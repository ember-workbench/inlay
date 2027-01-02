# @inlay-ts/meridian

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

- 22ae5eb: The map has a list that works, and the poll has neutral colours.

  - `<Inlay::MapTools>` shows the tools in a row above the map and the list of the features at its
    side. With `@onSelect` a row is a button, and with `@onDelete` the selected feature has a button
    that deletes it.
  - `<Inlay::MapFollow>` also yields `show`, which moves the map to a feature, and `onError` with
    `failed`, which tell the user that the map did not load. It writes the pointer of the user one
    time in each frame, and a chip has no pressed state: its name says what a click does.
  - `cameraOn` of `@inlay-ts/meridian` gives the camera that shows a feature.
  - `<Inlay::Poll>` shows the counts of the votes in neutral colours, and says who can close the poll.

### Patch Changes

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

### Patch Changes

- Updated dependencies [13bdef1]
  - @inlay-ts/core@0.10.0

## 0.9.0

### Patch Changes

- @inlay-ts/core@0.9.0

## 0.8.0

### Patch Changes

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

- 9b4e65e: Co-edited maps (FR-10, FR-11). `drawSync(records)` of `@inlay-ts/meridian` keeps each feature of
  Meridian Draw as one record by its id, and never writes a feature in progress. `<MapFollow>` of
  `@inlay-ts/ember` owns the camera of a `<MeridianMap>`, writes it to the awareness at most 10
  times each second, and follows the camera of a person with the follow statechart. `MapHarness`
  reads it.

### Patch Changes

- Updated dependencies [a4c930c]
- Updated dependencies [bad670f]
- Updated dependencies [f7bcf90]
- Updated dependencies [0ff9cd4]
- Updated dependencies [6d67af3]
  - @inlay-ts/core@0.1.0
