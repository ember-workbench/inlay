---
'@inlay-ts/ember': minor
'@inlay-ts/test-support': minor
---

The scripted agent of `<MeetingSetup>` reads a message as a person writes it. `readAnswer` finds
the name, the day, the start, the length, the time zone, the agenda, the documents and the colours
in one message, in any order, and accepts a typo in a month name. `ScriptedSetupAgent` asks only
for what is missing and takes a change after the interview. With an agent, the page shows the
conversation only; "Check the meeting" shows the summary and the preview of the guest, and
"Change it by hand" shows the form. New: `@appearance` (`light`, `dark`, `auto`), `SETUP_INTRO`,
`SETUP_READY` and the transcript entry `{ from: 'summary' }`. `MeetingSetupHarness` has
`summary`, `summaryItems`, `summaryDocuments`, `hasForm`, `step`, `checkMeeting` and
`backToConversation`; `filled` is removed.
