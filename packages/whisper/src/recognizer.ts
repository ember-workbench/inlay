// The Whisper model, with Transformers.js. The library and the model load on the first use.
import type { TranscriptionConfig } from '@inlay-ts/core'

/** Makes the text of one segment of speech: mono audio at 16 kHz. */
export type Recognizer = (audio: Float32Array) => Promise<string>

/** The model of a configuration, and its language when the model knows more than one. */
export interface WhisperModel {
  model: string
  language?: string
}

/**
 * `options.model` is the id of a Whisper model for Transformers.js. Without it, the model is the
 * smallest one: the English model for English, and the model of all languages for an other.
 */
export function whisperModel(config: TranscriptionConfig): WhisperModel {
  const chosen = config.options?.['model']
  if (typeof chosen === 'string' && chosen !== '') return { model: chosen }
  const language = config.language?.split('-')[0]?.toLowerCase()
  if (language === undefined || language === '' || language === 'en') {
    return { model: 'Xenova/whisper-tiny.en' }
  }
  return { model: 'Xenova/whisper-tiny', language }
}

/** A note of the model about a sound that is not speech: `[BLANK_AUDIO]`, `(music)`. */
const NOTE = /\[[^\]]*\]|\([^)]*\)/g

/** The words of a text of the model, without its notes. */
export function spokenText(text: string): string {
  return text.replace(NOTE, ' ').replace(/\s+/g, ' ').trim()
}

/** The recognizer of a configuration. The first call loads the library and the model. */
export function whisperRecognizer(config: TranscriptionConfig): Recognizer {
  const { model, language } = whisperModel(config)
  let loaded: Promise<(audio: Float32Array) => Promise<string>> | undefined
  const load = async () => {
    const { env, pipeline } = await import('@huggingface/transformers')
    // In a browser, the model runs in a worker, so the page does not stop while it reads.
    const wasm = env.backends.onnx.wasm
    if (wasm && typeof document !== 'undefined') wasm.proxy = true
    // `options.threads`: the most threads of the model on a server (ONNX on Node).
    const threads = config.options?.['threads']
    const read = await pipeline(
      'automatic-speech-recognition',
      model,
      typeof threads === 'number'
        ? { session_options: { intraOpNumThreads: threads, interOpNumThreads: 1 } }
        : {},
    )
    return async (audio: Float32Array) => {
      const result = await read(audio, language === undefined ? {} : { language })
      return Array.isArray(result) ? result.map(part => part.text).join(' ') : result.text
    }
  }
  return async audio => {
    loaded ??= load()
    return (await loaded)(audio)
  }
}
