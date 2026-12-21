// Talk to the setup agent (ADR 0012). The person talks; a transcriber of the meeting makes the
// text; after a pause the text goes to the agent as one message, the same as a typed message.
// The page can read the reply aloud with the speech of the browser.
//
// The turns are strict: while the agent works or speaks, the microphone is off and the engine
// stops. A new engine starts when the page listens again, so a late transcript of the reply (a
// server reads one sentence at a time) never goes back to the agent. The person skips the rest
// of a reply with a button.
import { tracked } from '@glimmer/tracking'
import { createTranscriber, transcriberAudio } from '@inlay-ts/core'
import type { AudioPlace, Transcriber, TranscriptText, TranscriptionConfig } from '@inlay-ts/core'
import { audioMeter } from './audio-meter.ts'
import type { LevelMeter } from './audio-meter.ts'

/** What the voice does now. */
export type VoiceState = 'off' | 'starting' | 'listening' | 'working' | 'speaking' | 'failed'

/** Reads a reply aloud. `speak` ends when the reading ends, or after `cancel`. */
export interface SetupSpeaker {
  speak(text: string): Promise<void>
  cancel(): void
  /** How loud the voice is now, from 0 to 1, for the bars of the page. */
  level?(): number
  /** Reads a reply while it grows: the page reads each sentence as the agent writes it. */
  open?(): SpeechStream
}

/** A reply that grows, as `SetupSpeaker.open` reads it. */
export interface SpeechStream {
  /** All the text of the reply so far. */
  update(text: string): void
  /** The reply has no more text. */
  close(): void
  /** Ends when the reading ends, or after `cancel` of the speaker. */
  readonly done: Promise<void>
}

export interface SetupVoiceOptions {
  /** The engines, in order: the first that starts makes the text, as in the call. */
  transcription: TranscriptionConfig | readonly TranscriptionConfig[]
  /** Opens the microphone with the id of a device, or the default microphone with no id. */
  microphone: (deviceId?: string) => Promise<MediaStream>
  /** Makes the level meter of a stream. Default: `audioMeter`, with the Web Audio API. */
  meter?: ((stream: MediaStream) => LevelMeter | undefined) | undefined
  /**
   * Sends what the person said to the agent, and gives the reply to read aloud. `onReply` gets
   * all the text of the reply so far while the agent writes it, so the page reads it sooner.
   */
  send: (text: string, onReply?: (text: string) => void) => Promise<string>
  /** Reads the replies aloud. Without it, the page shows the replies only. */
  speaker?: SetupSpeaker | undefined
  /**
   * The silence in ms after which the page sends what the person said. Default 400 for the
   * transcript server of the site, which sends a final text only after 0.7 s of silence, and
   * 800 for the other engines.
   */
  pauseMs?: number | undefined
}

export const VOICE_ERRORS = {
  microphone: 'The page cannot use your microphone. Allow it in the browser, or type instead.',
  engine: 'Talking does not work in this browser. Type instead.',
  deaf: 'Your browser did not hear you, so this site hears you now. Say it again.',
} as const

/** How often the level is read, in milliseconds. */
const LEVEL_EVERY = 50
/** The level of speech: the meter reads more than this while the person talks. */
const SPEECH_LEVEL = 0.15
/**
 * The time of speech in ms after which the page stops waiting for words of the speech
 * recognition of the browser. Some browsers start it and then hear nothing, with no error.
 */
const DEAF_MS = 2000

const join = (...parts: string[]) =>
  parts
    .map(part => part.trim())
    .filter(part => part !== '')
    .join(' ')

export class SetupVoice {
  @tracked state: VoiceState = 'off'
  /** The words of the person since the last message: final text and the text that can change. */
  @tracked hearing = ''
  @tracked muted = false
  @tracked readAloud = true
  /** Where the engine sends the audio, so the page can tell the person. */
  @tracked audio: AudioPlace | undefined
  /** Why the voice failed, or empty. */
  @tracked error = ''
  /** How loud it is now, from 0 to 1: the person while it listens, the agent while it speaks. */
  @tracked level = 0
  /** A short note for the person after a change of engine, or empty. */
  @tracked notice = ''
  /** The chosen microphone, or undefined for the default one. */
  @tracked microphoneId: string | undefined

