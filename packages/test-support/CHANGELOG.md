# @inlay-ts/test-support

## 0.15.1

No changes in this release.

## 0.15.0

### Minor Changes

- 9576a1d: A board can show the steps of one process. `<Inlay::BoardCard>` gets `@subtitle`, `@status`,
  `@statusTone` and `@progress`, and `<Inlay::BoardLaneHeader>` gets `@icon` and `@description`. The
  class `inlay-board-steps` of `board.css` puts the lane titles on a line that goes from step to step.
  `--inlay-board-font` gives the board the font of the host app. `BoardCardHarness` and
  `BoardLaneHeaderHarness` read the new parts.

  A person can now move a card with the keyboard to a lane that has no card. Before, the card went
  back to its old place.

  The title and the second line of a card each follow the direction of their own text.

## 0.14.1

No changes in this release.

## 0.14.0

### Minor Changes

- 9f475f1: The board and the slides:

  - `board()` has `remove(id)`: it removes a card and its field writes.
  - `<BoardCard>` has `@selected`: a dark ring on the card that this person selects. A card with only a
    title has no empty row below it.
  - The lanes of `board.css` run to the bottom of the board, with a hairline between them. Give the
    element with the class `inlay-board` a height. `<BoardLaneHeader>` shows its dot only with `@color`.
  - `<Slides>` has a menu on each slide: Duplicate (with `@copyBody`), Move up, Move down and Delete.
    The Delete key and a drag do the same. `@history` puts each action in one step of the undo,
    `@onDelete` tells the app, `@onReady` gives the controls of the deck, and `@readOnly` takes the
    tools away. The block `:thumbnail` draws a small picture of a slide in the list.
  - The faces of the people show on the slide that they look at.

- ff66c78: A code document has files, and an editor has a look.

  - `CodeFiles` of `@inlay-ts/core` lists, adds and renames the files of a code document. A document
    from an older version opens with its text as `main.js`.
  - `codeLook` of the new entry `@inlay-ts/codemirror/look` has line numbers, the active line, four
    colours for JavaScript and TypeScript in the light and the dark scheme, and the first name of a
    person at the caret, which goes 2 seconds after the last key. The entry adds the dependencies
    `@codemirror/language`, `@codemirror/lang-javascript` and `@lezer/highlight`.
  - The styles of `<Inlay::Code>` are in the file of the component, and `CodeFilesHarness` reads the
    tabs of the files.

- 22ae5eb: The map has a list that works, and the poll has neutral colours.

  - `<Inlay::MapTools>` shows the tools in a row above the map and the list of the features at its
    side. With `@onSelect` a row is a button, and with `@onDelete` the selected feature has a button
    that deletes it.
  - `<Inlay::MapFollow>` also yields `show`, which moves the map to a feature, and `onError` with
    `failed`, which tell the user that the map did not load. It writes the pointer of the user one
    time in each frame, and a chip has no pressed state: its name says what a click does.
  - `cameraOn` of `@inlay-ts/meridian` gives the camera that shows a feature.
  - `<Inlay::Poll>` shows the counts of the votes in neutral colours, and says who can close the poll.

- b586d07: - `<Inlay::Drive>` shows the files of a person or a team: folders, documents and a trash. It works on
  a drive of `@inlay-ts/storage`, on the server or over HTTP. `DriveHarness` drives it in a test.
- 0cc9b25: `FormQuestions`: people write the questions of a form in the document. A question has a text, a type
  (short text, long text, number, choice or date) and a mark that says if it needs an answer. The
  questions and the options of a choice are records, so the changes of two people merge. A form from an
  older version opens with its two answers, `title` and `place`, as questions.
- acb9c1d: `<Inlay::Outline>` edits its items in place: a click, Enter or F2 starts the edit, Enter adds an item
  below, Tab and Shift+Tab move it, and Delete deletes it with the items in it. An item with children
  has a button that opens and closes it, and a closed item tells how many items are in it. New
  arguments: `@history` (a `RecordHistory`) for an undo of one person, `@onDelete` for a message, and
  `@onReady` for a tool row of your own. The styles are in the package.
- c87f97b: - `SheetHarness` writes in the formula field of a sheet (`typeFormula`), and counts how many times
  the text of that field shows (`formulaTextLayers`).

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

