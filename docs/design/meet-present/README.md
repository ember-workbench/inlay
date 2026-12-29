# Present a document: the stage (design and spec)

**Changed on 2026-12-26.** [ADR 0017](../../adr/0017-people-strip-of-a-presentation.md) changes the bar
of the presenter, the stage on a phone, and what the audience can do (Look around). Where this
page says something else, the ADR is correct.

The design and the spec of "present" on the meet page. The owner approved design B ("On stage")
on 2026-12-21. The canvas is "Inlay Meet: present a document"
(<https://claude.ai/artifact/HrLVLFQEJbWhVT56NLY97d>).

The rule of the design: while a person presents, the others watch. Only the presenter can change
the document.

## The files

The `.dc.html` files are from the design canvas. They do not run in this repo. Each one is the
markup of the live meet page of 2026-12-21 with the new parts added. The pictures are the
reference for the build.

| State            | Artboard                 | Picture         | Size                     |
| ---------------- | ------------------------ | --------------- | ------------------------ |
| B1 Start         | `StageStart.dc.html`     | `start.png`     | 1280 by 800              |
| B2 The presenter | `StagePresenter.dc.html` | `presenter.png` | 1280 by 800              |
| B3 The audience  | `Stage.dc.html`          | `audience.png`  | 1280 by 800              |
| B4 Take over     | `StageTakeOver.dc.html`  | `take-over.png` | 1280 by 800              |
| B5 Phone         | `StagePhone.dc.html`     | `phone.png`     | 390 by 844, at 2x pixels |

In each picture the people are Ana Lima (the presenter), Ben Okafor and Chidi Mensah, with the
camera off. The room has a Slides document and a Board document. Ana presents Slides.

## The problem

- The Present button is only in the Docs tab of the panel.
- The page has three Follow controls with separate state: the notice at the top of the page,
  "Follow the presenter" in the panel, and "Follow <person>" in the slides document.
- Follow in the page opens the tab one time. It does not show the place of the presenter.
- The notice pushes the page frame down.
- The presenter sees "You present" only in the panel, and cannot see who watches.
- Three buttons have the name Share: the link, the screen and the document.

## The decisions (owner, 2026-12-21)

| #   | Topic                                  | Decision                                                                                                                                         |
| --- | -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1   | Design                                 | B, "On stage". To present a document is the same act as to share a screen.                                                                       |
| 2   | Edits                                  | Only the presenter can change the presented document. The audience sees it read-only.                                                            |
| 3   | The presenter opens a second tab       | The stage stays on the presented document. The bar offers "Present this document" for the open tab.                                              |
| 4   | Leave the stage                        | Not possible while the presentation runs. The mode tabs are disabled for the audience.                                                           |
| 5   | Take over                              | Each person can take the presentation, after the question of B4.                                                                                 |
| 6   | Names                                  | The call control is "Present". The link button of the header is "Invite". The Share button of a document keeps its name.                         |
| 7   | Kinds                                  | Each of the 10 kinds shows read-only on the stage. Only slides follows the place of the presenter (the current slide).                           |
| 8   | The join screen bug                    | The fix is a part of this work (see "The bug").                                                                                                  |
| 9   | Guide pages                            | `kinds/meeting.md` and `kinds/meeting-components.md` change with this work.                                                                      |
| 10  | The take-over question (12-22)         | It keeps the look of the Joinery `AlertDialog`. The artboard B4 now uses its markup.                                                             |
| 11  | The page against the design (12-22)    | The page wins: the red Camera control, a colour for each other person, "· host", the enabled Present button in B1. The artboards now show these. |
| 12  | Screen readers (12-22)                 | Before the merge, a screen reader reads the stage content of each kind. `inert` alone is not sufficient.                                         |
| 13  | Tests first (12-22)                    | Each new test of `Slides`, `MeetingPanel` and `MeetingCall` must fail without its code (an assertion failure).                                   |
| 14  | People in the document header (12-22)  | The header shows each person one time, not one time for each connection. This fault is also on `main`; it is fixed in this work.                 |
| 15  | The rule below the slide title (12-22) | The narrow stage (phone) shows the rule below the slide title, as the page and artboard B5 do.                                                   |

## The behaviour

### Start (B1)

- The call control "Share" gets the name "Present" (`aria-label` "Present").
- The control opens a menu, "Present to the meeting". The menu has one row for each document of
  the meeting, then a separator, then the row "Your screen or a window".
- The row of the open document is first and has the note "Open now".
- A click on a document row presents that document. A click on the screen row starts the screen
  share that the page has now.
- The Present buttons in the Docs tab of the panel stay. They start the same events as the menu.
- With no document in the meeting, the menu has only the screen row.

### The presenter (B2)

- The presenter stays in the workspace and works as usual.
- A bar below the document tabs says "You present <title>. <names> see this document. They cannot
  change it." and has the button "Stop presenting". With no other person in the call, the text
  is "You present <title>. No other person is in the meeting."
- The tab of the presented document has a "LIVE" mark.
- The tile of the presenter has a "Presenting" mark, for each person.
- The Present control is pressed (`aria-pressed="true"`). A click on it opens the menu; the row
  of the presented document has "Stop presenting".
- When the presenter opens a different tab, the stage of the audience does not change. The bar
  then says "You present <title>. You look at <other title> now." and has two buttons:
  "Present this document" and "Stop presenting".

### The audience (B3, B5)

- When a different person presents a document, the page goes to the stage. This also occurs for
  a person who joins the call during a presentation.
- The stage is in the place of the workspace. It has a dark background (`#0f171c`), a bar and
  the document.
- The bar has the face of the presenter, "<name> presents <title>", the place for slides ("Slide
  1 of 3"), "<first name> controls the view" (not on a phone), and a "View only" mark.
- The document is read-only: no document tabs, no title bar, no tools, no slide list. A person
  cannot type in it. Changes of the presenter show live.
- A slides document shows the slide that the presenter has open, and the pointer of the
  presenter with the first name.
- The other kinds show their content. Each person scrolls on their own.
- The tiles and the panel stay, so chat, hands, reactions, agenda and transcript work.
- In the Docs tab of the panel, the Open buttons are disabled.
- The mode tabs (Grid, Stage, Workspace) are disabled.
- When the presentation stops, the page goes back to the mode and the open document that it had
  before. The live region says "<name> stopped presenting."
- The old controls go: the notice with Follow at the top of the page, "Follow the presenter" in
  the panel, and the "Follow <person>" button of the slides document in the meet page.

### Take over (B4)

- A person in the audience can use the Present control. Its menu is the same.
- A choice in the menu shows the question "<name> presents now", with the text "If you present
  <title>, the presentation of <first name> stops. Each person then sees <title>." and the
  buttons "Cancel" and "Present <title>". For the screen row, <title> is "your screen".
- Cancel and Esc close the question. The person stays on the stage.
- If the presentation stops while the question shows, the question closes.

### The end of a presentation

A presentation stops when one of these occurs:

- The presenter uses "Stop presenting".
- A different person takes over.
- The presenter closes the document.
- The presenter leaves the call.
- The presenter is no longer in the call (the browser closed). Each page finds this from the
  people of the call, and clears the presentation.
- The presenter starts a screen share. A person has one shared thing at a time.

### The stage document

The stage opens the presented document through the relay. This can fail.

- While the document opens, the stage shows "The document opens."
- If the relay does not give the document, the stage shows "The relay did not give the
  document." with a Retry button. The bar still shows who presents.

## The statechart

Each part of the flow is in the `MeetMachine` (`docs-app/machines/meet-page/machine.ts`), with a
JSDoc line on each state value and event. No status booleans and no `@tracked` phase fields are
beside the machine. Update `design.ts` (the walkthroughs) and `ui.html` with the machine.

Proposed regions. The build can change names, but not the behaviour.

- `Presentation` replaces `Presenter`:
  - `None`: nobody presents a document.
  - `Mine`: this person presents.
  - `MineAway`: this person presents and looks at a different tab.
  - `Theirs`: a different person presents; this page is on the stage.
  - `TakeOverAsked`: the take-over question shows above the stage.
- `StageDocument`: `Idle`, `Opening`, `Shown`, `Failed`.
- `Menu` gets the state `Present` (one menu is open at a time; Esc closes it).
- `Screen` stays. Its events stop a presentation of the same person.

Events (proposed): `openPresentMenu`, `present(document)`, `presentScreen`, `stopPresenting`,
`presentThis`, `tabChanged(document)`, `presentationStarted(name, title)`,
`presentationEnded`, `presenterLeft`, `askTakeOver(target)`, `confirmTakeOver`,
`cancelTakeOver`, `stageDocumentOpened`, `stageDocumentFailed`, `retryStageDocument`.

Rules:

- `showGrid`, `showStage`, `showWorkspace` and the open-document events have a guard: they do
  nothing in `Theirs` and `TakeOverAsked`.
- The entry of `Theirs` records the mode and the open document. The exit puts them back.
- The machine emits `writePresentation`, `clearPresentation`, `openStageDocument` and
  `restoreView`; the page does the work.
- The `Follow` region of `PanelMachine` (`packages/ember/src/panel-machine.ts`) goes.

## The code

- `@inlay-ts/core` (`meeting.ts`): `present()`, `presentation()` and `stopPresenting()` stay.
  Add only what the end rules need.
- `@inlay-ts/ember`: `MeetingPanel` loses the presenter block and the Follow toggle. It gets
  `@onPresent` (the page decides; without it the panel presents directly) and an argument that
  disables the Open buttons. This is a breaking change of a 0.x package: add a changeset.
- The meet page (`docs-app/app/components/demo/meet.gts`): the Present menu (Joinery `Popover`),
  the presenter bar, the stage, the take-over question (Joinery dialog), the marks.
- `MeetDocument` (`docs-app/app/components/demo/meet-document.gts`): a read-only stage form for
  each of the 10 kinds.
- Use Joinery components and tokens for each new part. The artboards use the Joinery button
  classes; the menu, the bar and the question have inline styles there only because the canvas
  cannot run Joinery.

## The bug

On the live page, in a room that a person opened from a share link (`/<code>`), a click on the
Workspace tab sends the host back to the join screen. The address then has `#mode=workspace`.
The guests of the same room stay in the call. It occurred in each of four runs on 2026-12-21.
Write a test that fails first, then fix the cause.

## Acceptance criteria

Each criterion is one test or more. Write the test first and see it fail.

1. Given a call with a Slides and a Board document, when a person opens Present, then the menu
   lists Slides (with "Open now"), Board and "Your screen or a window".
2. Given the menu, when the person chooses Slides, then `meeting.presentation()` has that
   person and that document, and the page of the person shows the presenter bar, the LIVE mark
   and the pressed Present control.
3. Given Ana presents Slides, then the page of Ben is on the stage: the bar says "Ana Lima
   presents Slides", the document tabs and the tools do not show, and the mode tabs are disabled.
4. Given Ben is on the stage, when Ben types in the document, then the document does not change.
5. Given Ana presents Slides, when Ana opens slide 2, then the stage of Ben shows slide 2 and
   the bar says "Slide 2 of 3".
6. Given Ana presents Slides, when Ana changes the text of the slide, then the stage of Ben
   shows the new text.
7. Given Ana presents Slides, when Ana opens the Board tab, then the stage of Ben still shows
   Slides, and the bar of Ana has "Present this document" and "Stop presenting".
8. Given criterion 7, when Ana uses "Present this document", then the stage of Ben shows Board.
9. Given Ben was in the Grid mode before the presentation, when Ana stops, then the page of Ben
   is in the Grid mode again. The same is true for the Workspace mode and its open document.
10. Given Ana presents, when Ben chooses Board in the Present menu, then the question shows.
    Cancel keeps the stage. "Present Board" makes Ben the presenter, and the page of Ana goes to
    the stage.
11. Given the question shows, when Ana stops, then the question closes.
12. Given Ana presents, when Ana leaves the call, or the browser of Ana closes, then the stage
    of Ben ends and no presentation is in the meeting.
13. Given Ana presents Slides, when Chidi joins the call, then the page of Chidi is on the stage.
14. Given Ana presents a document, when Ana starts a screen share, then the presentation stops.
15. Given the relay does not give the presented document, then the stage shows the failure with
    Retry, and Retry opens the document.
16. Each of the 10 kinds shows on the stage with no tools, and a person cannot change it there.
17. The tile of the presenter has the "Presenting" mark for each person.
18. The page has no "Follow" control: not at the top of the page, not in the panel, and not in
    the slides document of the meet page.
19. The header button has the name "Invite", and the call control has the name "Present".
20. The live region says who presents and who stopped.
21. In a room from a share link, the Workspace tab keeps the host in the call (the bug).
22. Each walkthrough of `design.ts` runs as a check of the machine.

## Visual regression

- Add one end-to-end test for each of the five states to `e2e/tests/screenshots.spec.ts`, at the
  size of its picture, with the people and the documents of the pictures.
- Each test compares with `toHaveScreenshot` (`present-start.png`, `present-presenter.png`,
  `present-audience.png`, `present-take-over.png`, `present-phone.png`). Mask what changes
  from run to run (the room id, the clock, video).
- Take the CI set with `gh workflow run screenshots.yml --ref <branch>`, then push a commit, so
  CI compares the pictures.
- Add a compare script like `docs/design/meeting-setup/compare.mjs` that writes
  `<state>.built.png` beside each design picture. Put each pair in the pull request, and list
  each difference that is left. A difference is acceptable only where the design used an inline
  style in place of a Joinery component.

## Not in this work

- View sync (scroll position, cell range, camera) for the kinds that are not slides.
- Roles for take over (a host and a co-host only).
- A release, a merge and a deploy. The owner does these.
