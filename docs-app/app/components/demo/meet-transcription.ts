// The transcription configuration of the meet page: which engines make the transcript, in which
// order. `<MeetingCall>` uses the first engine of the list that starts.
import type { TranscriptionConfig } from '@inlay-ts/core'

/**
 * The build variables that the page reads:
 * - `VITE_MEET_TRANSCRIPTION`: a `TranscriptionConfig`, or a list of them, as JSON. It replaces
 *   the default list.
 * - `VITE_MEET_TRANSCRIBE`: the `wss:` address of a transcript server (`transcribe/`), for the
 *   default list.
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
 * The default list. The speech recognition of the browser is first: it gives the words while the
 * person talks, at no cost, and the final text as soon as they stop. It sends the audio to the
 * vendor of the browser, and the page tells each person. A server of the host is next, for a
 * browser without speech recognition (Firefox). Whisper on the device is last, because the person
 * must get the model.
 */
function defaults(server: string | undefined): TranscriptionConfig[] {
  return [
    { engine: 'browser', allowThirdParty: true },
    ...(server ? [{ engine: 'remote', options: { url: server } }] : []),
    { engine: 'whisper' },
  ]
}

/**
 * The engines of the page. `?transcriber=<engine>,<engine>` in the link keeps only those engines
 * of the list, in the order of the link, for a test. The link cannot add an engine.
 */
export function meetTranscription(env: TranscriptionEnv, search: string): TranscriptionConfig[] {
  const list =
    fromVariable(env['VITE_MEET_TRANSCRIPTION']) ?? defaults(text(env['VITE_MEET_TRANSCRIBE']))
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
