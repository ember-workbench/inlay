// The engine `browser` of the transcribers (WI-B15): the speech recognition of the browser.
// Chrome and Safari send the audio to their vendor, so its audio place is `third-party`, and it
// starts only when the transcription configuration has `allowThirdParty`.
import { registerTranscriber, TRANSCRIBERS } from '@inlay-ts/core'
import type { Transcriber, TranscriptionConfig } from '@inlay-ts/core'

/** One result of the recognition: its best text is the first item. */
interface SpeechResultLike {
  readonly isFinal: boolean
  readonly [index: number]: { readonly transcript: string } | undefined
}

/** The parts of `SpeechRecognition` of the browser that the engine uses. */
export interface SpeechRecognitionLike {
  lang: string
  continuous: boolean
  interimResults: boolean
  onresult:
    | ((event: {
        readonly resultIndex: number
        readonly results: ArrayLike<SpeechResultLike>
      }) => void)
    | null
  onend: (() => void) | null
  onerror: ((event: { readonly error: string }) => void) | null
  start(): void
  stop(): void
}

type Recognition = new () => SpeechRecognitionLike

/** The errors after which the recognition can start again: a silence, and its own stop. */
const PASSING_ERRORS = new Set(['no-speech', 'aborted'])

/** `SpeechRecognition` of this browser, or undefined. Safari has it with a prefix. */
function browserRecognition(): Recognition | undefined {
  const found: unknown =
    Reflect.get(globalThis, 'SpeechRecognition') ??
    Reflect.get(globalThis, 'webkitSpeechRecognition')
  return typeof found === 'function' ? (found as Recognition) : undefined
}

/**
 * The transcriber of the browser. Throws when the browser has no speech recognition (Firefox).
 *
 * shortcut: the browser listens to its default microphone, not to the track of the call. Use an
 * other engine when a person can choose a microphone that is not the default.
 */
export function browserTranscriber(
  config: TranscriptionConfig,
  Recognition: Recognition | undefined = browserRecognition(),
): Transcriber {
  if (!Recognition) throw new Error('This browser has no speech recognition.')
  let recognition: SpeechRecognitionLike | undefined
  return {
    start(_track, onText, onEnd) {
      const heard = new Recognition()
      recognition = heard
      const live = () => recognition === heard
      heard.continuous = true
      heard.interimResults = true
      if (config.language !== undefined) heard.lang = config.language
      heard.onresult = event => {
        if (!live()) return
        for (let index = event.resultIndex; index < event.results.length; index++) {
          const result = event.results[index]
          const text = result?.[0]?.transcript.trim()
          if (result && text) onText({ text, final: result.isFinal })
        }
      }
      // An other error comes back on each start (no permission, no microphone, no network), so
      // a new start is a loop with no end.
      heard.onerror = event => {
        if (!live() || PASSING_ERRORS.has(event.error)) return
        recognition = undefined
        heard.stop()
        onEnd?.()
      }
      // The browser ends the recognition after a silence.
      heard.onend = () => {
        if (live()) heard.start()
      }
      heard.start()
    },
    stop() {
      const heard = recognition
      recognition = undefined
      heard?.stop()
    },
  }
}

/** Adds the engine `browser` to the registry, one time. `<MeetingCall>` calls it. */
export function ensureBrowserTranscriber(): void {
  if (TRANSCRIBERS().includes('browser')) return
  registerTranscriber('browser', {
    audio: 'third-party',
    create: config => browserTranscriber(config),
  })
}
