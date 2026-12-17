---
'@inlay-ts/ember': patch
'@inlay-ts/test-support': patch
---

Each tab of `<MeetingPanel>` scrolls when the panel is low. The lists of the hands, the reactions,
the agenda and the documents scroll, and the controls of the tab stay in view. A person can scroll
the chat, the hands, the reactions and the transcript with the keyboard. `MeetingPanelHarness` has
`scrollsToEnd`.
