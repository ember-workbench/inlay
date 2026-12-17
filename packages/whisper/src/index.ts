// The engine `whisper` of the transcribers: a Whisper model on the device of the person. The
// audio does not go out of the device, so the engine needs no `allowThirdParty`.
import { registerTranscriber, TRANSCRIBERS } from '@inlay-ts/core'
import type { Transcriber, TranscriptionConfig } from '@inlay-ts/core'
import { spokenText, whisperRecognizer } from './recognizer'
import type { Recognizer } from './recognizer'
import { speechSegments, WHISPER_RATE } from './segments'

export { spokenText, whisperModel, whisperRecognizer } from './recognizer'
export type { Recognizer, WhisperModel } from './recognizer'
export { speechSegments, WHISPER_RATE } from './segments'
export type { SegmentHandlers, SegmentOptions, Segmenter } from './segments'

/** The parts of the device that the engine uses. A test gives its own. */
export interface WhisperDeps {
  /** Gives the audio of the track as mono pieces at 16 kHz. The result stops the capture. */
  capture(track: MediaStreamTrack, onAudio: (audio: Float32Array) => void): () => void
  recognize: Recognizer
}

/** A worklet that gives the audio of its input to the page, in pieces of 100 ms. */
const WORKLET = `
registerProcessor('inlay-whisper', class extends AudioWorkletProcessor {
  constructor() { super(); this.piece = new Float32Array(${WHISPER_RATE / 10}); this.at = 0 }
  process(inputs) {
    const input = inputs[0] && inputs[0][0]
    if (!input) return true
    for (let index = 0; index < input.length; index++) {
      this.piece[this.at++] = input[index]
      if (this.at === this.piece.length) { this.port.postMessage(this.piece.slice()); this.at = 0 }
    }
    return true
  }
})`

/** The capture of a browser: an audio context at 16 kHz reads the track. */
function browserCapture(track: MediaStreamTrack, onAudio: (audio: Float32Array) => void) {
  const context = new AudioContext({ sampleRate: WHISPER_RATE })
  let stopped = false
  const url = URL.createObjectURL(new Blob([WORKLET], { type: 'text/javascript' }))
  void context.audioWorklet
    .addModule(url)
    .then(() => {
      if (stopped) return
      const node = new AudioWorkletNode(context, 'inlay-whisper')
      node.port.onmessage = event => onAudio(event.data as Float32Array)
      context.createMediaStreamSource(new MediaStream([track])).connect(node)
      // A context that started with no click of the person waits for this.
      return context.resume()
    })
    .finally(() => URL.revokeObjectURL(url))
  return () => {
    stopped = true
    void context.close()
  }
}

/** A text that can change, while the model reads a segment. */
const WAIT = '…'

/** The Whisper engine. `options.model` is the id of a model for Transformers.js. */
export function whisperTranscriber(
  config: TranscriptionConfig,
  deps: WhisperDeps = { capture: browserCapture, recognize: whisperRecognizer(config) },
): Transcriber {
  let release: (() => void) | undefined
  const stop = () => {
    const stopCapture = release
    release = undefined
    stopCapture?.()
  }
  return {
    start(track, onText, onEnd) {
      // The model reads one segment at a time, in the order of the speech.
      let last: Promise<void> = Promise.resolve()
      const segmenter = speechSegments({
        onSpeech: () => onText({ text: WAIT, final: false }),
        onSegment: audio => {
          last = last.then(async () => {
            if (!live()) return
            try {
              const text = spokenText(await deps.recognize(audio))
              if (live() && text !== '') onText({ text, final: true })
            } catch {
              // The device cannot load or run the model.
              if (!live()) return
              stop()
              onEnd?.()
            }
          })
        },
      })
      const mine = deps.capture(track, audio => segmenter.push(audio))
      release = mine
      const live = () => release === mine
    },
    stop,
  }
}

/** Adds the engine `whisper` to the registry, one time. The result removes it. */
export function registerWhisperTranscriber(): () => void {
  if (TRANSCRIBERS().includes('whisper')) return () => undefined
  return registerTranscriber('whisper', {
    audio: 'device',
    create: config => whisperTranscriber(config),
  })
}
