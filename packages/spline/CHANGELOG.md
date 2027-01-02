# @inlay-ts/spline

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

### Patch Changes

- df5c1ea: - The selection in the presence loses an element that the person or a peer removes.
  - `toJsonCanvas` keeps the elements with a type of the app, and leaves out an edge to a node that
    is not there.
  - `fromJsonCanvas` refuses a node with a size below 0. Before, it wrote a node that never showed.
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

- 4ecd1d8: `splineSync(board, { origin, awareness })` binds the whiteboard records to a Spline `<Flow>`:
  node and edge changes become record writes, a selection goes to presence only, and remote
  changes come back as Spline changes. `toJsonCanvas` and `fromJsonCanvas` export and import JSON
  Canvas.
- f8f9c6c: `applyNodeChanges` and `applyEdgeChanges` of `@inlay-ts/spline` apply Spline changes to the nodes
  and the edges of the app, for the controlled `<Flow>`. The change types accept the data of Spline
  (`Record<string, unknown>`), and a change with data that is not JSON writes nothing.
  `BoardLaneHarness`, `FormHarness` and `WhiteboardHarness` read a Lattice board, a Formwright form
  and a Spline whiteboard on Inlay.
  `formAnswers` of `@inlay-ts/formwright` takes `read`: in Ember, give `get` of `@ember/object`, so
  that a form renders a remote change.

### Patch Changes

- Updated dependencies [a4c930c]
- Updated dependencies [bad670f]
- Updated dependencies [f7bcf90]
- Updated dependencies [0ff9cd4]
- Updated dependencies [6d67af3]
  - @inlay-ts/core@0.1.0
