// The voices that read the replies of the setup agent aloud (setup-voice.ts): a voice model on a
// server of the site (`transcribe/`, `POST /speak`), and the speech of the browser.
import { peakLevel } from './audio-meter.ts'
import type { SetupSpeaker } from './setup-voice.ts'

/** The short words that the voice says at once when the words of the person go to the agent. */
const ACKNOWLEDGEMENTS = ['Okay.', 'Got it.', 'Sure.', 'Right.'] as const

/** The speed of the voice of the browser: a little faster than normal reads more naturally. */
const BROWSER_RATE = 1.1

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

/** The words of the first piece of a long first sentence with no comma. */
const FIRST_WORDS = /^(?:\S+\s+){5}/
/** A first sentence of this many words or more is long: its first words go first. */
const LONG = /^(?:\S+\s+){8}/

/**
 * The first piece of a reply: up to its first comma, when that comma has three words or more
 * before it, or else its first 5 words when the sentence is long. The voice then starts after a
 * few words, not after the whole sentence.
 */
function firstPiece(text: string): string[] {
  const comma = /^((?:\S+\s+){2,}\S*?,)\s+(\S.*)$/s.exec(text)
  if (comma?.[1] && comma[2]) return [comma[1], comma[2]]
  const words = LONG.test(text) ? FIRST_WORDS.exec(text)?.[0] : undefined
  return words ? [words.trim(), text.slice(words.length)] : [text]
}

/**
 * The end of the text that the voice can read now, in a reply that still grows: the last finished
 * sentence, or for the `first` sentence, its comma or its first words. 0 for none.
 */
