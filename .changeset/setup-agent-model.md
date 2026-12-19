---
'@inlay-ts/core': minor
'@inlay-ts/ember': minor
'@inlay-ts/test-support': minor
---

A setup agent that calls a model (ADR 0011). `@inlay-ts/core` has the protocol between the setup
page and the setup agent server (`setup-agent.ts`): the turn, the changes (`SetupOp`), the events
of the stream, and the checks of each. `@inlay-ts/ember` has `RemoteSetupAgent`, which streams the
reply of the server and applies each change through the functions of the form, and continues with
`ScriptedSetupAgent` when the server fails. The host can add, drop or paste images in the
interview: the page counts their main colours (`mainColours`). Over the interview, the page shows
what the meeting still needs (`missingText`) in place of a count of the questions. `SetupAgent`
takes the images of a message, and `questions` and `answered` are optional.
`MeetingSetupHarness` has `send`, `agentDone`, `agentStatus`, `attachImages`, `attachments` and
`imageError`.
