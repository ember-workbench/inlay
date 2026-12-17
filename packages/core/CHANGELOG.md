# @inlay-ts/core

## 0.5.0

No changes in this release.

## 0.4.0

No changes in this release.

## 0.3.0

### Minor Changes

- 5b8cc41: The meeting kind (ADR 0006): `meeting` in the kind registry, and `Meeting` with the agenda, the
  chat, the raised hands, the reactions, the documents of the meeting, the roles and the requests
  of the hosts. The conformance suite runs it on Yjs, Loro and Automerge.
- 5b8cc41: Present a document in a meeting (WI-B4): `present`, `presentation` and `stopPresenting` of
  `Meeting`, in the map `meeting:present`. `<MeetingPanel>` has a fifth tab, Documents, with an
  open and a present button for each document. With `@onOpenDocument`, a person can follow the
  presenter. `MeetingPanelHarness` reads the documents and the presenter, and follows.

## 0.2.0

No changes in this release.

## 0.1.0

### Minor Changes

- a4c930c: The sheet kind (I16): `sheet` in the kind registry, and `@inlay-ts/lattice/sheet` with
  `writeSheetOps`, `readSheet` and `sheetCollab`, the `SheetCollab` of the Lattice sheet. New
  `SheetHarness`.
- bad670f: `@inlay-ts/core` gives records with a string rank on a structural `RecordMap`: `records(map)`
  with `put`, `patch`, `move`, `remove`, `children` and `parentOf`, and `rankBetween` and
  `compareRanks`. A record with a deleted parent shows under the root, and a parent loop breaks at
  its smallest id (ADR 0001). `@inlay-ts/conformance` gives `pipe`, `sync` and `REMOTE`, and runs
  the record convergence suite on Yjs, Loro and Automerge.
- f7bcf90: The kind registry: `createDoc`, `openDoc`, `KindError` and `CapabilityError`, with the kind and
  the version in the map `inlay:meta` (ADR 0004). Selection and view presence: `setSelection`,
  `selections`, `setView` and `views`. `<PresenceRing>` shows who selects a record or a field,
  and `PresenceRingHarness` reads it. `MemoryMap` and `MemoryAwareness` are a map and an awareness
  in memory, with no CRDT engine.
- 0ff9cd4: Slides: `slideField(id)` gives the Tiptap field `slide:<id>` of a slide. `<Slides>` shows the
  ranked slide records, moves a slide with Alt+ArrowUp and Alt+ArrowDown, gives the body block the
  field of the current slide, and follows the slide of a different person. `FollowMachine` is the
  Switchyard statechart of follow mode (ADR 0002), with the states `idle` and `following`.
  `SlidesHarness` reads the deck.
- 6d67af3: Polls: `Poll` of `@inlay-ts/core` keeps one vote for each user as the key of the user id in the
  map `votes:<poll>`, and `openDoc(handle, 'poll')` gives it. `<Poll>` shows the question, the
  options with their votes and a button that closes the poll, and `PollHarness` reads it. A poll
  is not a secure ballot.
