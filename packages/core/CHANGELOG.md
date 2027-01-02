# @inlay-ts/core

## 0.15.1

No changes in this release.

## 0.15.0

No changes in this release.

## 0.14.1

No changes in this release.

## 0.14.0

### Minor Changes

- ff66c78: A code document has files, and an editor has a look.

  - `CodeFiles` of `@inlay-ts/core` lists, adds and renames the files of a code document. A document
    from an older version opens with its text as `main.js`.
  - `codeLook` of the new entry `@inlay-ts/codemirror/look` has line numbers, the active line, four
    colours for JavaScript and TypeScript in the light and the dark scheme, and the first name of a
    person at the caret, which goes 2 seconds after the last key. The entry adds the dependencies
    `@codemirror/language`, `@codemirror/lang-javascript` and `@lezer/highlight`.
  - The styles of `<Inlay::Code>` are in the file of the component, and `CodeFilesHarness` reads the
    tabs of the files.

- 0cc9b25: `FormQuestions`: people write the questions of a form in the document. A question has a text, a type
  (short text, long text, number, choice or date) and a mark that says if it needs an answer. The
  questions and the options of a choice are records, so the changes of two people merge. A form from an
  older version opens with its two answers, `title` and `place`, as questions.
- 530e0b5: `Meeting.renameDocument(id, title)` changes the name of an open document of a meeting. The document
  keeps its place.
- f6f4704: The join screen and the setup page of a meeting are shorter.

  - `<MeetingPrejoin>` shows the picture beside the name and Join. In a narrow view, the picture is at
    the top, and one control has the microphone, the camera, the picture quality and the background.
    The title of `@meeting` is the heading. `@note` is a line below it, and `@colour` is the colour
    of the initials when the camera is off.
  - When the browser blocks the camera, the join screen says where to click. The person can try again
    or join without a camera. A device that does not answer has its own text. The new texts are
    `seenByOthers`, `blockedHelp`, `blockedHelpPhone`, `noDevices`, `noDevicesHelp`, `joinWithout`, `devices` and
    `backgroundNow`.
  - By hand, `<MeetingSetup>` shows the look in one line with Change, and no theme file. `themeFile`
    of `@inlay-ts/core` still writes it. The `@hostName` argument is gone: the preview does not show
    the host.
  - New in `@inlay-ts/core`: `Meeting.colourToBe(user)`, and `hasDefaultLook(livery)`.
  - `callStatus` is `full` only for a person who has no place. Before, a fifth person ended the call of
    the four people who were in it.

- 4293391: An app can draw the notices of a call, and a meeting keeps the time at which its room opened.

  - `<MeetingCall>` has a `:notice` block. It gets each notice (`MeetingCallNotice`): the `kind`, the
    `text`, `alert` and `retry`. Without the block, the notices do not change.
  - New in `@inlay-ts/core`: `Meeting.markOpened(at)` and `Meeting.openedAt()`.

- b339973: The panel and the menus of a meeting have less in each row.

  - An agenda row of `<MeetingPanel>` has the title and the time. Move and Remove show under the
    pointer, and on a device with no pointer they are in a menu. The current item has a surface, not a
    frame.
  - Send and Add are icon buttons. Their names for a screen reader stay.
  - `<MeetingPanel @onTab>` says which tab the person opened. With `@handControl={{false}}`, the Hands
    tab is the list only.
  - A mark of a tile (`MeetingCallMark`) can have an `icon` and a `text`, for example "Hand up".
  - `<MeetingDeviceMenu @choice>` adds a choice of the host app, for example the picture quality.
  - `Meeting.startClock` and `Meeting.startedAt` keep the time at which the call started.

- ec71384: A person has one colour in a meeting, and the call knows if a camera is off.

  - `Meeting.join` gives a person a turn, and `Meeting.colourOf` gives the colour of that turn
    (`PERSON_COLOURS`).
  - `<MeetingCall @mediaOf>` takes what a peer says about the camera and the microphone. A camera that
    is off gives the initials in place of a black picture.
  - `<MeetingCall @colourOf>` also gives the colour of the user (the id is `local`).

