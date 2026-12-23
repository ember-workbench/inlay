---
'@inlay-ts/ember': minor
'@inlay-ts/test-support': minor
---

The actions of a tile of `<MeetingCall>` are in one group at the top of the tile: the background,
the pin, a request to mute, and a menu. A small tile and a touch screen have one button. All the
menus of the call have rows of 44 px, and the background is a submenu.

- New: `<MeetingMoreMenu>`, the More menu for an app with its own controls.
- New: `@userOf` gives the person id of a peer. The host mark and the mute request use it, so they
  also work when the peer id and the person id are different.
- New: `@muteRequests={{false}}`, for an app that shows the mute request itself.
- The default text of `unpin` is "Unpin", and `moreOptions` is a new text.
- `MeetingCallHarness` reads and presses the actions of a tile: `tileActions`, `tileActionsOn`,
  `chooseTileAction` and `backgroundShown`.
