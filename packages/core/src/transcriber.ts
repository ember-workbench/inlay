// Transcribers (WI-B15 of the meetings plan). A transcriber makes text from the microphone of one
// person. Inlay has the port and a registry; the host app names the engine in configuration.
// Each person runs a transcriber for the own microphone, so each line has its speaker, and no
// server must hear the call.
//
// The meetings plan lets no data of a meeting go to a third party. So each adapter says where
// the audio goes, and an adapter that sends it to a third party starts only when the
// configuration has `allowThirdParty`.

/** Where an engine sends the audio: nowhere, to a server of the host, or to a third party. */
export type AudioPlace = 'device' | 'host' | 'third-party'

/** A text of the engine. A text that is not final can change; only a final text is a line. */
export interface TranscriptText {
  text: string
  final: boolean
}

/**
 * The port. `start` gets the microphone track of the user; `stop` ends the work. The engine
 * calls `onEnd` when it ends by itself after `start`, for example when its server closes the
 * connection. It has stopped then, and it gives no more text.
 */
export interface Transcriber {
  start(track: MediaStreamTrack, onText: (text: TranscriptText) => void, onEnd?: () => void): void
  stop(): void
}

/** The configuration of the host app. It is data only, so a deployment can change the engine. */
export interface TranscriptionConfig {
  /** The id of a registered adapter: `remote`, `browser` (of `@inlay-ts/ember`), or your own. */
  engine: string
  /** A BCP 47 tag, for example `en-US`. Without it, the engine uses its default. */
  language?: string | undefined
  /** Lets an engine start that sends the audio to a third party. Default false. */
  allowThirdParty?: boolean | undefined
  /** The options of the engine. The adapter reads them. */
  options?: Readonly<Record<string, unknown>> | undefined
}

/** One engine. `audio` can depend on the configuration (a remote server that sends audio on). */
export interface TranscriberAdapter {
  audio: AudioPlace | ((config: TranscriptionConfig) => AudioPlace)
  create(config: TranscriptionConfig): Transcriber
}

const adapters = new Map<string, TranscriberAdapter>()

/** The ids of the registered engines. */
export function TRANSCRIBERS(): string[] {
  return [...adapters.keys()].sort()
}

/** Adds an engine. Throws for an id that exists. The result removes the engine. */
export function registerTranscriber(id: string, adapter: TranscriberAdapter): () => void {
  if (adapters.has(id)) throw new Error(`The transcriber "${id}" exists.`)
  adapters.set(id, adapter)
  return () => {
    if (adapters.get(id) === adapter) adapters.delete(id)
  }
}

function adapterOf(config: TranscriptionConfig): TranscriberAdapter {
  const adapter = adapters.get(config.engine)
  if (adapter) return adapter
  throw new Error(
    `No transcriber has the id "${config.engine}". Registered: ${TRANSCRIBERS().join(', ')}.`,
  )
}

/** Where the engine of `config` sends the audio. A component tells each person. */
export function transcriberAudio(config: TranscriptionConfig): AudioPlace {
  const { audio } = adapterOf(config)
  return typeof audio === 'function' ? audio(config) : audio
}

/** The transcriber of `config`. Throws for an unknown engine, and for the privacy guard. */
export function createTranscriber(config: TranscriptionConfig): Transcriber {
  if (transcriberAudio(config) === 'third-party' && config.allowThirdParty !== true) {
    throw new Error(
      `The transcriber "${config.engine}" sends the audio to a third party. ` +
        'Set allowThirdParty in the transcription configuration to permit this.',
    )
  }
  return adapterOf(config).create(config)
}

// The remote engine: a server of the host hears the microphone through a WebSocket. The server
// can be a Whisper server, or a proxy to a paid service that keeps the key of the service.
//
// The protocol:
//   1. The client sends one text frame: {"type":"start","language":"en-US","mimeType":"audio/webm;codecs=opus"}
//   2. The client sends the audio as binary frames, one each 250 ms, in that type.
//   3. The server sends text frames: {"text":"Hello","final":true}. `final` is false for a text
//      that can change.

/** The parts of a `WebSocket` that the remote engine uses. */
export interface RemoteSocket {
  onOpen(run: () => void): void
  onMessage(run: (data: unknown) => void): void
  /** The socket closed: the server refused it, closed it, or the network failed. */
  onClose(run: () => void): void
  send(data: string | Blob): void
  close(): void
}

