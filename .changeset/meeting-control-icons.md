---
'@inlay-ts/ember': minor
'@inlay-ts/test-support': minor
---

`<MeetingCall>`: each control has an icon before its label. The label is a `span` with the
attribute `data-inlay-meeting-control-label`, so a host can hide it and show round icon buttons.
The variable `--inlay-meeting-tile` sets the background of a tile; the default is `--muted`.
`MeetingCallHarness` has `controlIcons()`.