  readonly #options: SetupVoiceOptions
  readonly #configs: readonly TranscriptionConfig[]
  #stream: MediaStream | undefined
  #track: MediaStreamTrack | undefined
  #engine: Transcriber | undefined
  #at = 0
  #meter: LevelMeter | undefined
  #levels: ReturnType<typeof setInterval> | undefined
  #speaker: SetupSpeaker | undefined
  /** The person skipped the reading of this reply. */
  #skipped = false
  /** The agent still writes the reply. */
  #answering = false
  /** The time in ms that the microphone heard speech and the engine gave no word. */
  #quiet = 0
  #said = ''
  #pause: ReturnType<typeof setTimeout> | undefined
  /** Each start has a new run, so the work of an old run stops. */
  #run = 0

  constructor(options: SetupVoiceOptions) {
    this.#options = options
    this.#configs = Array.isArray(options.transcription)
      ? options.transcription
      : [options.transcription as TranscriptionConfig]
    this.#speaker = options.speaker
  }

  get on(): boolean {
    return this.state !== 'off' && this.state !== 'failed'
  }

  get canSpeak(): boolean {
    return this.#speaker !== undefined
  }

  async start(deviceId: string | undefined = this.microphoneId): Promise<void> {
    this.stop()
    this.microphoneId = deviceId
    const run = ++this.#run
    this.error = ''
    this.state = 'starting'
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
    this.#track = track
    track.enabled = !this.muted
    this.#meter = (this.#options.meter ?? audioMeter)(stream)
    this.#levels = setInterval(() => {
      this.level = this.#readLevel()
      this.#watchBrowser()
    }, LEVEL_EVERY)
    this.#startEngine(track, 0, run)
  }

  /** Another microphone. While the voice is on, it starts again with the new one. */
  async chooseMicrophone(deviceId: string): Promise<void> {
    this.microphoneId = deviceId
    if (this.on) await this.start(deviceId)
  }

  /** Another voice for the next replies. */
  setSpeaker(speaker: SetupSpeaker | undefined): void {
    if (this.state === 'speaking') this.#speaker?.cancel()
    this.#speaker = speaker
  }

  /** The browser hears nothing while the person talks: the next engine hears the microphone. */
  #watchBrowser() {
    const track = this.#track
    const browser = this.#configs[this.#at]?.engine === 'browser'
    if (!track || !browser || !this.#engine || this.state !== 'listening' || this.muted) return
    if (this.level > SPEECH_LEVEL) this.#quiet += LEVEL_EVERY
    if (this.#quiet < DEAF_MS) return
    this.notice = VOICE_ERRORS.deaf
    this.#stopEngine()
    this.#startEngine(track, this.#at + 1, this.#run)
  }

  #readLevel(): number {
    if (this.state === 'speaking') return this.#speaker?.level?.() ?? 0
    if (this.state !== 'listening' || this.muted) return 0
    return this.#meter?.read() ?? 0
  }

  #startEngine(track: MediaStreamTrack, at: number, run: number): void {
    const config = this.#configs[at]
    if (!config) return this.#fail(VOICE_ERRORS.engine)
    // The speech recognition of the browser hears only the default microphone: with an other
    // microphone, the next engine hears the chosen one.
    const chosen = this.microphoneId !== undefined && this.microphoneId !== 'default'
    if (chosen && config.engine === 'browser') return this.#startEngine(track, at + 1, run)
    const next = () => {
      if (run !== this.#run) return
      this.#stopEngine()
      this.#startEngine(track, at + 1, run)
    }
    this.#at = at
    this.#quiet = 0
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
    if (this.state !== 'listening' || this.muted) return
    this.#quiet = 0
    this.notice = ''
    const text = heard.text.trim()
    if (heard.final) this.#said = join(this.#said, text)
    this.hearing = heard.final ? this.#said : join(this.#said, text)
    clearTimeout(this.#pause)
    if (this.#said !== '')
      this.#pause = setTimeout(
        () => void this.#send(),
        this.#options.pauseMs ?? (this.audio === 'host' ? 400 : 800),
      )
  }

  async #send() {
    const text = this.#said
    const run = this.#run
    this.#said = ''
    this.hearing = ''
    if (text === '' || this.state !== 'listening') return
    this.#pauseMicrophone()
    this.state = 'working'
    // A timing mark, so a measure of the live page can see each step.
    globalThis.performance?.mark?.('inlay-voice-sent')
    const speaker = this.#speaker
    this.#skipped = false
    this.#answering = true
    let stream: SpeechStream | undefined
    const onReply = (text: string) => {
      if (run !== this.#run || this.#skipped || !this.readAloud || !speaker?.open) return
      if (!stream) {
        if (text.trim() === '') return
        stream = speaker.open()
        this.state = 'speaking'
      }
      stream.update(text)
    }
    let reply: string
    try {
      reply = await this.#options.send(text, onReply)
    } catch (error) {
      if (run === this.#run) {
        if (stream) speaker?.cancel()
        this.#listenAgain(run)
      }
      throw error
    } finally {
      this.#answering = false
    }
    if (run !== this.#run) return
    if (stream) {
      if (!this.#skipped) {
        stream.update(reply)
        stream.close()
      }
      await stream.done
      if (run === this.#run) this.#listenAgain(run)
      return
    }
    if (this.#skipped || !speaker || !this.readAloud || reply.trim() === '')
      return this.#listenAgain(run)
    this.state = 'speaking'
    try {
      await speaker.speak(reply)
    } finally {
      if (run === this.#run) this.#listenAgain(run)
    }
  }

  /** The microphone is off and the engine stops, so the voice of the agent is not heard. */
  #pauseMicrophone() {
    clearTimeout(this.#pause)
    this.#stopEngine()
    if (this.#track) this.#track.enabled = false
  }

  /** The microphone is on again, with a new engine: nothing of the old turn comes back. */
  #listenAgain(run: number) {
    if (this.state !== 'working' && this.state !== 'speaking') return
    const track = this.#track
    if (!track) return
    track.enabled = !this.muted
    if (this.muted) this.state = 'listening'
    else this.#startEngine(track, this.#at, run)
  }

  /** Stops the reading of the reply. The page listens again. */
  skip(): void {
    if (this.state !== 'speaking') return
    this.#skipped = true
    this.#speaker?.cancel()
    // The agent can still write: the page waits for it with the microphone off.
    if (this.#answering) this.state = 'working'
  }

  setMuted(muted: boolean): void {
    this.muted = muted
    // While the agent works or speaks, the microphone stays off: it comes on after the reply.
    const paused = this.state === 'working' || this.state === 'speaking'
    if (this.#track && !paused) this.#track.enabled = !muted
    // The engine stops too: the speech recognition of the browser hears the microphone on its
    // own, so a track that is off does not mute it.
    if (paused || this.state !== 'listening' || !this.#track) return
    if (muted) this.#stopEngine()
    else if (!this.#engine) this.#startEngine(this.#track, this.#at, this.#run)
    if (muted) {
      clearTimeout(this.#pause)
      this.#said = ''
      this.hearing = ''
    }
  }

  setReadAloud(on: boolean): void {
    this.readAloud = on
    if (!on) this.skip()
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

  /** Ends the voice: the engine, the microphone and the reading stop. */
  stop(): void {
    this.#run += 1
    clearTimeout(this.#pause)
    this.#stopEngine()
    clearInterval(this.#levels)
    this.#meter?.stop()
    this.#meter = undefined
    this.level = 0
    for (const track of this.#stream?.getTracks() ?? []) track.stop()
    this.#stream = undefined
    this.#track = undefined
    if (this.state === 'speaking') this.#speaker?.cancel()
    this.#said = ''
    this.hearing = ''
    this.audio = undefined
    this.state = 'off'
  }
}
