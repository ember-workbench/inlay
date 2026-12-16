---
'@inlay-ts/ember': minor
'@inlay-ts/test-support': minor
---

`MeetingCall` has a `controls` block: a host gives its own call controls, and the block gets the state and the actions of the call (`MeetingCallControls`). `@layout` is now live: a change after the start changes the view. The tile grid adapts to the number of people in the call. `MeetingPrejoin` shows the camera beside the form on a wide screen, and `--inlay-meeting-prejoin-width` sets its width. `MeetingCallHarness` has `columns()`.

A host with its own layout sets these properties on `MeetingCall`: `--inlay-meeting-gap`, `--inlay-meeting-padding`, `--inlay-meeting-tile-ratio`, `--inlay-meeting-tile-background`, `--inlay-meeting-tile-border`, `--inlay-meeting-tile-rows`, `--inlay-meeting-strip-columns` and `--inlay-meeting-video-fit`. `MeetingPrejoin` has a new look: the camera with round switches on it, the form beside it, and a block for content of the host below the Join button.
