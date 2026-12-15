# @inlay-ts/ember

## 0.5.0

### Minor Changes

- 889f781: `<MeetingCall>`: each control has an icon before its label. The label is a `span` with the
  attribute `data-inlay-meeting-control-label`, so a host can hide it and show round icon buttons.
  The variable `--inlay-meeting-tile` sets the background of a tile; the default is `--muted`.
  `MeetingCallHarness` has `controlIcons()`.

### Patch Changes

- @inlay-ts/core@0.5.0
  - @inlay-ts/meridian@0.5.0

## 0.4.0

### Minor Changes

- 1b33b99: `@inlay-ts/ember` now takes the types of the call from `@dovetail-ts/call` 2.3.0, an optional
  peer dependency. `CallTrackKind`, `CallMediaTrack`, `CallRemoteTrack`, `CallLinkState` and
  `CallPeerLike` are now aliases of `TrackKind`, `MediaTrackLike`, `RemoteTrack`, `LinkState` and
  `CallPeer` of that package. The shapes did not change. `CallLike` did not change. Install
  `@dovetail-ts/call` to use these types or a real call.

### Patch Changes

- @inlay-ts/core@0.4.0
  - @inlay-ts/meridian@0.4.0

## 0.3.0

### Minor Changes

- 1c6f503: `<BookingPage>` is the public page of a booking page of `@inlay-ts/booking`. A visitor chooses a day and a time, and books with a name, an email and an optional note. A host changes its texts with `@texts` and its look with CSS custom properties. `BookingPageHarness` drives it in a test.
- 5b8cc41: The first meeting components (ADR 0006): `<MeetingPrejoin>`, `<MeetingCall>` and `<MeetingPanel>`,
  with a text catalog (`DEFAULT_MEETING_TEXTS`) and the `--inlay-meeting-*` CSS custom properties
  for the livery of a host. `CallLike` types the part of `Call` of `@dovetail-ts/call` that the
  call view uses. New `MeetingPrejoinHarness`, `MeetingCallHarness` and `MeetingPanelHarness`.
- 5b8cc41: Present a document in a meeting (WI-B4): `present`, `presentation` and `stopPresenting` of
  `Meeting`, in the map `meeting:present`. `<MeetingPanel>` has a fifth tab, Documents, with an
  open and a present button for each document. With `@onOpenDocument`, a person can follow the
  presenter. `MeetingPanelHarness` reads the documents and the presenter, and follows.

### Patch Changes

- Updated dependencies [5b8cc41]
- Updated dependencies [5b8cc41]
  - @inlay-ts/core@0.3.0
  - @inlay-ts/meridian@0.3.0

## 0.2.0

### Patch Changes

- @inlay-ts/core@0.2.0
  - @inlay-ts/meridian@0.2.0

## 0.1.0

### Minor Changes

- 9b4e65e: Co-edited maps (FR-10, FR-11). `drawSync(records)` of `@inlay-ts/meridian` keeps each feature of
  Meridian Draw as one record by its id, and never writes a feature in progress. `<MapFollow>` of
  `@inlay-ts/ember` owns the camera of a `<MeridianMap>`, writes it to the awareness at most 10
  times each second, and follows the camera of a person with the follow statechart. `MapHarness`
  reads it.
- f7bcf90: The kind registry: `createDoc`, `openDoc`, `KindError` and `CapabilityError`, with the kind and
  the version in the map `inlay:meta` (ADR 0004). Selection and view presence: `setSelection`,
  `selections`, `setView` and `views`. `<PresenceRing>` shows who selects a record or a field,
  and `PresenceRingHarness` reads it. `MemoryMap` and `MemoryAwareness` are a map and an awareness
  in memory, with no CRDT engine.
- e9810e8: `<Outline>` shows the records of an outline as a tree with the `tree` and `treeitem` roles. Tab
  and Shift+Tab change the parent, Alt+ArrowUp and Alt+ArrowDown move an item, and the arrows move
  the focus and open and close items. With `@awareness`, it writes and shows the selection.
  `OutlineHarness` reads it.
- 192a4ef: Co-edited code (FR-4). `codeSync(handle)` of `@inlay-ts/codemirror` binds CodeMirror 6 to the
  text `code` of a Yjs document (`DocHandle.text` of Dovetail 2.0), with the remote cursors of the
  awareness. `mountCode(handle)` makes the editor for `<Code>` of `@inlay-ts/ember`, which shows
  the `CapabilityError` on Loro and Automerge. `CodeHarness` reads the editor.
  `pipeAwareness` of `@inlay-ts/conformance` sends the awareness states between two documents.
- 0ff9cd4: Slides: `slideField(id)` gives the Tiptap field `slide:<id>` of a slide. `<Slides>` shows the
  ranked slide records, moves a slide with Alt+ArrowUp and Alt+ArrowDown, gives the body block the
  field of the current slide, and follows the slide of a different person. `FollowMachine` is the
  Switchyard statechart of follow mode (ADR 0002), with the states `idle` and `following`.
  `SlidesHarness` reads the deck.
- 6d67af3: Polls: `Poll` of `@inlay-ts/core` keeps one vote for each user as the key of the user id in the
  map `votes:<poll>`, and `openDoc(handle, 'poll')` gives it. `<Poll>` shows the question, the
  options with their votes and a button that closes the poll, and `PollHarness` reads it. A poll
  is not a secure ballot.

### Patch Changes

- 2a3a1fe: `<Slides>` writes its first slide after a microtask, so two decks that see each other can render
  together. New `DemoHarness` for the demo pages of the guide.
- Updated dependencies [9b4e65e]
- Updated dependencies [a4c930c]
- Updated dependencies [bad670f]
- Updated dependencies [f7bcf90]
- Updated dependencies [0ff9cd4]
- Updated dependencies [6d67af3]
  - @inlay-ts/meridian@0.1.0
  - @inlay-ts/core@0.1.0
