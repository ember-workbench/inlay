---
'@inlay-ts/core': minor
'@inlay-ts/ember': minor
---

The join screen and the setup page of a meeting are shorter.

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