### Minor Changes

- 8a2c548: The actions of a tile of `<MeetingCall>` are in one group at the top of the tile: the background,
  the pin, a request to mute, and a menu. A small tile and a touch screen have one button. All the
  menus of the call have rows of 44 px, and the background is a submenu.

  - New: `<MeetingMoreMenu>`, the More menu for an app with its own controls.
  - New: `@userOf` gives the person id of a peer. The host mark and the mute request use it, so they
    also work when the peer id and the person id are different.
  - New: `@muteRequests={{false}}`, for an app that shows the mute request itself.
  - The default text of `unpin` is "Unpin", and `moreOptions` is a new text.
  - `MeetingCallHarness` reads and presses the actions of a tile: `tileActions`, `tileActionsOn`,
    `chooseTileAction` and `backgroundShown`.

## 0.11.0

### Minor Changes

- c39b773: The new package `@inlay-ts/effects` has `blurEngine(files)`: a background blur for `<MeetingCall @videoEffect>`. The MediaPipe Selfie Segmenter finds the person in the browser of the person, and the engine gives the call a track with the background blurred, light or strong. The host app serves the MediaPipe files and the model. MediaPipe sends usage metrics (never pictures) to Google: `refuseMetrics(fetch)` blocks them, and the Meet page uses it. See ADR 0014.

  `<MeetingPrejoin @videoEffect @store>` has the background choice too: the preview shows the blur, and the call starts with it. In the tile menu of an other person, a host has "Ask to mute".

- c39b773: `<MeetingCall @videoEffect>` takes the engine of a background blur from the host app. With it and a camera, the More menu, the menu of the own tile and the menu of the camera have the background choices: off, light blur and strong blur. The call gets the track of the engine in place of the camera. A new camera gets the blur before the call gets its picture. When the engine refuses, the call says so and the camera continues. `@store` keeps the choice for the next call.
- c39b773: `<MeetingCall>` has a menu on each tile and a More menu in the controls. The user can hide the own tile (a note brings it back, and `@store` keeps the choice for the next call) and can pin one tile as the large tile. A view narrower than 480 px shows one large tile and a strip of small tiles. The large tile is the pinned tile, then a screen share, then the other person who spoke last.
- c39b773: The user changes the microphone, the camera and the speaker during the call. `<MeetingCall @devices>` shows a device menu at the side of the microphone and the camera control, gives the track of the new device to the call (`@onDevice` tells the host app), and says so when the browser refuses a device. A host app with its own controls uses `<MeetingDeviceMenu @menu={{controls.microphoneMenu}} />`.
- c39b773: The More menu of `<MeetingCall>` has captions, full screen and picture-in-picture. Captions show the last line of the transcript on the video while the meeting writes a transcript. Full screen fills the screen with the tiles and the controls. Picture-in-picture puts the large tile in a floating window, where the browser can do it. A host app with its own controls uses `controls.moreItems`.
- c39b773: The name label of a tile of `<MeetingCall>` is a dark pill with white text, with its own colours (`--inlay-meeting-caption-background`, `--inlay-meeting-caption-foreground`), so the name is clear on each picture. The label shows a muted microphone and a host badge, a tile shows a ring while the person speaks (`@meterOf`), a note while the link to the person reconnects, and a mark for a poor connection (`@qualityOf`).

## 0.10.0

No changes in this release.

## 0.9.0

### Minor Changes

- fa14132: The map has its controls on the map. `<Inlay::MapFollow>` shows a chip for each person, a frame
  and a note during follow, and the pointers of the other people. It also yields `onLoad` for the map,
  and `onSelect` and `onDeselect` for `<Draw>`.
  The new `<Inlay::MapTools>` shows the draw tools and a card with the features and who edits each
  one. The status of follow is now `You follow Ben`, and `MapToolsHarness` reads the tools.
