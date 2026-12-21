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

/**
 * The commit of each default model on the Hugging Face hub. A pinned commit loads the files that
 * were checked, so a change of the model on the hub cannot change what the page runs.
 */
const REVISIONS: Readonly<Record<string, string>> = {
  'Xenova/whisper-tiny.en': '79fb389fc764e7c395bd330e9531d9d32ada7049',
  'Xenova/whisper-tiny': '5332fcc35e32a33b86612b9a57a89be7906102b1',
}

/** A note of the model about a sound that is not speech: `[BLANK_AUDIO]`, `(music)`. */
const NOTE = /\[[^\]]*\]|\([^)]*\)/g

/** The words of a text of the model, without its notes. */
export function spokenText(text: string): string {
  return text.replace(NOTE, ' ').replace(/\s+/g, ' ').trim()
}

type Reader = (
  audio: Float32Array,
  options: { language?: string },
) => Promise<{ text: string } | { text: string }[]>

/**
 * The loaded models, by id and threads. The recognizers of all the languages share one model, so
 * a server that a page asks for many languages loads each model one time only.
 */
const READERS = new Map<string, Promise<Reader>>()

function loadReader(model: string, threads: unknown): Promise<Reader> {
  const key = `${model} ${String(threads)}`
  const found = READERS.get(key)
  if (found) return found
  const loading = (async () => {
    const { env, pipeline } = await import('@huggingface/transformers')
    // In a browser, the model runs in a worker, so the page does not stop while it reads.
    const wasm = env.backends.onnx.wasm
    if (wasm && typeof document !== 'undefined') wasm.proxy = true
    // `options.threads`: the most threads of the model on a server (ONNX on Node).
    const revision = REVISIONS[model]
    return (await pipeline('automatic-speech-recognition', model, {
      ...(revision ? { revision } : {}),
      ...(typeof threads === 'number'
        ? { session_options: { intraOpNumThreads: threads, interOpNumThreads: 1 } }
        : {}),
    })) as unknown as Reader
  })()
  READERS.set(key, loading)
  // A load that fails can run again.
  loading.catch(() => READERS.delete(key))
  return loading
}

/** The recognizer of a configuration. The first call loads the library and the model. */
export function whisperRecognizer(config: TranscriptionConfig): Recognizer {
  const { model, language } = whisperModel(config)
  let loaded: Promise<(audio: Float32Array) => Promise<string>> | undefined
  const load = async () => {
    const read = await loadReader(model, config.options?.['threads'])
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
