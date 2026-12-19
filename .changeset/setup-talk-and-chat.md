---
'@inlay-ts/ember': minor
'@inlay-ts/test-support': minor
---

The interview of the setup page is a chat, and the host can talk to the agent (ADR 0012). Only
the thread scrolls, and the box stays at the bottom; a reply that comes while the host reads above
shows "New reply". While the agent works, the thread shows each step of the agent, the heading
shows "Working", and Stop ends the turn (`SetupAgent.stop`, `RemoteSetupAgent.stop`). "Talk" uses
the engines of the transcript of the call (`@transcription`, `@devices`): a pause sends the words,
and `@speaker` (`browserSpeaker`) can read each reply aloud. `SetupVoice` has the logic of the
voice. `MeetingSetupHarness` has `activity`, `steps`, `stop`, `hasNewReply`, `toLatest`, `talk`,
`voiceState`, `voiceLine`, `pressOrb`, `hearing`, `toggleReadAloud`, `endVoice` and the others of
the voice.