- 10077a0: Present a document on the stage (docs/design/meet-present). The host app shows the presented
  document to the other people, so `<MeetingPanel>` does not show the presenter and has no follow.

  Breaking changes of `@inlay-ts/ember`:

  - `<MeetingPanel>` has no presenter block above its tabs, no "Stop presenting" button and no
    "Follow the presenter" switch. It does not call `@onOpenDocument` for a presentation.
  - `PanelMachine` has no `Follow` region, and no `follow`, `unfollow` and `openPresented`.
  - `MeetingTexts` has no `stopPresenting`, `youPresent` and `follow`.

  New in `@inlay-ts/ember`:

  - `<MeetingPanel @onPresent>`: the host app decides a presentation. Without it, the present
    button writes the presentation of the user, as before.
  - `<MeetingPanel @openDisabled>` disables each open button.
  - An empty `presenting` text stops the panel from saying the presenter in its live region.
  - `<MeetingCall @presenter>` puts a frame and the mark "Presenting" (`presentingMark`) on the
    tile of the presenter. `--inlay-meeting-mark-inset`, `--inlay-meeting-mark-padding` and
    `--inlay-meeting-mark-size` change the mark for small tiles.
  - `<Slides @presenter>` is the stage form of a deck: the slide of the presenter, with no list
    and no follow controls. `<Slides @followControls={{false}}>` hides the "Follow" buttons.
  - `<Outline @readOnly>`: Tab, Shift+Tab and Alt+arrow do not move an item, and the tree has
    `data-read-only`. The arrows still move the focus, so a screen reader reads the tree.
  - `<Poll @readOnly>`: the poll shows the question and the votes. The options are disabled, and
    the button that closes or opens the poll does not show.
  - `<MapTools @readOnly>`: the card shows the features, and the draw tools do not show.

  A fix of `@inlay-ts/ember`: `<MapFollow>` removes the camera, the pointer and the selection of
  the user from the awareness of its start. Before, a host that removed the awareness and the map
  in one render got an error.

  Changes of `@inlay-ts/test-support`:

  - `MeetingPanelHarness` has `presenting()`, `canOpen(title)`, `canPresent(title)` and
    `hasFollow()`. It has no `presenter()`, `stopPresenting()`, `following()` and `toggleFollow()`.
  - `MeetingCallHarness` has `presenting()` and `presentingMark()`.
  - `SlidesHarness` has `hasList()` and `place()`.
  - `OutlineHarness` has `readOnly()`, `PollHarness` has `canToggle()`, and `BoardLaneHarness` has
    `press(title, key)`.
  - New harnesses of the meet page: `MeetPresentMenuHarness`, `MeetPresenterBarHarness`,
    `MeetStageHarness` and `MeetTakeOverHarness`. `MeetStageHarness.reads(selector)` gives the
    parts of the stage that a screen reader reads (not an `inert` part), and `tryToChange()` uses
    the keyboard and the pointer on each part that a person can reach.

## 0.8.0

### Minor Changes

- 1a3d93f: The board has the look and the motion of the new design (`docs/design/board`).

  - `@inlay-ts/ember`: `<Inlay::BoardCard>` shows the tag chips, the title, the avatar of the assignee and the due date of a card. It also shows the ring and the name tag of a person who selects the card. `<Inlay::BoardLaneHeader>` shows the status dot, the name, the count and the add button of a lane. `boardCardOf` reads the fields `tags`, `assignee` and `due` of a card record. `@inlay-ts/ember/board.css` has the styles and the motion of a `<LatticeBoard @dropPlace='gap'>`: the pickup, the tilt, the gap, the put-down and the landed ring. With `prefers-reduced-motion`, it has no animation, and the lifted card has no tilt and no larger scale.
  - `@inlay-ts/test-support`: `BoardCardHarness` reads the fields of a card. `BoardHarness` reads the states of a drag (`state`, `dropTarget`, `slot`, `preview`, `landed`) and drags a card (`startDrag`, `moveDrag`, `endDrag`, `drag`). `BoardLaneHarness.cards` gives the titles of the cards, and `await card(title)` gives the `BoardCardHarness` of the card with exactly that title. `select(title)` also finds the card with exactly that title. `BoardLaneHeaderHarness` reads the title of a lane (`label`, `cardCount`, `canAdd`) and clicks its add button (`add`), and `await BoardHarness.header(name)` gives it. `AppWindowHarness` gets `choose`, `toggle` and `isChecked`.
  - `@inlay-ts/lattice`: the README tells how to show a board with the new components. The board needs Lattice 1.6.0 or later for the gap.

