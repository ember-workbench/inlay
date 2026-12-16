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
  const socket = {
    closed: false,
    onOpen: (run: () => void) => void (opened = run),
    onMessage: (run: (data: unknown) => void) => void (received = run),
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

  it('does not stop a recorder that did not start', () => {
    const { socket, recorder, deps } = fakes()
    const transcriber = remoteTranscriber(
      { engine: 'remote', options: { url: 'wss://host/stt' } },
      deps,
    )
    transcriber.start(track, () => {})
    transcriber.stop()
    expect(recorder.state).toBe('idle')
    expect(socket.closed).toBe(true)
    socket.open()
    expect(recorder.state).toBe('idle')
  })

  it('needs a ws or wss address', () => {
    expect(() => remoteTranscriber({ engine: 'remote' })).toThrow(/url/)
    expect(() =>
      remoteTranscriber({ engine: 'remote', options: { url: 'https://host/stt' } }),
    ).toThrow(/url/)
  })

  it('says the language and the audio type first, then sends each piece of audio', () => {
    const { sent, socket, recorder, urls, deps } = fakes()
    const config = { engine: 'remote', language: 'en-US', options: { url: 'wss://host/stt' } }
    remoteTranscriber(config, deps).start(track, () => {})
    expect(urls).toEqual(['wss://host/stt'])
    expect(recorder.state).toBe('idle')
    socket.open()
    expect(recorder.state).toBe('recording')
    recorder.chunk('audio-1')
    expect(sent).toEqual([
      JSON.stringify({ type: 'start', language: 'en-US', mimeType: 'audio/webm;codecs=opus' }),
      'audio-1',
    ])
  })

  it('gives each text of the server, and ignores a message that is not a text', () => {
    const { socket, deps } = fakes()
    const texts: TranscriptText[] = []
    remoteTranscriber({ engine: 'remote', options: { url: 'ws://host/stt' } }, deps).start(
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
