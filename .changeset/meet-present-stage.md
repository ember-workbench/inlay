---
'@inlay-ts/ember': minor
'@inlay-ts/test-support': minor
---

Present a document on the stage (docs/design/meet-present). The host app shows the presented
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