- aa775bc: A web address in a chat message of `<MeetingPanel>` is a link that opens in a new tab. With the
  new `@unfurl` argument, the first link of a message has a preview card: the site, the title, the
  description and the picture of the page. `remoteUnfurl(server)` asks a server for the preview
  (`GET /unfurl?url=`); the setup agent server of the meet page has that path, with the guard for
  public addresses. `@inlay-ts/core` has `linkParts`, `firstLink` and `parseLinkPreview`.
  `MeetingPanelHarness` has `links`, `linkAddress` and `previews`.
- fa76560: The setup page runs on one statechart, `SetupMachine`: the step, the room, the mode and Talk.
  Mute mutes the whole conversation: the microphone and the voice of the agent. A room that did
  not open says so, and the next click opens it.
- 7c367dd: "Talk": while the agent works, the bars make a slow wave out from the big button. With "Reduce motion", the bars and the working dots fade in place. The page waits 0.8 s, not 1.2 s, after the final text of an engine that is not the transcript server. The harness has `barsWave`.
- 7d56d60: "Talk": the big button mutes and unmutes in each state, also while the agent works or speaks. A Stop button beside it skips the rest of the reply, or stops the agent. The harness has `stopLabel` and `pressStop`. `whisperRecognizer` takes `options.threads`, the most threads of the model on a server.
- aa775bc: The setup page has one bar. It has Back or the brand, the name of the meeting, the status of the
  room, the modes and one main action: `Check the meeting` in the interview, `Open the room` in the
  check step and by hand. On a phone the modes are a second row. A host page gives its own brand
  and controls in the new `brand` and `end` blocks. `Save the draft` shows only with `@onSaveDraft`.
  `MeetingSetupHarness` has `mainAction`, `barName`, `roomStatus` and `hasSaveDraft`.

## 0.7.0

### Minor Changes

- 8982aab: "Talk" on the setup page: the bars around the big button follow the level of the microphone, and of the voice of the agent. The host chooses the microphone (`@microphoneId`, `@onChooseMicrophone`) and the voice of the replies (`@speakers`). The microphone is off while the agent works and speaks, and a new engine starts after the reply, so the agent does not hear itself. "Read replies aloud" shows when it is off. New: `serverSpeaker` (the voice of a transcript server, `POST /speak`), `bestVoice`, `sentences`, and a `level` for `SetupSpeaker`. `browserSpeaker` reads in the best voice of the browser. The harness has `microphones`, `chooseMicrophone`, `microphoneNote`, `voices`, `chooseVoice`, `voiceBarCount` and `voiceLevel`.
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
- 2ab91d1: The scripted agent of `<MeetingSetup>` reads a message as a person writes it. `readAnswer` finds
  the name, the day, the start, the length, the time zone, the agenda, the documents and the colours
  in one message, in any order, and accepts a typo in a month name. `ScriptedSetupAgent` asks only
  for what is missing and takes a change after the interview. With an agent, the page shows the
  conversation only; "Check the meeting" shows the summary and the preview of the guest, and
  "Change it by hand" shows the form. New: `@appearance` (`light`, `dark`, `auto`), `SETUP_INTRO`,
  `SETUP_READY` and the transcript entry `{ from: 'summary' }`. `MeetingSetupHarness` has
  `summary`, `summaryItems`, `summaryDocuments`, `hasForm`, `step`, `checkMeeting` and
  `backToConversation`; `filled` is removed.
- 5f893a9: The interview of the setup page is a chat, and the host can talk to the agent (ADR 0012). Only
  the thread scrolls, and the box stays at the bottom; a reply that comes while the host reads above
  shows "New reply". While the agent works, the thread shows each step of the agent, the heading
  shows "Working", and Stop ends the turn (`SetupAgent.stop`, `RemoteSetupAgent.stop`). "Talk" uses
  the engines of the transcript of the call (`@transcription`, `@devices`): a pause sends the words,
  and `@speaker` (`browserSpeaker`) can read each reply aloud. `SetupVoice` has the logic of the
  voice. `MeetingSetupHarness` has `activity`, `steps`, `stop`, `hasNewReply`, `toLatest`, `talk`,
  `voiceState`, `voiceLine`, `pressOrb`, `hearing`, `toggleReadAloud`, `endVoice` and the others of
  the voice.

### Patch Changes

