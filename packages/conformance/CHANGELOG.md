# @inlay-ts/conformance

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

### Minor Changes

- 5b8cc41: The meeting kind (ADR 0006): `meeting` in the kind registry, and `Meeting` with the agenda, the
  chat, the raised hands, the reactions, the documents of the meeting, the roles and the requests
  of the hosts. The conformance suite runs it on Yjs, Loro and Automerge.
- 5b8cc41: Present a document in a meeting (WI-B4): `present`, `presentation` and `stopPresenting` of
  `Meeting`, in the map `meeting:present`. `<MeetingPanel>` has a fifth tab, Documents, with an
  open and a present button for each document. With `@onOpenDocument`, a person can follow the
  presenter. `MeetingPanelHarness` reads the documents and the presenter, and follows.

### Patch Changes

- Updated dependencies [5b8cc41]
- Updated dependencies [5b8cc41]
  - @inlay-ts/core@0.3.0

## 0.2.0

### Patch Changes

- @inlay-ts/core@0.2.0

## 0.1.0

### Minor Changes

- bad670f: `@inlay-ts/core` gives records with a string rank on a structural `RecordMap`: `records(map)`
  with `put`, `patch`, `move`, `remove`, `children` and `parentOf`, and `rankBetween` and
  `compareRanks`. A record with a deleted parent shows under the root, and a parent loop breaks at
  its smallest id (ADR 0001). `@inlay-ts/conformance` gives `pipe`, `sync` and `REMOTE`, and runs
  the record convergence suite on Yjs, Loro and Automerge.
- 192a4ef: Co-edited code (FR-4). `codeSync(handle)` of `@inlay-ts/codemirror` binds CodeMirror 6 to the
  text `code` of a Yjs document (`DocHandle.text` of Dovetail 2.0), with the remote cursors of the
  awareness. `mountCode(handle)` makes the editor for `<Code>` of `@inlay-ts/ember`, which shows
  the `CapabilityError` on Loro and Automerge. `CodeHarness` reads the editor.
  `pipeAwareness` of `@inlay-ts/conformance` sends the awareness states between two documents.

### Patch Changes

- Updated dependencies [a4c930c]
- Updated dependencies [bad670f]
- Updated dependencies [f7bcf90]
- Updated dependencies [0ff9cd4]
- Updated dependencies [6d67af3]
  - @inlay-ts/core@0.1.0
