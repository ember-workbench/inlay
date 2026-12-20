// Dictation: the person talks, and a transcriber of the meeting writes the words into a text box.
// Nothing goes to the agent until the person sends the text, so they can fix the words first.
// "Talk" of the setup page (setup-voice.ts) sends after each pause; this does not.
import { tracked } from '@glimmer/tracking'
import { createTranscriber, transcriberAudio } from '@inlay-ts/core'
import type { AudioPlace, Transcriber, TranscriptText, TranscriptionConfig } from '@inlay-ts/core'
import { VOICE_ERRORS } from './setup-voice.ts'

/** What the dictation does now. */
export type DictationState = 'off' | 'starting' | 'listening' | 'failed'

export interface DictationOptions {
  /** The engines, in order: the first that starts makes the text, as in the call. */
  transcription: TranscriptionConfig | readonly TranscriptionConfig[]
  /** Opens the microphone, for example with `getUserMedia({ audio: true })`. */
  microphone: () => Promise<MediaStream>
}

const join = (...parts: string[]) =>
  parts
    .map(part => part.trim())
    .filter(part => part !== '')
    .join(' ')

export class Dictation {
  @tracked state: DictationState = 'off'
  /** The words of this run: the final text and the text that can still change. */
  @tracked text = ''
  /** Where the engine sends the audio, so the page can tell the person. */
  @tracked audio: AudioPlace | undefined
  /** Why the dictation failed, or empty. */
  @tracked error = ''

  readonly #options: DictationOptions
  readonly #configs: readonly TranscriptionConfig[]
  #stream: MediaStream | undefined
  #engine: Transcriber | undefined
  #said = ''
  /** Each start has a new run, so the work of an old run stops. */
  #run = 0

  constructor(options: DictationOptions) {
    this.#options = options
    this.#configs = Array.isArray(options.transcription)
      ? options.transcription
      : [options.transcription as TranscriptionConfig]
  }

  get on(): boolean {
    return this.state === 'starting' || this.state === 'listening'
  }

  async start(): Promise<void> {
    this.stop()
    const run = ++this.#run
    this.text = ''
    this.#said = ''
    this.error = ''
    this.state = 'starting'
    let stream: MediaStream
    try {
      stream = await this.#options.microphone()
    } catch {
      if (run === this.#run) this.#fail(VOICE_ERRORS.microphone)
      return
    }
    if (run !== this.#run) {
      for (const track of stream.getTracks()) track.stop()
      return
    }
    this.#stream = stream
    const track = stream.getAudioTracks()[0]
    if (!track) return this.#fail(VOICE_ERRORS.microphone)
    this.#startEngine(track, 0, run)
  }

  #startEngine(track: MediaStreamTrack, at: number, run: number) {
    const config = this.#configs[at]
    if (!config) return this.#fail(VOICE_ERRORS.engine)
    const next = () => {
      if (run !== this.#run) return
      this.#stopEngine()
      this.#startEngine(track, at + 1, run)
    }
    try {
      const engine = createTranscriber(config)
      this.#engine = engine
      engine.start(
        track,
        text => {
          if (this.#engine === engine) this.#heard(text)
        },
        () => {
          if (this.#engine === engine) next()
        },
      )
      this.audio = transcriberAudio(config)
      this.state = 'listening'
    } catch {
      // An unknown engine, the privacy guard, or a browser with no engine.
      next()
    }
  }

  #heard(heard: TranscriptText) {
    if (this.state !== 'listening') return
    const text = heard.text.trim()
    if (heard.final) this.#said = join(this.#said, text)
    this.text = heard.final ? this.#said : join(this.#said, text)
  }

  #stopEngine() {
    const engine = this.#engine
    this.#engine = undefined
    engine?.stop()
  }

  #fail(error: string) {
    this.stop()
    this.error = error
    this.state = 'failed'
  }

  /** Stops the engine and the microphone. `text` keeps the words. */
  stop(): void {
    this.#run += 1
    this.#stopEngine()
    for (const track of this.#stream?.getTracks() ?? []) track.stop()
    this.#stream = undefined
    this.audio = undefined
    this.state = 'off'
  }
}
