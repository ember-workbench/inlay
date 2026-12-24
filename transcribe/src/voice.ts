// The voice of the setup page: Kokoro, an open voice model (Apache-2.0), on the CPU of the server.
import { AutoTokenizer, StyleTextToSpeech2Model } from '@huggingface/transformers'
import { KokoroTTS } from 'kokoro-js'
import type { Speaker } from './server.ts'

const MODEL = 'onnx-community/Kokoro-82M-v1.0-ONNX'
/** The commit of the model on the hub: a change of the model on the hub does not load. */
const REVISION = '1939ad2a8e416c0acfeecc08a694d14ef25f2231'
/** The voices of the page. The first is the default: the best US English voice of the model. */
const VOICES = ['af_heart', 'af_bella', 'am_michael', 'bf_emma'] as const

/**
 * Loads the model at once, so the first reply does not wait for the download. `threads` is the
 * most threads of the model: without it, ONNX starts one for each CPU of the host, and on a shared
 * host they wait for each other and for Whisper.
 */
export function kokoroSpeaker(threads: number): Speaker {
  // `KokoroTTS.from_pretrained` drops the session options, so the model loads here.
  // fp32: on a CPU it reads about twice as fast as q8, for about 230 MB more memory.
  const model = Promise.all([
    StyleTextToSpeech2Model.from_pretrained(MODEL, {
      revision: REVISION,
      dtype: 'fp32',
      device: 'cpu',
      session_options: { intraOpNumThreads: threads, interOpNumThreads: 1 },
    }),
    AutoTokenizer.from_pretrained(MODEL, { revision: REVISION }),
  ]).then(([loaded, tokenizer]) => new KokoroTTS(loaded, tokenizer))
  model.catch((error: unknown) => console.error('inlay-transcribe: the voice did not load', error))
  return {
    voices: VOICES,
    async speak(text, voice, speed) {
      const audio = await (
        await model
      ).generate(text, {
        voice: voice as (typeof VOICES)[number],
        speed,
      })
      return { samples: audio.data, rate: audio.sampling_rate }
    },
  }
}
