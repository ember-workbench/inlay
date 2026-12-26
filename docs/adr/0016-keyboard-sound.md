# 0016: The removal of the keyboard sound, with a filter of our own in Web Audio

Status: proposed (2026-12-26). The owner asked for a draft of the feature. The owner did not decide
the filter yet.

## Context

A person who types in a call sends the sound of the keys to the other people. The noise
suppression of the browser is on already, and it is for a steady noise, not for a short click. The
owner wants a choice that removes the keyboard sound. The audio must stay on the device of the
person, the choice is off by default, and its code loads only when the person turns it on.

## Decisions

- **A filter of our own.** `KeyboardFilter` of `@inlay-ts/effects` compares each short frame of the
  sound with the frames before and after it. A key is loud in most frequencies at one time and is
  over in some milliseconds, so the filter gives it the level of the frames around it. It has no
  model and no dependency.
- **The audio thread of the browser.** The filter runs in an `AudioWorklet`. The browser functions
  are `AudioContext`, `AudioWorkletNode` and `MediaStreamAudioDestinationNode`. No audio goes to a
  server.
- **A seam in the call, as for the blur (ADR 0014).** `<MeetingCall @soundEffect>` takes an object
  with `start(track)`. The call keeps the state in the `Sound` region of `CallMachine` (`Off`,
  `Loading`, `On`, `Failed`). Without the argument, the call has no such choice.
- **The microphone continues.** A run never stops the microphone track. When the engine refuses,
  the call keeps the plain microphone and says so. When the filter fails during a run, the plain
  sound takes its place. A muted call turns the microphone under the engine off too.
- **The host app serves the file.** The engine takes the URL of `keyboard-worklet.js`, which it
  loads at the first start.

## The numbers

|                 |                                                                    |
| --------------- | ------------------------------------------------------------------ |
| Licence         | MIT (the code is a part of this package)                           |
| Download        | 8.6 KB, 2.8 KB with gzip, only after the person turns it on        |
| Processor       | 2.4 to 2.7 percent of one core of a 2.1 GHz Xeon, measured in Node |
| Delay           | 43 ms more on the microphone (at 48 kHz)                           |
| Keys in a pause | from 24 dB over the noise of the room to 3 dB over it              |
| Keys in speech  | 0.4 to 2.2 dB less error: a key under a voice stays                |
| Speech alone    | the change is 28 to 38 dB below the speech                         |

The sounds of this measure are synthetic: two voices of a speech synthesizer, and keys of noise
and two tones. No real keyboard and no real microphone were in it.

## Alternatives

- **RNNoise in WebAssembly** (for example `@shiguredo/rnnoise-wasm`, Apache-2.0, or
  `@sapphi-red/web-noise-suppressor`, MIT). A small neural network that finds speech, so it can
  also remove a key under a voice. It is a new dependency, and a new dependency needs the
  maintainer. The seam takes such an engine with no change of `@inlay-ts/ember`. We did not measure
  it.
- **A larger model** (for example DeepFilterNet). It needs a download of megabytes and more of the
  processor.
- **Only the `noiseSuppression` constraint of the browser.** It is on by default already, and the
  keys are still there.

## Consequences

- A hard consonant at the start of a word after a pause looks like a key, and can be less loud.
- A person on a slow computer has 43 ms more delay while the choice is on.
- A real check with a microphone and a keyboard decides if this filter is enough.

## Confirmation

- Unit tests of the filter, the engine and the worklet (`packages/effects/tests/`).
- Render tests of the seam with a fake engine (`test-app/tests/ember/meeting-test.gts`).
- An end-to-end test of the built files in the Web Audio of Chrome
  (`e2e/tests/keyboard-sound.spec.ts`).
