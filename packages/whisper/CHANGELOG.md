# @inlay-ts/whisper

## 0.7.0

### Patch Changes

- Updated dependencies [05027b7]
- Updated dependencies [97907ee]
- Updated dependencies [44b4d09]
  - @inlay-ts/core@0.7.0

## 0.6.0

### Minor Changes

- e21df14: The transcript of a meeting works in each browser: a list of engines, and Whisper on the device.

  - `@inlay-ts/whisper` is new. `registerWhisperTranscriber()` adds the engine `whisper`: a Whisper model makes the text in the page, and the audio stays on the device. `speechSegments` and `whisperRecognizer` are the parts that a server can use.
  - `@inlay-ts/ember`: `<MeetingCall @transcription>` takes a list of configurations and uses the first engine that starts. `@onTranscriber` gives the text that the engine hears now, and tells when no engine started. `<MeetingPanel>` takes that state as `@transcriber`, and has a block `tabsEnd`. The switch of the Transcript tab says "Record", and "Stop" with a red dot while the transcript is on. The `browser` engine ends after 5 seconds with no sign of the browser, so the next engine can start.
  - `@inlay-ts/test-support`: `MeetingPanelHarness` has `transcriptSwitch`, `hearing` and `transcriptProblem`.

### Patch Changes

- Updated dependencies [873df6e]
- Updated dependencies [e21df14]
- Updated dependencies [e21df14]
- Updated dependencies [e21df14]
  - @inlay-ts/core@0.6.0
