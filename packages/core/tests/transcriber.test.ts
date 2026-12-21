import { describe, expect, it } from 'vitest'
import {
  createTranscriber,
  registerTranscriber,
  remoteTranscriber,
  transcriberAudio,
  TRANSCRIBERS,
} from '../src/index.ts'
import type { RemoteRecorder, RemoteSocket, TranscriptText } from '../src/index.ts'

/** An adapter that does nothing, with the audio at `audio`. */
function register(id: string, audio: 'device' | 'host' | 'third-party') {
  const seen: unknown[] = []
  const stop = registerTranscriber(id, {
    audio,
    create: config => {
      seen.push(config)
      return { start() {}, stop() {} }
    },
  })
  return { seen, stop }
}

describe('the registry of transcribers', () => {
  it('makes the transcriber that the configuration names, and gives it the configuration', () => {
    const { seen, stop } = register('test-device', 'device')
    const config = { engine: 'test-device', language: 'fr-CA', options: { model: 'small' } }
    expect(createTranscriber(config)).toBeDefined()
    expect(seen).toEqual([config])
    expect(transcriberAudio(config)).toBe('device')
    stop()
    expect(() => createTranscriber(config)).toThrow(/test-device/)
  })

  it('names the registered engines in the error for an unknown engine', () => {
    expect(() => createTranscriber({ engine: 'nothing' })).toThrow(/remote/)
  })

  it('refuses a second adapter with the same id', () => {
    const { stop } = register('test-twice', 'device')
    expect(() => register('test-twice', 'host')).toThrow(/test-twice/)
    stop()
  })

  it('starts an engine that sends audio to a third party only with allowThirdParty', () => {
    const { stop } = register('test-cloud', 'third-party')
    expect(() => createTranscriber({ engine: 'test-cloud' })).toThrow(/allowThirdParty/)
    expect(createTranscriber({ engine: 'test-cloud', allowThirdParty: true })).toBeDefined()
    stop()
  })

  it('has the remote engine from the start, with the audio at the host', () => {
    expect(TRANSCRIBERS()).toContain('remote')
    expect(transcriberAudio({ engine: 'remote', options: { url: 'wss://host/stt' } })).toBe('host')
  })

  it('counts a remote engine as a third party when the host says that it sends the audio on', () => {
    const config = { engine: 'remote', options: { url: 'wss://host/stt', thirdParty: true } }
    expect(transcriberAudio(config)).toBe('third-party')
    expect(() => createTranscriber(config)).toThrow(/allowThirdParty/)
  })
})

/** A socket and a recorder in memory, as the browser gives them. */
function fakes() {
  const sent: unknown[] = []
  let opened: (() => void) | undefined
  let received: ((data: unknown) => void) | undefined
  let recorded: ((data: Blob) => void) | undefined
  let ended: (() => void) | undefined
  const socket = {
    closed: false,
    onOpen: (run: () => void) => void (opened = run),
    onMessage: (run: (data: unknown) => void) => void (received = run),
    onClose: (run: () => void) => void (ended = run),
    drop: () => ended?.(),
    send: (data: unknown) => void sent.push(data),
    close() {
      this.closed = true
    },
    open: () => opened?.(),
    message: (data: unknown) => received?.(data),
  } satisfies RemoteSocket & Record<string, unknown>
  const recorder = {
    state: 'idle',
    mimeType: 'audio/webm;codecs=opus',
    onData: (run: (data: Blob) => void) => void (recorded = run),
    start() {
      this.state = 'recording'
    },
    stop() {
      this.state = 'stopped'
    },
    chunk: (data: unknown) => recorded?.(data as Blob),
  } satisfies RemoteRecorder & Record<string, unknown>
  const urls: string[] = []
  const deps = {
    socket: (url: string) => (urls.push(url), socket),
    recorder: () => recorder,
  }
  return { sent, socket, recorder, urls, deps }
}

