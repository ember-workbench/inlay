---
'@inlay-ts/ember': minor
---

With the agent, the check comes before the room: `SetupMachine` refuses `openRoom` in the
interview (`can.openRoom` is false there). In the check step, Back of the bar of
`<MeetingSetup>` goes back to the interview and keeps the setup; in the interview it calls
`@onBack` as before. Back is off while the room opens.
