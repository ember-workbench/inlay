---
'@inlay-ts/ember': minor
'@inlay-ts/test-support': minor
---

`MeetingPanel` has a new look: the tabs are one row with a line below the open tab, a message shows the name above the text, and the message field has a placeholder and stays at the end of a panel with a height. `@tabs` chooses the tabs and their order (type `MeetingPanelTab`), and the hands tab shows the number of raised hands. The text `ownMessageName` gives a name such as `You` to the messages of the user, and `writeMessage` is the placeholder.

`MeetingCall` has `@marksOf`: a host puts marks, for example a raised hand, on the tile of a person (type `MeetingCallMark`). `MeetingCallHarness` has `marks()`.

`MeetingPrejoin` shows a placeholder in the place of the preview when the browser gives no camera. A click on it asks the browser again (text `askAgain`), and the message of the browser state is in the placeholder. `MeetingPrejoinHarness` has `askAgain()`.
