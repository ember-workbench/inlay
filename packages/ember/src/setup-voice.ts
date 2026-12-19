// Talk to the setup agent (ADR 0012). The person talks; a transcriber of the meeting makes the
// text; after a pause the text goes to the agent as one message, the same as a typed message.
// The page can read the reply aloud with the speech of the browser.
//
// The turns are strict: while the agent works or speaks, the page takes no speech. So the
// microphone does not send the reply of the agent back to the agent. The person skips the rest
// of a reply with a button.
import { tracked } from '@glimmer/tracking'
import { createTranscriber, transcriberAudio } from '@inlay-ts/core'
import type { AudioPlace, Transcriber, TranscriptText, TranscriptionConfig } from '@inlay-ts/core'

/** What the voice does now. */
export type VoiceState = 'off' | 'starting' | 'listening' | 'working' | 'speaking' | 'failed'

/** Reads a reply aloud. `speak` ends when the reading ends, or after `cancel`. */
export interface SetupSpeaker {
  speak(text: string): Promise<void>
  cancel(): void
}

export interface SetupVoiceOptions {
  /** The engines, in order: the first that starts makes the text, as in the call. */
  transcription: TranscriptionConfig | readonly TranscriptionConfig[]
  /** Opens the microphone, for example with `getUserMedia({ audio: true })`. */
  microphone: () => Promise<MediaStream>
  /** Sends what the person said to the agent, and gives the reply to read aloud. */
  send: (text: string) => Promise<string>
  /** Reads the replies aloud. Without it, the page shows the replies only. */
  speaker?: SetupSpeaker | undefined
  /** The silence in ms after which the page sends what the person said. Default 1200. */
  pauseMs?: number | undefined
}

export const VOICE_ERRORS = {
  microphone: 'The page cannot use your microphone. Allow it in the browser, or type instead.',
  engine: 'Talking does not work in this browser. Type instead.',
} as const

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

  readonly #options: SetupVoiceOptions
  readonly #configs: readonly TranscriptionConfig[]
  #stream: MediaStream | undefined
  #engine: Transcriber | undefined
  #said = ''
  #pause: ReturnType<typeof setTimeout> | undefined
  /** Each start has a new run, so the work of an old run stops. */
  #run = 0

  constructor(options: SetupVoiceOptions) {
    this.#options = options
    this.#configs = Array.isArray(options.transcription)
      ? options.transcription
      : [options.transcription as TranscriptionConfig]
  }

  get on(): boolean {
    return this.state !== 'off' && this.state !== 'failed'
  }

  get canSpeak(): boolean {
    return this.#options.speaker !== undefined
  }

  async start(): Promise<void> {
    this.stop()
    const run = ++this.#run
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
    track.enabled = !this.muted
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
    if (this.state !== 'listening' || this.muted) return
    const text = heard.text.trim()
    if (heard.final) this.#said = join(this.#said, text)
    this.hearing = heard.final ? this.#said : join(this.#said, text)
    clearTimeout(this.#pause)
    if (this.#said !== '')
      this.#pause = setTimeout(() => void this.#send(), this.#options.pauseMs ?? 1200)
  }

  async #send() {
    const text = this.#said
    const run = this.#run
    this.#said = ''
    this.hearing = ''
    if (text === '' || this.state !== 'listening') return
    this.state = 'working'
    let reply: string
    try {
      reply = await this.#options.send(text)
    } finally {
      if (run === this.#run && this.state === 'working') this.state = 'listening'
    }
    const speaker = this.#options.speaker
    if (run !== this.#run || !speaker || !this.readAloud || reply.trim() === '') return
    this.state = 'speaking'
    try {
      await speaker.speak(reply)
    } finally {
      if (run === this.#run && this.state === 'speaking') this.state = 'listening'
    }
  }

  /** Stops the reading of the reply. The page listens again. */
  skip(): void {
    if (this.state === 'speaking') this.#options.speaker?.cancel()
  }

  setMuted(muted: boolean): void {
    this.muted = muted
    for (const track of this.#stream?.getAudioTracks() ?? []) track.enabled = !muted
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
    for (const track of this.#stream?.getTracks() ?? []) track.stop()
    this.#stream = undefined
    if (this.state === 'speaking') this.#options.speaker?.cancel()
    this.#said = ''
    this.hearing = ''
    this.audio = undefined
    this.state = 'off'
  }
}

/**
 * Reads replies with the speech of the browser (`speechSynthesis`), or undefined in a browser
 * without it. The browser can send the text to its vendor to make the speech.
 */
export function browserSpeaker(
  synthesis: SpeechSynthesis | undefined = Reflect.get(globalThis, 'speechSynthesis') as
    SpeechSynthesis | undefined,
  Utterance: typeof SpeechSynthesisUtterance | undefined = Reflect.get(
    globalThis,
    'SpeechSynthesisUtterance',
  ) as typeof SpeechSynthesisUtterance | undefined,
): SetupSpeaker | undefined {
  if (!synthesis || !Utterance) return undefined
  return {
    speak(text) {
      return new Promise<void>(resolve => {
        const utterance = new Utterance(text)
        utterance.onend = () => resolve()
        utterance.onerror = () => resolve()
        synthesis.cancel()
        synthesis.speak(utterance)
      })
    },
    cancel() {
      synthesis.cancel()
    },
  }
}
