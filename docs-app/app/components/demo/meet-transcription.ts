// The transcription configuration of the meet page: which engines make the transcript, in which
// order. `<MeetingCall>` uses the first engine of the list that starts.
import type { TranscriptionConfig } from '@inlay-ts/core'

/**
 * The build variables that the page reads:
 * - `VITE_MEET_TRANSCRIPTION`: a `TranscriptionConfig`, or a list of them, as JSON. It replaces
 *   the default list.
 * - `VITE_MEET_TRANSCRIBE`: the `wss:` address of a transcript server (`transcribe/`), for the
 *   default list.
 * - `VITE_MEET_TRANSCRIBE_THIRD_PARTY`: `true` when that server sends the voice to a speech
 *   service (AssemblyAI). The page then says that a third party hears the voice.
 */
export type TranscriptionEnv = Readonly<Record<string, unknown>>

const text = (value: unknown) => (typeof value === 'string' && value !== '' ? value : undefined)

function isConfig(value: unknown): value is TranscriptionConfig {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as { engine?: unknown }).engine === 'string'
  )
}

/** The configurations of a build variable, or undefined when it is not a configuration. */
function fromVariable(json: unknown): TranscriptionConfig[] | undefined {
  let value: unknown
  try {
    value = JSON.parse(text(json) ?? '')
  } catch {
    return undefined
  }
  const list = Array.isArray(value) ? value : [value]
  return list.length > 0 && list.every(isConfig) ? list : undefined
}

/**
 * The default list. A server of the host is first: it works in each browser, it hears the
 * microphone that the person chose, and its live engine gives the words while the person
 * speaks. The speech recognition of the browser is next: it sends the audio to the vendor of
 * the browser, and in some browsers it starts and then hears nothing.
 * Whisper on the device is last, because the person must get the model.
 */
function defaults(server: string | undefined, thirdParty: boolean): TranscriptionConfig[] {
  const remote: TranscriptionConfig = thirdParty
    ? { engine: 'remote', allowThirdParty: true, options: { url: server, thirdParty: true } }
    : { engine: 'remote', options: { url: server } }
  return [
    ...(server ? [remote] : []),
    { engine: 'browser', allowThirdParty: true },
    { engine: 'whisper' },
  ]
}

/**
 * The engines of the page. `?transcriber=<engine>,<engine>` in the link keeps only those engines
 * of the list, in the order of the link, for a test. The link cannot add an engine.
 */
export function meetTranscription(env: TranscriptionEnv, search: string): TranscriptionConfig[] {
  const list =
    fromVariable(env['VITE_MEET_TRANSCRIPTION']) ??
    defaults(text(env['VITE_MEET_TRANSCRIBE']), env['VITE_MEET_TRANSCRIBE_THIRD_PARTY'] === 'true')
  const chosen = new URLSearchParams(search).get('transcriber')?.split(',') ?? []
  const found = chosen.flatMap(engine => list.filter(config => config.engine === engine))
  return found.length > 0 ? found : list
}

/**
 * The address of the voice of the replies (`POST /speak`): the transcript server of
 * `VITE_MEET_TRANSCRIBE`, over http, or undefined without one.
 */
export function meetSpeakUrl(env: TranscriptionEnv): string | undefined {
  const server = text(env['VITE_MEET_TRANSCRIBE'])
  if (!server) return undefined
  try {
    const url = new URL(server)
    if (url.protocol !== 'wss:' && url.protocol !== 'ws:') return undefined
    url.protocol = url.protocol === 'wss:' ? 'https:' : 'http:'
    url.pathname = '/speak'
    return url.toString()
  } catch {
    return undefined
  }
}
