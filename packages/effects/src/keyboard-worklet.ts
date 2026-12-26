// The keyboard filter on the audio thread of the browser. The host app gives the URL of this
// file to `keyboardEngine`, which loads it at the first start.
import { KeyboardFilter } from './keyboard-filter'

// The names of the audio thread that the DOM types do not have.
declare const sampleRate: number
declare class AudioWorkletProcessor {
  readonly port: MessagePort
}
declare function registerProcessor(name: string, processor: new () => AudioWorkletProcessor): void

class KeyboardProcessor extends AudioWorkletProcessor {
  readonly #filter = new KeyboardFilter(sampleRate)
  #silence = new Float32Array(128)

  process([input]: Float32Array[][], [output]: Float32Array[][]): boolean {
    const out = output?.[0]
    if (!out) return true
    if (this.#silence.length !== out.length) this.#silence = new Float32Array(out.length)
    // A microphone that ended gives no channel: the sound in the filter goes out still.
    this.#filter.process(input?.[0] ?? this.#silence, out)
    return true
  }
}

registerProcessor('inlay-keyboard', KeyboardProcessor)
