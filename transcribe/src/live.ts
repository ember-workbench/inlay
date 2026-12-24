// The live engine of the transcript server: a streaming model of sherpa-onnx (Apache-2.0) on the
// CPU. It gives the words while the person speaks, and finds the end of a sentence itself, so
// the page does not wait for Whisper to read the whole sentence.
import { createRequire } from 'node:module'
import { join } from 'node:path'

/** The text of a live engine: the words so far, and true at the end of a sentence. */
export interface LiveText {
  text: string
  final: boolean
}

/** The live session of one connection of a page: it takes the audio, and calls `said`. */
export interface LiveSession {
  push(audio: Float32Array): void
  end(): void
}

/**
 * Opens a live session. `said` gets the words so far, and the final text at the end of a turn.
 * `failed` is called when the engine stops by itself, so the page can change the engine.
 */
export type LiveOpen = (
  said: (text: string, final: boolean) => void,
  failed: () => void,
) => LiveSession

/** The sherpa-onnx stream of one connection. */
export interface LiveStream {
  /** Takes mono audio at 16 kHz. Gives new text, or undefined when nothing changed. */
  push(audio: Float32Array): LiveText | undefined
  end(): void
}

/** The part of the `OnlineRecognizer` of sherpa-onnx that a live stream uses. */
export interface StreamingRecognizer {
  createStream(): {
    acceptWaveform(wave: { samples: Float32Array; sampleRate: number }): void
  }
  isReady(stream: unknown): boolean
  decode(stream: unknown): void
  getResult(stream: unknown): { text: string }
  isEndpoint(stream: unknown): boolean
  reset(stream: unknown): void
}

/** Words that a meeting often has, and that start with a capital. */
const NAMES =
  /\b(i|monday|tuesday|wednesday|thursday|friday|saturday|sunday|january|february|march|april|june|july|august|september|october|november|december)\b/g

/** The text of the model (capitals, no punctuation) as a sentence: `Board review on Friday`. */
export function sentenceCase(text: string): string {
  const lower = text
    .trim()
    .toLowerCase()
    .replace(NAMES, word => word.charAt(0).toUpperCase() + word.slice(1))
  return lower.charAt(0).toUpperCase() + lower.slice(1)
}

/** A live stream on `recognizer`. */
export function liveStream(recognizer: StreamingRecognizer): LiveStream {
  const stream = recognizer.createStream()
  let said = ''
  return {
    push(audio) {
      if (audio.length > 0) stream.acceptWaveform({ samples: audio, sampleRate: 16_000 })
      while (recognizer.isReady(stream)) recognizer.decode(stream)
      const text = sentenceCase(recognizer.getResult(stream).text)
      if (recognizer.isEndpoint(stream)) {
        recognizer.reset(stream)
        said = ''
        return text === '' ? undefined : { text, final: true }
      }
      if (text === said) return undefined
      said = text
      return { text, final: false }
    },
    end() {
      said = ''
    },
  }
}

/** The files of the English model `sherpa-onnx-streaming-zipformer-en-2023-06-26`, in `dir`. */
const FILES = {
  encoder: 'encoder-epoch-99-avg-1-chunk-16-left-128.int8.onnx',
  decoder: 'decoder-epoch-99-avg-1-chunk-16-left-128.onnx',
  joiner: 'joiner-epoch-99-avg-1-chunk-16-left-128.int8.onnx',
  tokens: 'tokens.txt',
}

/**
 * The live engine of the English model in `dir`. The model is shared, and each connection has
 * a stream of its own. A sentence ends after 0.5 s of silence.
 */
export function sherpaLive(dir: string, threads: number): LiveOpen {
  const sherpa = createRequire(import.meta.url)('sherpa-onnx-node') as {
    OnlineRecognizer: new (config: object) => StreamingRecognizer
  }
  const recognizer = new sherpa.OnlineRecognizer({
    featConfig: { sampleRate: 16_000, featureDim: 80 },
    modelConfig: {
      transducer: {
        encoder: join(dir, FILES.encoder),
        decoder: join(dir, FILES.decoder),
        joiner: join(dir, FILES.joiner),
      },
      tokens: join(dir, FILES.tokens),
      numThreads: threads,
      provider: 'cpu',
      debug: 0,
    },
    decodingMethod: 'greedy_search',
    enableEndpoint: 1,
    // The end of a sentence: 0.5 s of silence after words, or 2.4 s of silence with no words.
    rule1MinTrailingSilence: 2.4,
    rule2MinTrailingSilence: 0.5,
    rule3MinUtteranceLength: 20,
  })
  return said => {
    const stream = liveStream(recognizer)
    return {
      push(audio) {
        const text = stream.push(audio)
        if (text) said(text.text, text.final)
      },
      end: () => stream.end(),
    }
  }
}
