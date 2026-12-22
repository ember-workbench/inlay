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

Changes of `@inlay-ts/test-support`:

- `MeetingPanelHarness` has `presenting()`, `canOpen(title)`, `canPresent(title)` and
  `hasFollow()`. It has no `presenter()`, `stopPresenting()`, `following()` and `toggleFollow()`.
- `MeetingCallHarness` has `presenting()` and `presentingMark()`.
- `SlidesHarness` has `hasList()` and `place()`.
- New harnesses of the meet page: `MeetPresentMenuHarness`, `MeetPresenterBarHarness`,
  `MeetStageHarness` and `MeetTakeOverHarness`.
