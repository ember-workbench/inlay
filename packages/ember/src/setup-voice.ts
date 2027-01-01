// Talk to the setup agent (ADR 0012). The person talks; a transcriber of the meeting makes the
// text; after a pause the text goes to the agent as one message, the same as a typed message.
// The page can read the reply aloud with the speech of the browser.
//
// `SetupMachine` decides each step (setup-machine.ts): this class does the work of each emit of
// the machine, and sends it each result of the browser, the engine, the agent and the speaker.
//
// The turns are strict: while the agent works or speaks, the microphone is off and the engine
// stops. A new engine starts when the page listens again, so a late transcript of the reply (a
// server reads one sentence at a time) never goes back to the agent. The person skips the rest
// of a reply with a button. Mute mutes the whole conversation: the microphone and the voice of
// the agent.
import { tracked } from '@glimmer/tracking'
import { createTranscriber, transcriberAudio } from '@inlay-ts/core'
import type { AudioPlace, Transcriber, TranscriptText, TranscriptionConfig } from '@inlay-ts/core'
import { audioMeter } from './audio-meter.ts'
import type { LevelMeter } from './audio-meter.ts'
import { Agent, Mic, ReadAloud, Reading, SetupMachine, Voice } from './setup-machine.ts'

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
  /** Loads the short words of `acknowledge` ahead, so they play at once. */
  prepare?(): void
  /** Says a short word at once ("Okay"), so the person hears that the page heard them. */
  acknowledge?(): void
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
  /** The machine of the setup page. Default: a machine of this voice only. */
  machine?: SetupMachine | undefined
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
  /** The statechart of the setup page. It decides; this class does the work. */
  readonly m: SetupMachine
  /** Where the engine sends the audio, so the page can tell the person. */
  @tracked audio: AudioPlace | undefined
  /** Why the voice failed, or empty. */
  @tracked error = ''
  /** How loud it is now, from 0 to 1: the person while it listens, the agent while it speaks. */
  @tracked level = 0
  /** A short note for the person after a change of engine, or empty. */
  @tracked notice = ''
  /** Changes with each transition of the machine, so the getters re-render. */
  @tracked private changes = 0

  readonly #options: SetupVoiceOptions
  readonly #configs: readonly TranscriptionConfig[]
  #stream: MediaStream | undefined
  #track: MediaStreamTrack | undefined
  #engine: Transcriber | undefined
  #at = 0
  #meter: LevelMeter | undefined
  #levels: ReturnType<typeof setInterval> | undefined
  #speaker: SetupSpeaker | undefined
  /** The reading of the reply now, while the agent writes it. */
  #reading: SpeechStream | undefined
  /** The time in ms that the microphone heard speech and the engine gave no word. */
  #quiet = 0
  #said = ''
  #pause: ReturnType<typeof setTimeout> | undefined
  /** Each start has a new run, so the work of an old run stops. */
  #run = 0
  /** The machine asked for the voice of this reply. */
  #speaks = false
  /** The microphone that opens now. `start` waits for it. */
  #opening: Promise<void> | undefined

  constructor(options: SetupVoiceOptions) {
    this.#options = options
    this.#configs = Array.isArray(options.transcription)
      ? options.transcription
      : [options.transcription as TranscriptionConfig]
    this.#speaker = options.speaker
    const m = (this.m = options.machine ?? new SetupMachine())
    m.on(m.askMicrophone, () => (this.#opening = this.#openMicrophone(this.#run)))
    m.on(m.startEngine, () => this.#listen())
    m.on(m.stopEngine, () => this.#pauseMicrophone())
    m.on(m.switchEngine, () => this.#nextEngine())
    m.on(m.muteTrack, () => this.#muteTrack())
    m.on(m.unmuteTrack, () => this.#unmuteTrack())
    m.on(m.switchMicrophone, () => (this.#opening = this.#switchMicrophone()))
    m.on(m.releaseMicrophone, () => this.#release())
    m.on(m.askAgent, ({ text }) => void this.#ask(String(text), this.#run))
    m.on(m.acknowledge, () => this.#speaker?.acknowledge?.())
    m.on(m.speak, () => this.#openReading())
    m.on(m.cancelSpeech, () => this.#cancelSpeech())
    if (m.status === 'idle') m.start()
    m.subscribe(() => this.changes++)
  }

  /** What the voice does now. */
  get state(): VoiceState {
    void this.changes
    const m = this.m
    if (m.matches(Voice.Off)) return 'off'
    if (m.matches(Voice.Failed)) return 'failed'
    if (m.matches(Voice.Starting)) return 'starting'
    if (m.matches(Reading.Speaking)) return 'speaking'
    if (m.matches(Voice.Waiting)) return 'working'
    return 'listening'
  }

  /** The words of the person since the last message: final text and the text that can change. */
  get hearing(): string {
    void this.changes
    return this.m.hearing
  }

  get muted(): boolean {
    void this.changes
    return this.m.matches(Mic.Muted)
  }

  get readAloud(): boolean {
    void this.changes
    return this.m.matches(ReadAloud.On)
  }

  /** The chosen microphone, or undefined for the default one. */
  get microphoneId(): string | undefined {
    void this.changes
    return this.m.microphoneId
  }

  get on(): boolean {
    return this.state !== 'off' && this.state !== 'failed'
  }

  get canSpeak(): boolean {
    return this.#speaker !== undefined
  }

  async start(deviceId: string | undefined = this.microphoneId): Promise<void> {
    if (this.on) this.stop()
    this.m.microphoneId = deviceId
    this.error = ''
    this.#run += 1
    this.#opening = undefined
    this.#speaker?.prepare?.()
    this.m.talk()
    await this.#opening
  }

  /** Another microphone. While the voice listens, it moves to the new one. */
  async chooseMicrophone(deviceId: string): Promise<void> {
    if (!this.m.can.chooseMicrophone) {
      this.m.microphoneId = deviceId
      return
    }
    this.m.chooseMicrophone(deviceId)
    await this.#opening
  }

  /** Another voice for the next replies. */
  setSpeaker(speaker: SetupSpeaker | undefined): void {
    if (this.m.matches(Reading.Speaking)) this.#speaker?.cancel()
    this.#speaker = speaker
    if (this.on) speaker?.prepare?.()
  }

  /** Stops the reading of the reply. The page listens again after the reply. */
  skip(): void {
    if (this.m.can.skip) this.m.skip()
  }

  setMuted(muted: boolean): void {
    if (muted && this.m.can.mute) this.m.mute()
    if (!muted && this.m.can.unmute) this.m.unmute()
  }

  setReadAloud(on: boolean): void {
    if (on && this.m.can.readAloudOn) this.m.readAloudOn()
    if (!on && this.m.can.readAloudOff) this.m.readAloudOff()
  }

  /** Ends the voice: the engine, the microphone and the reading stop. */
  stop(): void {
    if (this.m.can.hangUp) this.m.hangUp()
    else this.#release()
  }

  // ------------------------------------------------------------------ the microphone

  async #openMicrophone(run: number): Promise<void> {
    let stream: MediaStream
    try {
      stream = await this.#options.microphone(this.m.microphoneId)
    } catch {
      if (run === this.#run) this.#fail(VOICE_ERRORS.microphone, () => this.m.microphoneBlocked())
      return
    }
    if (run !== this.#run || !this.m.matches(Voice.Starting)) {
      for (const track of stream.getTracks()) track.stop()
      return
    }
    if (this.#take(stream)) this.m.microphoneReady()
    else this.#fail(VOICE_ERRORS.microphone, () => this.m.microphoneBlocked())
  }

  /** Uses the microphone of `stream`. False for a stream with no sound. */
  #take(stream: MediaStream): boolean {
    this.#stream = stream
    const track = stream.getAudioTracks()[0]
    if (!track) return false
    this.#track = track
    track.enabled = this.m.live
    this.#meter = this.#newMeter(stream)
    this.#levels = setInterval(() => {
      this.level = this.#readLevel()
      this.#watchBrowser()
    }, LEVEL_EVERY)
    this.#at = 0
    return true
  }

  #newMeter(stream: MediaStream): LevelMeter | undefined {
    try {
      return (this.#options.meter ?? audioMeter)(stream)
    } catch {
      // No meter: the level stays at 0, and the voice still works.
      return undefined
    }
  }

  /** Opens the chosen microphone, and moves the meter and the engine to it. */
  async #switchMicrophone(): Promise<void> {
    this.#release()
    const run = ++this.#run
    let stream: MediaStream
    try {
      stream = await this.#options.microphone(this.m.microphoneId)
    } catch {
      if (run === this.#run) this.#fail(VOICE_ERRORS.microphone, () => this.m.engineFailed())
      return
    }
    if (run !== this.#run) {
      for (const track of stream.getTracks()) track.stop()
      return
    }
    if (!this.#take(stream)) return this.#fail(VOICE_ERRORS.microphone, () => this.m.engineFailed())
    if (this.m.live) this.#listen()
  }

  #muteTrack() {
    if (this.#track) this.#track.enabled = false
    clearTimeout(this.#pause)
    this.#said = ''
  }

  #unmuteTrack() {
    // While the agent has the turn, the microphone stays off: it comes on after the reply.
    if (this.#track && !this.m.matches(Voice.Waiting)) this.#track.enabled = true
  }

  /** The microphone is off and the engine stops, so the voice of the agent is not heard. */
  #pauseMicrophone() {
    clearTimeout(this.#pause)
    this.#said = ''
    this.#stopEngine()
    if (this.#track) this.#track.enabled = false
  }

  /** Stops the engine, the microphone, the meter and the reading. */
  #release() {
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
    this.#said = ''
    this.audio = undefined
  }

  #fail(error: string, send: () => void) {
    this.#release()
    this.error = error
    send()
  }

  #readLevel(): number {
    if (this.m.matches(Reading.Speaking)) return this.#speaker?.level?.() ?? 0
    if (this.state !== 'listening' || this.muted) return 0
    return this.#meter?.read() ?? 0
  }

  // ------------------------------------------------------------------ the engine

  /** The microphone is on again, with a new engine: nothing of the old turn comes back. */
  #listen() {
    const track = this.#track
    if (!track) return
    track.enabled = true
    this.#startEngine(track, this.#at, this.#run)
  }

  /** The browser hears nothing while the person talks: the machine changes the engine. */
  #watchBrowser() {
    const browser = this.#configs[this.#at]?.engine === 'browser'
    if (!this.#track || !browser || !this.#engine || this.state !== 'listening' || this.muted)
      return
    if (this.level > SPEECH_LEVEL) this.#quiet += LEVEL_EVERY
    if (this.#quiet >= DEAF_MS) this.m.engineDeaf()
  }

  #nextEngine() {
    const track = this.#track
    if (!track) return
    this.notice = VOICE_ERRORS.deaf
    this.#stopEngine()
    this.#startEngine(track, this.#at + 1, this.#run)
  }

  #startEngine(track: MediaStreamTrack, at: number, run: number): void {
    const config = this.#configs[at]
    if (!config) return this.#fail(VOICE_ERRORS.engine, () => this.m.engineFailed())
    // The speech recognition of the browser hears only the default microphone: with an other
    // microphone, the next engine hears the chosen one.
    const id = this.m.microphoneId
    const chosen = id !== undefined && id !== 'default'
    if (chosen && config.engine === 'browser') return this.#startEngine(track, at + 1, run)
    const next = () => {
      if (run !== this.#run) return
      this.#stopEngine()
      this.#startEngine(track, at + 1, run)
    }
    this.#stopEngine()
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
      if (config.engine === 'browser') this.m.browserHears()
      else this.m.siteHears()
    } catch {
      // An unknown engine, the privacy guard, or a browser with no engine.
      next()
    }
  }

  #stopEngine() {
    const engine = this.#engine
    this.#engine = undefined
    engine?.stop()
  }

  #heard(heard: TranscriptText) {
    if (this.state !== 'listening' || this.muted) return
    this.#quiet = 0
    this.notice = ''
    const text = heard.text.trim()
    if (heard.final) this.#said = join(this.#said, text)
    this.m.wordsHeard(heard.final ? this.#said : join(this.#said, text))
    clearTimeout(this.#pause)
    if (this.#said !== '')
      this.#pause = setTimeout(
        () => this.#paused(),
        this.#options.pauseMs ?? (this.audio === 'host' ? 400 : 800),
      )
  }

  #paused() {
    const text = this.#said
    this.#said = ''
    if (text === '' || !this.m.can.pauseEnded) return
    // A timing mark, so a measure of the live page can see each step.
    globalThis.performance?.mark?.('inlay-voice-sent')
    this.m.pauseEnded(text)
  }

  // ------------------------------------------------------------------ the agent and its voice

  async #ask(text: string, run: number): Promise<void> {
    let reply: string
    try {
      reply = await this.#options.send(text, grown => this.#replyGrew(grown, run))
    } catch {
      // The agent shows its own error in the conversation. The page listens again.
      this.#cancelSpeech()
      this.m.replyFailed()
      if (run === this.#run) this.m.turnEnded()
      return
    }
    if (run === this.#run) this.#replyCame(reply)
    const reading = this.#reading
    this.m.replyDone()
    if (run !== this.#run) return
    if (reading) {
      reading.update(reply)
      reading.close()
      await reading.done
    } else if (this.#mustSpeak(reply)) {
      await this.#speakWhole(reply)
    }
    this.#speaks = false
    this.#endTurn(run)
  }

  /** The reply of the agent has more words. */
  #replyGrew(grown: string, run: number) {
    if (run !== this.#run || grown.trim() === '') return
    this.#replyCame(grown)
    this.#reading?.update(grown)
  }

  /** The first words of a reply start it. */
  #replyCame(reply: string) {
    if (this.m.matches(Agent.Thinking) && reply.trim() !== '') this.m.replyStarted(reply)
  }

  /** True when the voice speaks a whole reply: no part of it was read before. */
  #mustSpeak(reply: string): boolean {
    return Boolean(this.#speaker) && !this.m.mustBeQuiet && reply.trim() !== '' && this.#speaks
  }

  #endTurn(run: number) {
    if (run === this.#run && this.m.matches(Reading.Speaking)) this.m.speechEnded()
    if (run === this.#run) this.m.turnEnded()
  }

  #openReading() {
    const speaker = this.#speaker
    if (!speaker) return
    this.#speaks = true
    if (!speaker.open) return
    const reading = speaker.open()
    this.#reading = reading
    void reading.done.then(() => {
      if (this.#reading === reading) this.#reading = undefined
    })
    this.m.speechBegan()
  }

  async #speakWhole(reply: string): Promise<void> {
    const speaker = this.#speaker
    if (!speaker) return
    this.m.speechBegan()
    try {
      await speaker.speak(reply)
    } catch {
      // A speaker that fails reads nothing more of this reply.
    }
  }

  #cancelSpeech() {
    this.#speaks = false
    const reading = this.#reading
    this.#reading = undefined
    if (reading) reading.close()
    this.#speaker?.cancel()
  }
}
