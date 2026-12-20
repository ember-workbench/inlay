// The voice of the setup page: Kokoro, an open voice model (Apache-2.0), on the CPU of the server.
import { KokoroTTS } from 'kokoro-js'
import type { Speaker } from './server.ts'

const MODEL = 'onnx-community/Kokoro-82M-v1.0-ONNX'
/** The voices of the page. The first is the default: the best US English voice of the model. */
const VOICES = ['af_heart', 'af_bella', 'am_michael', 'bf_emma'] as const

/** Loads the model at once, so the first reply does not wait for the download. */
export function kokoroSpeaker(): Speaker {
  // fp32: on a CPU it reads about twice as fast as q8, for about 230 MB more memory.
  const model = KokoroTTS.from_pretrained(MODEL, { dtype: 'fp32', device: 'cpu' })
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