- b9e5c77: `Dictation` reads the level of the microphone (`level`, from 0 to 1) and opens the microphone that the person chose (`start(deviceId)`). `<Inlay::MeetingPrejoin>` puts the title and the time of a meeting in a row above the preview and the form.
- 05027b7: The setup agent accepts the time zone of any browser for the host and the draft. `<Inlay::MeetingSetup>` takes `@onBack`: its header then shows Back in place of the Inlay brand, so a host page with its own bar shows one bar.
- 93f246c: Each tab of `<MeetingPanel>` scrolls when the panel is low. The lists of the hands, the reactions,
  the agenda and the documents scroll, and the controls of the tab stay in view. A person can scroll
  the chat, the hands, the reactions and the transcript with the keyboard. `MeetingPanelHarness` has
  `scrollsToEnd`.

## 0.6.0

### Minor Changes

- e21df14: `MeetingCall` has a `controls` block: a host gives its own call controls, and the block gets the state and the actions of the call (`MeetingCallControls`). `@layout` is now live: a change after the start changes the view. The tile grid adapts to the number of people in the call. `MeetingPrejoin` shows the camera beside the form on a wide screen, and `--inlay-meeting-prejoin-width` sets its width. `MeetingCallHarness` has `columns()`.

  A host with its own layout sets these properties on `MeetingCall`: `--inlay-meeting-gap`, `--inlay-meeting-padding`, `--inlay-meeting-tile-ratio`, `--inlay-meeting-tile-background`, `--inlay-meeting-tile-border`, `--inlay-meeting-tile-rows`, `--inlay-meeting-strip-columns` and `--inlay-meeting-video-fit`. `MeetingPrejoin` has a new look: the camera with round switches on it, the form beside it, and a block for content of the host below the Join button.

- e21df14: `MeetingPrejoin` asks the camera for a picture of 1280 by 720, so the call is not 640 by 480. The
  Raise hand control of `MeetingPanel` has a hand icon. On the join screen, a microphone or a camera
  that is off is red.

  `MeetingPrejoin` has a Picture quality control (360p, 720p, 1080p), and `PrejoinChoice` has the
  `quality`. New exports: `CAMERA_QUALITIES`, `DEFAULT_CAMERA_QUALITY`, `cameraSize` and
  `isCameraQuality`. `MeetingPrejoinHarness` has `quality` and `chooseQuality`.

- e21df14: `MeetingPanel` has a new look: the tabs are one row with a line below the open tab, a message shows the name above the text, and the message field has a placeholder and stays at the end of a panel with a height. `@tabs` chooses the tabs and their order (type `MeetingPanelTab`), and the hands tab shows the number of raised hands. The text `ownMessageName` gives a name such as `You` to the messages of the user, and `writeMessage` is the placeholder.

  `MeetingCall` has `@marksOf`: a host puts marks, for example a raised hand, on the tile of a person (type `MeetingCallMark`). `MeetingCallHarness` has `marks()`.

  `MeetingPrejoin` shows a placeholder in the place of the preview when the browser gives no camera. A click on it asks the browser again (text `askAgain`), and the message of the browser state is in the placeholder. `MeetingPrejoinHarness` has `askAgain()`.

- e21df14: The transcript of a meeting works in each browser: a list of engines, and Whisper on the device.

  - `@inlay-ts/whisper` is new. `registerWhisperTranscriber()` adds the engine `whisper`: a Whisper model makes the text in the page, and the audio stays on the device. `speechSegments` and `whisperRecognizer` are the parts that a server can use.
  - `@inlay-ts/ember`: `<MeetingCall @transcription>` takes a list of configurations and uses the first engine that starts. `@onTranscriber` gives the text that the engine hears now, and tells when no engine started. `<MeetingPanel>` takes that state as `@transcriber`, and has a block `tabsEnd`. The switch of the Transcript tab says "Record", and "Stop" with a red dot while the transcript is on. The `browser` engine ends after 5 seconds with no sign of the browser, so the next engine can start.
  - `@inlay-ts/test-support`: `MeetingPanelHarness` has `transcriptSwitch`, `hearing` and `transcriptProblem`.