describe('the remote transcriber', () => {
  const track = {} as MediaStreamTrack

  it('stops the recorder when the engine stops before the socket opens, and sends nothing', () => {
    const { sent, socket, recorder, deps } = fakes()
    const transcriber = remoteTranscriber(
      { engine: 'remote', options: { url: 'wss://host/stt' } },
      deps,
    )
    transcriber.start(track, () => {})
    recorder.chunk('audio-0')
    transcriber.stop()
    expect(recorder.state).toBe('stopped')
    expect(socket.closed).toBe(true)
    socket.open()
    expect(sent).toEqual([])
  })

  it('needs a wss address, or a ws address of this computer', () => {
    const made = (url?: string) => () =>
      remoteTranscriber({ engine: 'remote', options: { url } }, fakes().deps)
    expect(made()).toThrow(/url/)
    expect(made('https://host/stt')).toThrow(/url/)
    expect(made('not an address')).toThrow(/url/)
    // An address with no encryption sends the microphone in clear text.
    expect(made('ws://host/stt')).toThrow(/wss/)
    expect(made('ws://localhost:8080/stt')).not.toThrow()
    expect(made('ws://127.0.0.1:8080/stt')).not.toThrow()
    expect(made('wss://host/stt')).not.toThrow()
  })

  it('stops the recorder and says the end when the server closes the socket', () => {
    const { socket, recorder, deps } = fakes()
    let ends = 0
    const transcriber = remoteTranscriber(
      { engine: 'remote', options: { url: 'wss://host/stt' } },
      deps,
    )
    transcriber.start(
      track,
      () => {},
      () => ends++,
    )
    socket.open()
    socket.drop()
    expect(recorder.state).toBe('stopped')
    expect(ends).toBe(1)
    // A close after `stop` is the close of the engine itself.
    transcriber.start(
      track,
      () => {},
      () => ends++,
    )
    transcriber.stop()
    socket.drop()
    expect(ends).toBe(1)
  })

  it('opens no socket when the browser cannot record the track', () => {
    const { urls, deps } = fakes()
    const transcriber = remoteTranscriber(
      { engine: 'remote', options: { url: 'wss://host/stt' } },
      {
        ...deps,
        recorder: () => {
          throw new Error('no recorder')
        },
      },
    )
    expect(() => transcriber.start(track, () => {})).toThrow(/no recorder/)
    expect(urls).toEqual([])
  })

  it('says the language and the audio type first, then sends each piece of audio', () => {
    const { sent, socket, recorder, urls, deps } = fakes()
    const config = { engine: 'remote', language: 'en-US', options: { url: 'wss://host/stt' } }
    remoteTranscriber(config, deps).start(track, () => {})
    expect(urls).toEqual(['wss://host/stt'])
    // The recorder starts at once: the words before the socket opens are not lost.
    expect(recorder.state).toBe('recording')
    recorder.chunk('audio-0')
    recorder.chunk('audio-1')
    expect(sent).toEqual([])
    socket.open()
    recorder.chunk('audio-2')
    expect(sent).toEqual([
      JSON.stringify({ type: 'start', language: 'en-US', mimeType: 'audio/webm;codecs=opus' }),
      'audio-0',
      'audio-1',
      'audio-2',
    ])
  })

  it('gives each text of the server, and ignores a message that is not a text', () => {
    const { socket, deps } = fakes()
    const texts: TranscriptText[] = []
    remoteTranscriber({ engine: 'remote', options: { url: 'wss://host/stt' } }, deps).start(
      track,
      text => texts.push(text),
    )
    socket.open()
    socket.message(JSON.stringify({ text: 'Hel', final: false }))
    socket.message(JSON.stringify({ text: 'Hello', final: true }))
    socket.message('not json')
    socket.message(JSON.stringify({ text: 5, final: true }))
    socket.message(JSON.stringify({ text: '  ' }))
    expect(texts).toEqual([
      { text: 'Hel', final: false },
      { text: 'Hello', final: true },
    ])
  })

  it('stops the recorder and closes the socket, and gives no text after that', () => {
    const { sent, socket, recorder, deps } = fakes()
    const texts: TranscriptText[] = []
    const transcriber = remoteTranscriber(
      { engine: 'remote', options: { url: 'wss://host/stt' } },
      deps,
    )
    transcriber.start(track, text => texts.push(text))
    socket.open()
    transcriber.stop()
    expect(recorder.state).toBe('stopped')
    expect(socket.closed).toBe(true)
    recorder.chunk('late')
    socket.message(JSON.stringify({ text: 'Late', final: true }))
    expect(sent).toHaveLength(1)
    expect(texts).toEqual([])
  })
})
