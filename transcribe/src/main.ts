// The transcript server as one Node server, for a host such as Railway.
import { whisperRecognizer } from '../../packages/whisper/src/recognizer.ts'
import type { Recognizer } from '../../packages/whisper/src/recognizer.ts'
import { ffmpegDecoder } from './decode.ts'
import { createTranscribeServer } from './server.ts'
import { kokoroSpeaker } from './voice.ts'

const port = Number(process.env['PORT'] ?? 8080)
// The folder of the models, when the default one (in `node_modules`) is not writable.
const models = process.env['TRANSCRIBE_MODELS']
if (models) (await import('@huggingface/transformers')).env.cacheDir = models
/** One recognizer for each language, so a model loads one time. */
const recognizers = new Map<string | undefined, Recognizer>()

const server = createTranscribeServer({
  decode: ffmpegDecoder,
  recognizer(language) {
    const found = recognizers.get(language) ?? whisperRecognizer({ engine: 'whisper', language })
    recognizers.set(language, found)
    return found
  },
  speaker: kokoroSpeaker(),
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
