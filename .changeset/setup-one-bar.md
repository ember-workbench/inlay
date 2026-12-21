---
'@inlay-ts/ember': minor
'@inlay-ts/test-support': minor
---

The setup page has one bar. It has Back or the brand, the name of the meeting, the status of the
room, the modes and one main action: `Check the meeting` in the interview, `Open the room` in the
check step and by hand. On a phone the modes are a second row. A host page gives its own brand
and controls in the new `brand` and `end` blocks. `Save the draft` shows only with `@onSaveDraft`.
`MeetingSetupHarness` has `mainAction`, `barName`, `roomStatus` and `hasSaveDraft`.
