# @inlay-ts/whisper

## 0.15.1

### Patch Changes

- @inlay-ts/core@0.15.1

## 0.15.0

### Patch Changes

- @inlay-ts/core@0.15.0

## 0.14.1

### Patch Changes

- @inlay-ts/core@0.14.1

## 0.14.0

### Patch Changes

- Updated dependencies [ff66c78]
- Updated dependencies [e625eb8]
- Updated dependencies [0cc9b25]
- Updated dependencies [530e0b5]
- Updated dependencies [f6f4704]
- Updated dependencies [4293391]
- Updated dependencies [b339973]
- Updated dependencies [ec71384]
- Updated dependencies [86a29a5]
- Updated dependencies [cd6c55f]
  - @inlay-ts/core@0.14.0

## 0.13.0

### Patch Changes

- Updated dependencies [bea332e]
  - @inlay-ts/core@0.13.0

## 0.12.0

### Patch Changes

- @inlay-ts/core@0.12.0

## 0.11.0

### Patch Changes

- @inlay-ts/core@0.11.0

## 0.10.0

### Patch Changes

- Updated dependencies [13bdef1]
  - @inlay-ts/core@0.10.0

## 0.9.0

### Patch Changes

- @inlay-ts/core@0.9.0

## 0.8.0

### Minor Changes

- 7d56d60: "Talk": the big button mutes and unmutes in each state, also while the agent works or speaks. A Stop button beside it skips the rest of the reply, or stops the agent. The harness has `stopLabel` and `pressStop`. `whisperRecognizer` takes `options.threads`, the most threads of the model on a server.

### Patch Changes

- 8ba7d5a: The default Whisper models load from a pinned commit, and the recognizers of all the languages
  share one loaded model.
- Updated dependencies [aa775bc]
- Updated dependencies [e513db8]
  - @inlay-ts/core@0.8.0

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
