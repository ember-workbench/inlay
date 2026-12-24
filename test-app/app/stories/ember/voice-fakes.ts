// The fakes of "Talk" on the setup page (ADR 0012): an engine of the transcript that a story or a
// test makes say text, a speaker that reads for a set time, and a microphone with a silent track.
// No microphone, no speech service and no network.
import { tracked } from '@glimmer/tracking'
import { registerTranscriber, TRANSCRIBERS } from '@inlay-ts/core'
import type { AgentTurn, Transcriber, TranscriptText } from '@inlay-ts/core'
import type { SetupSpeaker } from '@inlay-ts/ember'
import type { FakeReply } from './setup-fakes.ts'

/** The id of the fake engine in the registry of the transcribers. */
export const FAKE_VOICE_ENGINE = 'fake-voice'
/** The same fake engine, as a server that sends the voice to a speech service. */
export const FAKE_SERVICE_ENGINE = 'fake-voice-service'

/** The engine that runs now: `say` gives it text. */
let running: { onText: (text: TranscriptText) => void } | undefined

class FakeVoiceEngine implements Transcriber {
  start(_track: MediaStreamTrack, onText: (text: TranscriptText) => void) {
    running = { onText }
  }
  stop() {
    running = undefined
  }
}

/** Adds the fake engine to the registry, one time. Its audio stays on the device. */
export function ensureFakeVoice(): void {
  if (TRANSCRIBERS().includes(FAKE_VOICE_ENGINE)) return
  registerTranscriber(FAKE_VOICE_ENGINE, { audio: 'host', create: () => new FakeVoiceEngine() })
  registerTranscriber(FAKE_SERVICE_ENGINE, {
    audio: 'third-party',
    create: () => new FakeVoiceEngine(),
  })
}

/** True while the page listens with the fake engine. */
export function fakeVoiceListens(): boolean {
  return running !== undefined
}

/**
 * The person says `text`: the words come one at a time as text that can change, each `stepMs`,
 * and then the whole text as final text.
 */
export async function say(text: string, stepMs = 0): Promise<void> {
  const words = text.split(' ')
  for (let count = 1; count < words.length; count++) {
    running?.onText({ text: words.slice(0, count).join(' '), final: false })
    if (stepMs > 0) await new Promise(resolve => setTimeout(resolve, stepMs))
  }
  running?.onText({ text, final: true })
}

/** The microphones: two of them, each one silent audio track. */
export const silentDevices = {
  getUserMedia: () =>
    Promise.resolve(new AudioContext().createMediaStreamDestination().stream as MediaStream),
  enumerateDevices: () =>
    Promise.resolve([
      { deviceId: 'built-in', kind: 'audioinput', label: 'MacBook Pro Microphone' },
      { deviceId: 'headset', kind: 'audioinput', label: 'AirPods Pro' },
    ]),
}

/** A microphone that the browser refuses. */
export const refusedDevices = {
  getUserMedia: () =>
    Promise.reject(
      new DOMException('Permission denied', 'NotAllowedError'),
    ) as Promise<MediaStream>,
}

/** Reads a reply in `ms`, or until `finish`. `said` has each text that it read. */
export class FakeSpeaker implements SetupSpeaker {
  @tracked said: readonly string[] = []
  readonly #ms: number | undefined
  #end: (() => void) | undefined

  constructor(ms?: number) {
    this.#ms = ms
  }

  speak(text: string): Promise<void> {
    this.said = [...this.said, text]
    return new Promise<void>(resolve => {
      this.#end = resolve
      if (this.#ms !== undefined) setTimeout(resolve, this.#ms)
    })
  }

  cancel(): void {
    this.#end?.()
  }

  /** Ends the reading now. */
  finish(): void {
    this.#end?.()
  }
}

/** The words of the person in the story of "Talk", in order. */
export const VOICE_LINES = [
  "It's the Throughline weekly. Thursday at ten, forty-five minutes. Wins from last week ten minutes, then the launch plan twenty, and questions fifteen.",
  'Use the colours from throughline dot run.',
] as const

/** The replies of the fake server of "Talk": the meeting, and then the livery of the site. */
export function voiceAgentReply(turn: AgentTurn): FakeReply {
  const text = turn.messages.at(-1)?.text ?? ''
  if (/dot run|throughline\.run/i.test(text))
    return [
      { type: 'status', text: 'Reading throughline.run' },
      { type: 'op', op: { op: 'livery', brand: 'Throughline', colours: ['#0f172a', '#f97316'] } },
      {
        type: 'text',
        text: 'I took navy and orange from your site: navy for the header, orange for the buttons.',
      },
      { type: 'done' },
    ]
  return [
    {
      type: 'op',
      op: {
        op: 'meeting',
        name: 'Throughline weekly',
        date: '2026-12-24',
        start: '10:00',
        minutes: 45,
      },
    },
    {
      type: 'op',
      op: {
        op: 'agenda',
        mode: 'replace',
        items: [
          { title: 'Wins from last week', minutes: 10 },
          { title: 'Launch plan', minutes: 20 },
          { title: 'Questions', minutes: 15 },
        ],
      },
    },
    {
      type: 'text',
      text: 'Thursday the 24th, 10:00 to 10:45, with three items that fill the slot. Do you want colours from your site?',
    },
    { type: 'done' },
  ]
}
