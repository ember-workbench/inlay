---
'@inlay-ts/core': minor
'@inlay-ts/ember': minor
'@inlay-ts/test-support': minor
---

Meetings get a transcript. A host or a co-host turns it on, and each person sees a notice.

- `@inlay-ts/core`: `Meeting` has `transcribing()`, `setTranscribing()`, `transcript()` and `addLine()`, with the `meeting:transcript` map and `TRANSCRIPT_LIMIT`. `registerTranscriber()`, `createTranscriber()` and `transcriberAudio()` are the registry of the engines. The `remote` engine sends the microphone to a server of the host through a WebSocket. An engine that sends the audio to a third party starts only with `allowThirdParty` in the configuration.
- `@inlay-ts/ember`: `<MeetingCall>` takes `@transcription` (the engine and its options) and writes the words of the user as lines. `<MeetingPanel>` has a sixth tab, Transcript, with the switch of the host, the lines and a copy button. The `browser` engine uses the speech recognition of the browser.
- `@inlay-ts/test-support`: `MeetingPanelHarness` has `transcript`, `transcriptNotice`, `canSetTranscript`, `toggleTranscript()` and `copyTranscript()`. `MeetingCallHarness` has `transcribing`.
