// The voices that read the replies of the setup agent aloud (setup-voice.ts): a voice model on a
// server of the site (`transcribe/`, `POST /speak`), and the speech of the browser.
import { peakLevel } from './audio-meter.ts'
import type { SetupSpeaker } from './setup-voice.ts'

/** A sentence shorter than this goes with the next one, so the voice does not stop after "Yes!". */
const SHORT = 12

/** The sentences of a reply, in order. The server reads one at a time. */
export function sentences(text: string): string[] {
  const parts = text
    .trim()
    .split(/(?<=[.!?]["')\]]?)\s+/)
    .filter(part => part !== '')
  const out: string[] = []
  let carry = ''
  for (const part of parts) {
    carry = carry === '' ? part : `${carry} ${part}`
    if (carry.length >= SHORT) {
      out.push(carry)
      carry = ''
    }
  }
  if (carry !== '') out.push(carry)
  return out
}

export interface ServerSpeakerOptions {
  /** The `/speak` address of the transcript server. */
  url: string
  /** A voice of the server, for example `af_heart`. */
  voice: string
  /** Reads the rest of a reply when the server fails, for example `browserSpeaker()`. */
  fallback?: SetupSpeaker | undefined
  fetch?: typeof fetch | undefined
  /** Makes the audio context. Default: a new `AudioContext`, made at the first reply. */
  context?: (() => AudioContext) | undefined
}

/**
 * Reads replies with the voice model of the server. It gets the next sentence while one plays,
 * and gives the level of the voice for the bars of the page.
 */
export function serverSpeaker(options: ServerSpeakerOptions): SetupSpeaker {
  let context: AudioContext | undefined
  let analyser: AnalyserNode | undefined
  const samples = new Float32Array(512)
  let source: AudioBufferSourceNode | undefined
  // Each reply has a new run, so the work of an old reply stops.
  let run = 0

  const audio = (): { context: AudioContext; analyser: AnalyserNode } => {
    if (!context || !analyser) {
      context = (options.context ?? (() => new AudioContext()))()
      analyser = context.createAnalyser()
      analyser.fftSize = samples.length
      analyser.connect(context.destination)
    }
    return { context, analyser }
  }

  const get = async (text: string): Promise<AudioBuffer> => {
    const response = await (options.fetch ?? fetch)(options.url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ text, voice: options.voice }),
    })
    if (!response.ok) throw new Error(`The voice of the server failed: ${response.status}.`)
    return audio().context.decodeAudioData(await response.arrayBuffer())
  }

  const play = (buffer: AudioBuffer, mine: number) =>
    new Promise<void>(resolve => {
      if (mine !== run) return resolve()
      const { context: now, analyser: meter } = audio()
      const node = now.createBufferSource()
      node.buffer = buffer
      node.connect(meter)
      node.onended = () => {
        if (source === node) source = undefined
        resolve()
      }
      source = node
      node.start()
    })

  return {
    async speak(text) {
      const mine = ++run
      source?.stop()
      const parts = sentences(text)
      const now = audio().context
      if (now.state === 'suspended') await now.resume()
      let next: Promise<AudioBuffer> | undefined = parts[0] ? get(parts[0]) : undefined
      for (let at = 0; at < parts.length && next; at++) {
        let buffer: AudioBuffer
        try {
          buffer = await next
        } catch {
          if (mine === run) await options.fallback?.speak(parts.slice(at).join(' '))
          return
        }
        if (mine !== run) return
        const after = parts[at + 1]
        next = after === undefined ? undefined : get(after)
        // The error shows when the loop waits for it.
        next?.catch(() => undefined)
        await play(buffer, mine)
        if (mine !== run) return
      }
    },
    cancel() {
      run += 1
      source?.stop()
      options.fallback?.cancel()
    },
    level() {
      return source && analyser ? peakLevel(analyser, samples) : 0
    },
  }
}

/** Words in the name of a voice that sounds like a person, with their weight. */
const NATURAL: [RegExp, number][] = [
  [/natural|neural/i, 4],
  [/premium|enhanced/i, 3],
  [/google|siri/i, 2],
]

/**
 * The best voice of the browser for a language (a BCP 47 tag): a "Natural", "Premium" or
 * "Enhanced" voice before the default one, which is often robotic.
 */
export function bestVoice(
  voices: readonly SpeechSynthesisVoice[],
  lang: string,
): SpeechSynthesisVoice | undefined {
  const tag = lang.toLowerCase()
  const base = tag.split('-')[0] ?? tag
  const score = (voice: SpeechSynthesisVoice) => {
    const own = voice.lang.toLowerCase().replace('_', '-')
    if (!own.startsWith(base)) return -1
    const weight = NATURAL.reduce((sum, [word, add]) => sum + (word.test(voice.name) ? add : 0), 0)
    return weight + (own === tag ? 1 : 0)
  }
  let best: SpeechSynthesisVoice | undefined
  let top = -1
  for (const voice of voices) {
    const points = score(voice)
    if (points > top) [best, top] = [voice, points]
  }
  return best
}

/**
 * Reads replies with the speech of the browser (`speechSynthesis`), in its best voice for the
 * language of the page, or undefined in a browser without it. The browser can send the text to
 * its vendor to make the speech. The level follows the words, as the browser gives no sound.
 */
export function browserSpeaker(
  synthesis: SpeechSynthesis | undefined = Reflect.get(globalThis, 'speechSynthesis') as
    SpeechSynthesis | undefined,
  Utterance: typeof SpeechSynthesisUtterance | undefined = Reflect.get(
    globalThis,
    'SpeechSynthesisUtterance',
  ) as typeof SpeechSynthesisUtterance | undefined,
  lang: string = (typeof document === 'undefined' ? '' : document.documentElement.lang) || 'en',
): SetupSpeaker | undefined {
  if (!synthesis || !Utterance) return undefined
  let speaking = false
  let word = 0
  return {
    speak(text) {
      return new Promise<void>(resolve => {
        const utterance = new Utterance(text)
        const voice = bestVoice(synthesis.getVoices(), lang)
        if (voice) utterance.voice = voice
        const end = () => {
          speaking = false
          resolve()
        }
        utterance.onend = end
        utterance.onerror = end
        utterance.onboundary = () => (word = Date.now())
        synthesis.cancel()
        speaking = true
        word = Date.now()
        synthesis.speak(utterance)
      })
    },
    cancel() {
      speaking = false
      synthesis.cancel()
    },
    level() {
      return speaking ? Math.max(0.15, 0.9 - (Date.now() - word) / 300) : 0
    },
  }
}
