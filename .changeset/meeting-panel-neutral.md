---
'@inlay-ts/core': minor
'@inlay-ts/ember': minor
---

The panel and the menus of a meeting have less in each row.

- An agenda row of `<MeetingPanel>` has the title and the time. Move and Remove show under the
  pointer, and on a device with no pointer they are in a menu. The current item has a surface, not a
  frame.
- Send and Add are icon buttons. Their names for a screen reader stay.
- `<MeetingPanel @onTab>` says which tab the person opened. With `@handControl={{false}}`, the Hands
  tab is the list only.
- A mark of a tile (`MeetingCallMark`) can have an `icon` and a `text`, for example "Hand up".
- `<MeetingDeviceMenu @choice>` adds a choice of the host app, for example the picture quality.
- `Meeting.startClock` and `Meeting.startedAt` keep the time at which the call started.