- 86a29a5: The setup page of a meeting starts from the time zone of the browser. Before, it started from
  Eastern and had four zones only.

  - `browserZone`, `timeZones`, `timeZone`, `zoneShort` and `isTimeZone` are new in `@inlay-ts/core`.
    The list has each IANA zone of the browser. The time zone field of `<MeetingSetup>` has a search.
  - `new SetupDraft({ zone })` takes a zone. Without it, the draft has the zone of the browser.
  - A setup agent can set each IANA zone (`parseSetupOp`).
  - `setupWhen` and `roomWhen` write one format: `Tue Jan 12, 2:30 to 3:00 PM Mountain`.
  - `DEFAULT_LIVERY` has the brand `Inlay`, not `Meetings`.
  - The agenda says `15 of 30 min planned`. Only an agenda that runs over is a warning.
  - `<MeetingSetup @documentsNote>` is the line beside "Documents".

- cd6c55f: `RecordHistory`: the undo and redo of one person on the records of a document. Give `history.map` to
  `records` or to `board`, and put each action in `history.step`. An undo takes back only the writes
  of this person: a value that a different person wrote after them stays. It works on each engine.

### Patch Changes

- e625eb8: - `Records.move` keeps the place of a record that moves before or after itself.
  - `rankBetween` gives a rank also when a rank has very many digits.
  - `parseAgentTurn` takes an image of exactly 5 MB.
  - `roomLivery` gives the whole first character of the brand as the mark, for example an emoji.
  - `publicSiteAddress` refuses more names that are not public.

## 0.13.0

### Minor Changes

- bea332e: `<Poll>` is one card with a form. A person writes the question and the options, and starts the
  poll. The rows show the votes as bars, a second click on a vote takes it back, and a closed poll
  says who won. The creator edits and closes the poll. An edit of a poll with votes asks first, or
  changes the labels only. New arguments: `@awareness`, `@showVoters`, `@draft` (`PollDraft`) and
  `@onAnnounce`.

  `Poll.setup` takes the creator and `hideResults`. New: `Poll.relabel`, `Poll.voters`,
  `Poll.turnout`, `peopleHere`, `writers` and `setWriting`. A chat message can have a `document`, and
  `<MeetingPanel>` shows it as a card. `PollHarness.tally()` gives only the names while the results
  are hidden.

## 0.12.0

No changes in this release.

## 0.11.0

No changes in this release.

## 0.10.0

### Minor Changes

- 13bdef1: A field write keeps the change of one field of a record when a different person moves the record or changes a different field at the same time (ADR 0013).

  - `@inlay-ts/core`: `Records.setField(id, field, value)` writes one field in its own key of the map. `undefined` removes the field. `get`, `all`, `children` and `tree` show the records with their field writes. `move` writes only the rank and the parent, `patch` writes a field that has a field write with a field write, and `remove` deletes the field writes. `withFields`, `fieldKey` and `fieldKeyParts` let a binding read the field writes.
  - `@inlay-ts/lattice`: `Board.setField(id, field, value)` writes one field of a card. `items` shows the cards with their field writes, and `move` keeps them.
  - `@inlay-ts/core`: each `Records` keeps an index of the field keys, so `get` reads only the keys of its record, not all the entries of the map.
  - `@inlay-ts/ember`: each tag of a card has its own field, `tag:<name>` (`true` or `false`), so two people who change two different tags of one card at the same time keep the two changes. `tagField(name)` gives the field of a tag, and `Board.setField(id, tagField(name), on)` writes it. `cardTags(card, order)` gives the tags of a card. `boardCardOf` shows the tags of the palette first, in the order of the palette. The `tags` list of an old card stays, and a tag field changes only its tag.

  Compatibility cost (accepted by the owner on 2026-12-22): a client of version 0.8.x or earlier does not read the field writes and the tag fields. It shows the value of the record without them, for example an old title or the old `tags` list. Use the new version on all the clients of a document.

## 0.9.0

No changes in this release.

## 0.8.0

### Minor Changes

- aa775bc: A web address in a chat message of `<MeetingPanel>` is a link that opens in a new tab. With the
  new `@unfurl` argument, the first link of a message has a preview card: the site, the title, the
  description and the picture of the page. `remoteUnfurl(server)` asks a server for the preview
  (`GET /unfurl?url=`); the setup agent server of the meet page has that path, with the guard for
  public addresses. `@inlay-ts/core` has `linkParts`, `firstLink` and `parseLinkPreview`.
  `MeetingPanelHarness` has `links`, `linkAddress` and `previews`.

