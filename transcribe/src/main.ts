// The transcript server as one Node server, for a host such as Railway.
import { whisperRecognizer } from '../../packages/whisper/src/recognizer.ts'
import type { Recognizer } from '../../packages/whisper/src/recognizer.ts'
import { ffmpegDecoder } from './decode.ts'
import { assemblyLive } from './assemblyai.ts'
import { sherpaLive } from './live.ts'
import { createTranscribeServer } from './server.ts'
import { kokoroSpeaker } from './voice.ts'

const port = Number(process.env['PORT'] ?? 8080)
// The folder of the models, when the default one (in `node_modules`) is not writable.
const models = process.env['TRANSCRIBE_MODELS']
if (models) (await import('@huggingface/transformers')).env.cacheDir = models
/** The most threads of each model (TRANSCRIBE_THREADS). Default 4. */
const threads = Math.max(1, Number(process.env['TRANSCRIBE_THREADS']) || 4)
/** One recognizer for each language, so a model loads one time. */
const recognizers = new Map<string | undefined, Recognizer>()

/** The folder of the English live model (TRANSCRIBE_LIVE_MODEL). */
const liveModel = process.env['TRANSCRIBE_LIVE_MODEL']
/** The key of AssemblyAI (ASSEMBLYAI_API_KEY). With it, AssemblyAI hears English. */
const assemblyKey = process.env['ASSEMBLYAI_API_KEY']
const openLive = assemblyKey
  ? assemblyLive({ key: assemblyKey })
  : liveModel
    ? sherpaLive(liveModel, 2)
    : undefined

const server = createTranscribeServer({
  // The live engines are of English. The other languages go to Whisper.
  live: language => (language === undefined || language === 'en' ? openLive : undefined),
  decode: ffmpegDecoder,
  recognizer(language) {
    const found =
      recognizers.get(language) ??
      whisperRecognizer({ engine: 'whisper', language, options: { threads } })
    recognizers.set(language, found)
    return found
  },
  speaker: kokoroSpeaker(threads),
  // The short words of Talk (ACKNOWLEDGEMENTS in packages/ember/src/speakers.ts), in the voice and
  // at the speed of the meet page: they are ready before the first page asks for them.
  preload: ['Okay.', 'Got it.', 'Sure.', 'Right.'].map(text => ({
    text,
    voice: 'af_heart',
    speed: 1.1,
  })),
  // Behind the proxy of Railway: the last address of X-Forwarded-For is the one of the page.
  forwarded: true,
})
server.http.listen(port, () => console.log(`inlay-transcribe: listening on port ${port}`))

// The host sends SIGTERM before a new deploy takes the place of this one.
for (const signal of ['SIGTERM', 'SIGINT'] as const) {
  process.once(signal, () => {
    setTimeout(() => process.exit(1), 10_000).unref()
    server.close().then(
      () => process.exit(0),
      error => {
        console.error(error)
        process.exit(1)
      },
    )
  })
}