function readyEnd(text: string, first: boolean): number {
  const ends = [...text.matchAll(/[.!?]["')\]]?\s+/g)].at(-1)
  if (ends) return ends.index + ends[0].length
  if (!first) return 0
  const comma = /^(?:\S+\s+){2,}\S*?,\s+/.exec(text)
  if (comma) return comma[0].length
  return LONG.test(text) ? (FIRST_WORDS.exec(text)?.[0].length ?? 0) : 0
}

/**
 * Cuts a reply that grows into the pieces that the voice reads: each finished sentence, the
 * first one up to its comma, and the rest when the reply ends.
 */
export function sentenceFeed(): { take(text: string, final: boolean): string[] } {
  let taken = 0
  let first = true
  return {
    take(text, final) {
      const rest = text.slice(taken)
      const end = final ? rest.length : readyEnd(rest, first)
      if (rest.slice(0, end).trim() === '') return []
      taken += end
      const pieces = sentences(rest.slice(0, end))
      if (first && pieces[0]) {
        first = false
        return [...firstPiece(pieces[0]), ...pieces.slice(1)]
      }
      return pieces
    },
  }
}

/** A stream of a speaker: `pieces` gets each new piece of the reply, `finish` its end. */
function feedStream(pieces: (piece: string) => void, finish: () => void, done: Promise<void>) {
  const feed = sentenceFeed()
  let closed = false
  let latest = ''
  return {
    update(text: string) {
      if (closed) return
      latest = text
      for (const piece of feed.take(text, false)) pieces(piece)
    },
    /** The reply ends: its last piece has no space after it, so it goes now. */
    close() {
      if (closed) return
      closed = true
      for (const piece of feed.take(latest, true)) pieces(piece)
      finish()
    },
    done,
  }
}

export interface ServerSpeakerOptions {
  /** The `/speak` address of the transcript server. */
  url: string
  /** A voice of the server, for example `af_heart`. */
  voice: string
  /** The speed of the voice: 1 is normal. Default 1. */
  speed?: number | undefined
  /** Reads the rest of a reply when the server fails, for example `browserSpeaker()`. */
  fallback?: SetupSpeaker | undefined
  fetch?: typeof fetch | undefined
  /** Makes the audio context. Default: a new `AudioContext`, made at the first reply. */
  context?: (() => AudioContext) | undefined
}

/**
 * Reads replies with the voice model of the server. It asks for the pieces in order, one after
 * the other, and starts each piece at the end of the one before it, so there is no gap. It gives
 * the level of the voice for the bars of the page.
 */
export function serverSpeaker(options: ServerSpeakerOptions): SetupSpeaker {
  let context: AudioContext | undefined
  let analyser: AnalyserNode | undefined
  const samples = new Float32Array(512)
  const playing = new Set<AudioBufferSourceNode>()
  // Each reply has a new run, so the work of an old reply stops.
  let run = 0
  let stopCurrent: (() => void) | undefined
  /** The short words, loaded one time. */
  let acknowledgements: Promise<AudioBuffer[]> | undefined
  let loaded: AudioBuffer[] = []
  /** The short word that plays now. It is not a piece of a reply. */
  let saying: AudioBufferSourceNode | undefined
  /** The time of the clock when the short word ends: a reply starts after it. */
  let sayingEnds = 0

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
      body: JSON.stringify({ text, voice: options.voice, speed: options.speed ?? 1 }),
    })
    if (!response.ok) throw new Error(`The voice of the server failed: ${response.status}.`)
    return audio().context.decodeAudioData(await response.arrayBuffer())
  }

  const open = () => {
    stopCurrent?.()
    const mine = ++run
    const queue: string[] = []
    const failed: string[] = []
    let pumping = false
    let closed = false
    let endAt = 0
    let first = true
    let resolve: () => void = () => undefined
    const done = new Promise<void>(end => (resolve = end))
    const now = audio().context
    if (now.state === 'suspended') void now.resume()

    const finished = () => {
      if (mine !== run || !closed || pumping || queue.length > 0 || playing.size > 0) return
      if (failed.length > 0 && options.fallback)
        void options.fallback.speak(failed.splice(0).join(' ')).then(resolve, resolve)
      else resolve()
    }

    const play = (buffer: AudioBuffer) => {
      const { context: clock, analyser: meter } = audio()
      const node = clock.createBufferSource()
      node.buffer = buffer
      node.connect(meter)
      const at = Math.max(clock.currentTime, endAt, sayingEnds)
      endAt = at + buffer.duration
      node.onended = () => {
        playing.delete(node)
        finished()
      }
      playing.add(node)
      node.start(at)
      if (first) {
        first = false
        // A timing mark, so a measure of the live page can see each step.
        globalThis.performance?.mark?.('inlay-voice-first-audio')
      }
    }

    const pump = async () => {
      if (pumping) return
      pumping = true
      while (queue.length > 0 && mine === run) {
        const piece = queue.shift() as string
        if (failed.length > 0) {
          failed.push(piece)
          continue
        }
        try {
          const buffer = await get(piece)
          if (mine === run) play(buffer)
        } catch {
          failed.push(piece)
        }
      }
      pumping = false
      finished()
    }

    const stream = feedStream(
      piece => {
        queue.push(piece)
        void pump()
      },
      () => {
        closed = true
        finished()
      },
      done,
    )
    stopCurrent = () => {
      run += 1
      queue.length = 0
      for (const node of [...playing]) node.stop()
      playing.clear()
      resolve()
    }
    return stream
  }

  return {
    speak(text) {
      const stream = open()
      stream.update(text)
      stream.close()
      return stream.done
    },
    open: () => {
      const stream = open()
      return {
        update: stream.update,
        close: () => stream.close(),
        done: stream.done,
      }
    },
    cancel() {
      stopCurrent?.()
      saying?.stop()
      options.fallback?.cancel()
    },
    level() {
      return (playing.size > 0 || saying) && analyser ? peakLevel(analyser, samples) : 0
    },
    prepare() {
      acknowledgements ??= Promise.all(ACKNOWLEDGEMENTS.map(get)).then(
        buffers => (loaded = buffers),
        // Without the short words, the page waits for the reply as before.
        () => (loaded = []),
      )
    },
    acknowledge() {
      if (loaded.length === 0) return
      const { context: clock, analyser: meter } = audio()
      if (clock.state === 'suspended') void clock.resume()
      const node = clock.createBufferSource()
      node.buffer = loaded[Math.floor(Math.random() * loaded.length)]!
      node.connect(meter)
      sayingEnds = clock.currentTime + node.buffer.duration
      node.onended = () => {
        if (saying === node) saying = undefined
      }
      saying = node
      node.start(clock.currentTime)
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
  let speaking = 0
  let word = 0
  let run = 0
  let stopCurrent: (() => void) | undefined

  const open = () => {
    stopCurrent?.()
    synthesis.cancel()
    const mine = ++run
    let waiting = 0
    let closed = false
    let resolve: () => void = () => undefined
    const done = new Promise<void>(end => (resolve = end))
    const finished = () => {
      if (mine === run && closed && waiting === 0) resolve()
    }
    const stream = feedStream(
      piece => {
        // The browser keeps a queue: each piece starts when the one before it ends.
        const utterance = new Utterance(piece)
        const voice = bestVoice(synthesis.getVoices(), lang)
        if (voice) utterance.voice = voice
        utterance.rate = BROWSER_RATE
        const end = () => {
          waiting -= 1
          speaking = Math.max(0, speaking - 1)
          finished()
        }
        utterance.onend = end
        utterance.onerror = end
        utterance.onboundary = () => (word = Date.now())
        waiting += 1
        speaking += 1
        word = Date.now()
        synthesis.speak(utterance)
      },
      () => {
        closed = true
        finished()
      },
      done,
    )
    stopCurrent = () => {
      run += 1
      speaking = 0
      synthesis.cancel()
      resolve()
    }
    return stream
  }

  return {
    speak(text) {
      const stream = open()
      stream.update(text)
      stream.close()
      return stream.done
    },
    open: () => {
      const stream = open()
      return { update: stream.update, close: () => stream.close(), done: stream.done }
    },
    cancel() {
      stopCurrent?.()
    },
    level() {
      return speaking > 0 ? Math.max(0.15, 0.9 - (Date.now() - word) / 300) : 0
    },
  }
}
