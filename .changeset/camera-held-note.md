---
'@inlay-ts/ember': minor
'@inlay-ts/test-support': minor
---

`<MeetingPrejoin>` shows a note under the picture quality when a different tab or app holds the
camera, because the choice then does nothing. It asks the camera for the chosen size again when the
person comes back to the page. `cameraIsHeld(track, quality)` gives the same answer to a host app
with its own quality choice. The text is `cameraHeld` of `MeetingTexts`.
