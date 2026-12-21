// Dictation: the person talks, and a transcriber of the meeting writes the words into a text box.
// Nothing goes to the agent until the person sends the text, so they can fix the words first.
// "Talk" of the setup page (setup-voice.ts) sends after each pause; this does not.
import { tracked } from '@glimmer/tracking'
import { createTranscriber, transcriberAudio } from '@inlay-ts/core'
import type { AudioPlace, Transcriber, TranscriptText, TranscriptionConfig } from '@inlay-ts/core'
import { audioMeter } from './audio-meter.ts'
import type { LevelMeter } from './audio-meter.ts'
import { VOICE_ERRORS } from './setup-voice.ts'
import { DictationMachine, Listen } from './dictation-machine.ts'

/** What the dictation does now. */
export type DictationState = 'off' | 'starting' | 'listening' | 'failed'

export interface DictationOptions {
  /** The engines, in order: the first that starts makes the text, as in the call. */
  transcription: TranscriptionConfig | readonly TranscriptionConfig[]
  /**
   * Opens the microphone with the id of a device, or the default microphone with no id. For
   * example with `getUserMedia({ audio: { deviceId: { exact: id } } })`.
   */
  microphone: (deviceId?: string) => Promise<MediaStream>
  /** Makes the level meter of a stream. Default: `audioMeter`, with the Web Audio API. */
  meter?: ((stream: MediaStream) => LevelMeter | undefined) | undefined
}

/** How often the level is read, in milliseconds. */
const LEVEL_EVERY = 50

const join = (...parts: string[]) =>
  parts
    .map(part => part.trim())
    .filter(part => part !== '')
    .join(' ')

export class Dictation {
  /** The statechart of the dictation (dictation-machine.ts). */
  readonly m = new DictationMachine()
  /** Changes with each transition of the machine, so `state` re-renders. */
  @tracked private changes = 0
  /** The count of transitions. A plain field: the listener writes the tracked one, and reads none. */
  #transitions = 0
  /** The words of this run: the final text and the text that can still change. */
  @tracked text = ''
  /** Where the engine sends the audio, so the page can tell the person. */
  @tracked audio: AudioPlace | undefined
  /** Why the dictation failed, or empty. */
  @tracked error = ''
  /** How loud the microphone is now, from 0 to 1. 0 when it does not listen. */
  @tracked level = 0

  readonly #options: DictationOptions
  readonly #configs: readonly TranscriptionConfig[]
  #stream: MediaStream | undefined
  #engine: Transcriber | undefined
  #said = ''
  #meter: LevelMeter | undefined
  #levelTimer: ReturnType<typeof setInterval> | undefined
  /** Each start has a new run, so the work of an old run stops. */
  #run = 0

  constructor(options: DictationOptions) {
    this.#options = options
    this.#configs = Array.isArray(options.transcription)
      ? options.transcription
      : [options.transcription as TranscriptionConfig]
    this.m.start()
    this.m.subscribe(() => (this.changes = ++this.#transitions))
  }

  /** What the dictation does now. */
  get state(): DictationState {
    void this.changes
    if (this.m.matches(Listen.Starting)) return 'starting'
    if (this.m.matches(Listen.Listening)) return 'listening'
    if (this.m.matches(Listen.Failed)) return 'failed'
    return 'off'
  }

  get on(): boolean {
    return this.state === 'starting' || this.state === 'listening'
  }

  /** Starts to listen, with the microphone `deviceId`, or the default microphone. */
  async start(deviceId?: string): Promise<void> {
    this.stop()
    const run = ++this.#run
    this.text = ''
    this.#said = ''
    this.error = ''
    this.m.begin()
    let stream: MediaStream
    try {
      stream = await this.#options.microphone(deviceId)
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
    // An engine started (on a failure, stop() cleared it): read the level.
    if (this.#engine) this.#startMeter(stream)
  }

  #startMeter(stream: MediaStream) {
    try {
      this.#meter = (this.#options.meter ?? audioMeter)(stream)
    } catch {
      // No meter: the level stays at 0, and the dictation still works.
      this.#meter = undefined
    }
    const meter = this.#meter
    if (!meter) return
    this.#levelTimer = setInterval(() => {
      this.level = meter.read()
    }, LEVEL_EVERY)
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
      this.m.engineStarted()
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
    this.#release()
    this.error = error
    this.m.failed()
  }

  /** Stops the engine and the microphone. `text` keeps the words. */
  stop(): void {
    this.#release()
    if (this.m.can.end) this.m.end()
  }

  #release(): void {
    this.#run += 1
    clearInterval(this.#levelTimer)
    this.#levelTimer = undefined
    this.#meter?.stop()
    this.#meter = undefined
    this.level = 0
    this.#stopEngine()
    for (const track of this.#stream?.getTracks() ?? []) track.stop()
    this.#stream = undefined
    this.audio = undefined
  }
}
