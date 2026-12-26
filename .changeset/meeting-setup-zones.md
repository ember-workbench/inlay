---
'@inlay-ts/core': minor
'@inlay-ts/ember': minor
---

The setup page of a meeting starts from the time zone of the browser. Before, it started from
Eastern and had four zones only.

- `browserZone`, `timeZones`, `timeZone`, `zoneShort` and `isTimeZone` are new in `@inlay-ts/core`.
  The list has each IANA zone of the browser. The time zone field of `<MeetingSetup>` has a search.
- `new SetupDraft({ zone })` takes a zone. Without it, the draft has the zone of the browser.
- A setup agent can set each IANA zone (`parseSetupOp`).
- `setupWhen` and `roomWhen` write one format: `Tue Jan 12, 2:30 to 3:00 PM Mountain`.
- `DEFAULT_LIVERY` has the brand `Inlay`, not `Meetings`.
- The agenda says `15 of 30 min planned`. Only an agenda that runs over is a warning.
- `<MeetingSetup @documentsNote>` is the line beside "Documents".