### Patch Changes

- e513db8: The remote transcriber records at once, and sends the audio when the socket opens: a server that
  answers slowly does not lose the first words.

## 0.7.0

### Minor Changes

- 97907ee: The livery of one room. `Meeting.setLivery` writes the brand, the five colours, the corners and
  the font into the key `livery` of `meeting:info`, and `Meeting.livery()` reads them. A reader
  takes only hex colours, the corners of `ROOM_RADII` and the fonts of `ROOM_FONTS`, and a brand of
  text up to `ROOM_BRAND_LIMIT` characters; for a value that is not valid, it gives no livery.
  `roomLivery` and `roomLiveryValue` do the same checks. `openRoom` of `@inlay-ts/ember` writes the
  livery of the preset. `<MeetingSetup @maxDocuments>` takes no more documents than a room keeps.
  `MeetingSetupHarness` has `canAddDocument`, `documentLimit` and `canOpenRoom`.
- 44b4d09: A setup agent that calls a model (ADR 0011). `@inlay-ts/core` has the protocol between the setup
  page and the setup agent server (`setup-agent.ts`): the turn, the changes (`SetupOp`), the events
  of the stream, and the checks of each. `@inlay-ts/ember` has `RemoteSetupAgent`, which streams the
  reply of the server and applies each change through the functions of the form, and continues with
  `ScriptedSetupAgent` when the server fails. The host can add, drop or paste images in the
  interview: the page counts their main colours (`mainColours`). Over the interview, the page shows
  what the meeting still needs (`missingText`) in place of a count of the questions. `SetupAgent`
  takes the images of a message, and `questions` and `answered` are optional.
  `MeetingSetupHarness` has `send`, `agentDone`, `agentStatus`, `attachImages`, `attachments` and
  `imageError`.

### Patch Changes

- 05027b7: The setup agent accepts the time zone of any browser for the host and the draft. `<Inlay::MeetingSetup>` takes `@onBack`: its header then shows Back in place of the Inlay brand, so a host page with its own bar shows one bar.

## 0.6.0

### Minor Changes

- 873df6e: The meeting setup page. `meeting:info` has the start, the length and the time zone, and an agenda
  item has minutes. `@inlay-ts/core` has the livery as data, `themeFile`, `contrast` and
  `proposeLivery`. `@inlay-ts/ember` has `<MeetingSetup>` with a scripted interview agent,
  `<MeetingHeader>`, and `openRoom`. `@inlay-ts/test-support` has `MeetingSetupHarness` and
  `MeetingHeaderHarness`.
- e21df14: Meetings get a transcript. A host or a co-host turns it on, and each person sees a notice.

  - `@inlay-ts/core`: `Meeting` has `transcribing()`, `setTranscribing()`, `transcript()` and `addLine()`, with the `meeting:transcript` map and `TRANSCRIPT_LIMIT`. `registerTranscriber()`, `createTranscriber()` and `transcriberAudio()` are the registry of the engines. The `remote` engine sends the microphone to a server of the host through a WebSocket. An engine that sends the audio to a third party starts only with `allowThirdParty` in the configuration.
  - `@inlay-ts/ember`: `<MeetingCall>` takes `@transcription` (the engine and its options) and writes the words of the user as lines. `<MeetingPanel>` has a sixth tab, Transcript, with the switch of the host, the lines and a copy button. The `browser` engine uses the speech recognition of the browser.
  - `@inlay-ts/test-support`: `MeetingPanelHarness` has `transcript`, `transcriptNotice`, `canSetTranscript`, `toggleTranscript()` and `copyTranscript()`. `MeetingCallHarness` has `transcribing`.

- e21df14: `@inlay-ts/core` has a `text` kind for a rich text document: `createDoc(handle, 'text')` gives the
  handle, and the engine must have the `tiptap` capability. A meeting can open a document of this
  kind. In `MeetingPanel`, the label of the agenda form has more room above its field.
- e21df14: Presence has a cursor. `setCursor(awareness, cursor)` writes the pointer of a person, in the units of the canvas, with the place of each record that the person drags. `cursors(awareness)` reads the cursor of each other client. The whiteboard demo and the meet page use it for live cursors and live moves, and the whiteboard has tools for sticky notes, shapes, text, connectors, sections and a pen.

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