/** The parts of a `MediaRecorder` that the remote engine uses. */
export interface RemoteRecorder {
  readonly mimeType: string
  onData(run: (data: Blob) => void): void
  start(timeslice: number): void
  stop(): void
}

/** The browser parts of the remote engine. A test gives its own. */
export interface RemoteDeps {
  socket(url: string): RemoteSocket
  recorder(track: MediaStreamTrack): RemoteRecorder
}

/** The time in ms of one piece of audio. */
const SLICE_MS = 250

const browserDeps: RemoteDeps = {
  socket(url) {
    const socket = new WebSocket(url)
    return {
      onOpen: run => socket.addEventListener('open', () => run()),
      onMessage: run => socket.addEventListener('message', event => run(event.data)),
      onClose: run => socket.addEventListener('close', () => run()),
      send: data => socket.send(data),
      close: () => socket.close(),
    }
  },
  recorder(track) {
    const recorder = new MediaRecorder(new MediaStream([track]))
    return {
      mimeType: recorder.mimeType,
      onData: run => recorder.addEventListener('dataavailable', event => run(event.data)),
      start: timeslice => recorder.start(timeslice),
      stop: () => recorder.stop(),
    }
  },
}

/** The text of a frame of the server, or undefined for a frame that is not a text. */
function textOf(data: unknown): TranscriptText | undefined {
  if (typeof data !== 'string') return undefined
  let frame: unknown
  try {
    frame = JSON.parse(data)
  } catch {
    return undefined
  }
  if (typeof frame !== 'object' || frame === null) return undefined
  const { text, final } = frame as { text?: unknown; final?: unknown }
  if (typeof text !== 'string' || text.trim() === '') return undefined
  return { text, final: final === true }
}

/** The hosts of this computer. A browser lets a page use `ws:` to them. */
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]'])

/** The address of the server, or an error. `ws:` sends the microphone in clear text. */
function remoteUrl(config: TranscriptionConfig): string {
  const url = config.options?.['url']
  const address = typeof url === 'string' && URL.canParse(url) ? new URL(url) : undefined
  const safe =
    address?.protocol === 'wss:' ||
    (address?.protocol === 'ws:' && LOCAL_HOSTS.has(address.hostname))
  if (typeof url !== 'string' || !safe) {
    throw new Error(
      'The remote transcriber needs options.url, a wss: address. A ws: address is only for localhost.',
    )
  }
  return url
}

/** The remote engine. `options.url` is the `wss:` address of the server of the host. */
export function remoteTranscriber(
  config: TranscriptionConfig,
  deps: RemoteDeps = browserDeps,
): Transcriber {
  const url = remoteUrl(config)
  let socket: RemoteSocket | undefined
  let recorder: RemoteRecorder | undefined
  // A `MediaRecorder` that did not start throws on `stop`.
  let recording = false
  const stop = () => {
    const open = socket
    const audio = recording ? recorder : undefined
    socket = undefined
    recorder = undefined
    recording = false
    try {
      audio?.stop()
    } finally {
      open?.close()
    }
  }
  return {
    start(track, onText, onEnd) {
      // The recorder is first: if the browser cannot record the track, no socket opens. It
      // records at once, and keeps the audio until the socket opens: a server that answers
      // slowly does not lose the first words.
      const audio = deps.recorder(track)
      const waiting: Blob[] = []
      let opened = false
      audio.onData(data => {
        if (!live()) return
        if (opened) open.send(data)
        else waiting.push(data)
      })
      audio.start(SLICE_MS)
      recording = true
      recorder = audio
      const open = deps.socket(url)
      socket = open
      // A frame after `stop` is of no use: the check is on the socket of this start.
      const live = () => socket === open
      open.onOpen(() => {
        if (!live()) return
        open.send(
          JSON.stringify({ type: 'start', language: config.language, mimeType: audio.mimeType }),
        )
        for (const data of waiting.splice(0)) open.send(data)
        opened = true
      })
      open.onMessage(data => {
        const text = live() ? textOf(data) : undefined
        if (text) onText(text)
      })
      // Without this, the recorder continues to hear the microphone for a server that is gone.
      open.onClose(() => {
        if (!live()) return
        stop()
        onEnd?.()
      })
    },
    stop,
  }
}

registerTranscriber('remote', {
  // The host says in `options.thirdParty` that its server sends the audio to a service.
  audio: config => (config.options?.['thirdParty'] === true ? 'third-party' : 'host'),
  create: config => remoteTranscriber(config),
})