- 873df6e: The meeting setup page. `meeting:info` has the start, the length and the time zone, and an agenda
  item has minutes. `@inlay-ts/core` has the livery as data, `themeFile`, `contrast` and
  `proposeLivery`. `@inlay-ts/ember` has `<MeetingSetup>` with a scripted interview agent,
  `<MeetingHeader>`, and `openRoom`. `@inlay-ts/test-support` has `MeetingSetupHarness` and
  `MeetingHeaderHarness`.
- e21df14: Meetings get a transcript. A host or a co-host turns it on, and each person sees a notice.

  - `@inlay-ts/core`: `Meeting` has `transcribing()`, `setTranscribing()`, `transcript()` and `addLine()`, with the `meeting:transcript` map and `TRANSCRIPT_LIMIT`. `registerTranscriber()`, `createTranscriber()` and `transcriberAudio()` are the registry of the engines. The `remote` engine sends the microphone to a server of the host through a WebSocket. An engine that sends the audio to a third party starts only with `allowThirdParty` in the configuration.
  - `@inlay-ts/ember`: `<MeetingCall>` takes `@transcription` (the engine and its options) and writes the words of the user as lines. `<MeetingPanel>` has a sixth tab, Transcript, with the switch of the host, the lines and a copy button. The `browser` engine uses the speech recognition of the browser.
  - `@inlay-ts/test-support`: `MeetingPanelHarness` has `transcript`, `transcriptNotice`, `canSetTranscript`, `toggleTranscript()` and `copyTranscript()`. `MeetingCallHarness` has `transcribing`.

- 05e0825: `VersionsHarness`: the versions panel of the storage demo of the guide. It reads the versions,
  their details and the status, and it adds a note, saves a version and restores a version.

## 0.5.0

### Minor Changes

- 889f781: `<MeetingCall>`: each control has an icon before its label. The label is a `span` with the
  attribute `data-inlay-meeting-control-label`, so a host can hide it and show round icon buttons.
  The variable `--inlay-meeting-tile` sets the background of a tile; the default is `--muted`.
  `MeetingCallHarness` has `controlIcons()`.

## 0.4.0

No changes in this release.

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
- d01a204: New harnesses for the office demos of the guide: `AppWindowHarness` (the window of an app, with
  the name of the file, the people and the status), `RichTextHarness` (a co-edited rich text field)
  and `FormatToolbarHarness` (its formatting toolbar). `BoardLaneHarness` has `select`, which
  clicks a card.

## 0.2.0

### Minor Changes

- 0bdeacf: `InlayHarness` has a new method, `paint()`. It reads the tone (`light` or `dark`) of the background behind an element and of its text. Use it to make sure that a component shows the display mode of the page.

### Patch Changes

- b3ef970: `SheetHarness` has `dragRange`, `rangeCells` and `pageSelectionText`. A test uses them to make sure
  that a range drag in a sheet selects cells and no page text.

## 0.1.0

### Minor Changes

- 2a3a1fe: `<Slides>` writes its first slide after a microtask, so two decks that see each other can render
  together. New `DemoHarness` for the demo pages of the guide.
- 9b4e65e: Co-edited maps (FR-10, FR-11). `drawSync(records)` of `@inlay-ts/meridian` keeps each feature of
  Meridian Draw as one record by its id, and never writes a feature in progress. `<MapFollow>` of
  `@inlay-ts/ember` owns the camera of a `<MeridianMap>`, writes it to the awareness at most 10
  times each second, and follows the camera of a person with the follow statechart. `MapHarness`
  reads it.
- a4c930c: The sheet kind (I16): `sheet` in the kind registry, and `@inlay-ts/lattice/sheet` with
  `writeSheetOps`, `readSheet` and `sheetCollab`, the `SheetCollab` of the Lattice sheet. New
  `SheetHarness`.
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
- f8f9c6c: `applyNodeChanges` and `applyEdgeChanges` of `@inlay-ts/spline` apply Spline changes to the nodes
  and the edges of the app, for the controlled `<Flow>`. The change types accept the data of Spline
  (`Record<string, unknown>`), and a change with data that is not JSON writes nothing.
  `BoardLaneHarness`, `FormHarness` and `WhiteboardHarness` read a Lattice board, a Formwright form
  and a Spline whiteboard on Inlay.
  `formAnswers` of `@inlay-ts/formwright` takes `read`: in Ember, give `get` of `@ember/object`, so
  that a form renders a remote change.
