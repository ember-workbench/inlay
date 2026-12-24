// Cuts the audio of a microphone into segments of speech, one for each sentence. A Whisper model
// reads a whole segment at one time, so a segment ends at a pause.

/** The sample rate that a Whisper model reads. */
export const WHISPER_RATE = 16_000

export interface SegmentOptions {
  /** The samples in one second. Default 16000. */
  sampleRate?: number | undefined
  /** The level (RMS, 0 to 1) above which a piece of audio is speech. Default 0.01. */
  level?: number | undefined
  /** The silence in ms that ends a segment. Default 700. */
  silenceMs?: number | undefined
  /** The shortest speech in ms that is a segment. A shorter sound is a click. Default 250. */
  minMs?: number | undefined
  /** The longest segment in ms. Speech with no pause is cut there. Default 15000. */
  maxMs?: number | undefined
}

export interface SegmentHandlers {
  /** One segment: the speech, with the piece before it and the silence that ends it. */
  onSegment(audio: Float32Array): void
  /** Speech started. The segment comes later. */
  onSpeech?(): void
}

export interface Segmenter {
  /** Gives the next piece of audio. Use pieces of about 100 ms. */
  push(audio: Float32Array): void
  /** Gives the speech that the segmenter has, for example when the microphone stops. */
  flush(): void
}

function level(audio: Float32Array): number {
  let sum = 0
  for (const sample of audio) sum += sample * sample
  return audio.length === 0 ? 0 : Math.sqrt(sum / audio.length)
}

function joined(pieces: Float32Array[], length: number): Float32Array {
  const audio = new Float32Array(length)
  let at = 0
  for (const piece of pieces) {
    audio.set(piece, at)
    at += piece.length
  }
  return audio
}

export function speechSegments(handlers: SegmentHandlers, options: SegmentOptions = {}): Segmenter {
  const rate = options.sampleRate ?? WHISPER_RATE
  const samples = (ms: number) => (rate * ms) / 1000
  const speechLevel = options.level ?? 0.01
  const silence = samples(options.silenceMs ?? 700)
  const shortest = samples(options.minMs ?? 250)
  const longest = samples(options.maxMs ?? 15_000)

  /** The piece before the speech, so the first sound of a word is in the segment. */
  let before: Float32Array | undefined
  let pieces: Float32Array[] = []
  let length = 0
  let spoken = 0
  let quiet = 0

  const end = () => {
    const audio = spoken >= shortest ? joined(pieces, length) : undefined
    pieces = []
    length = 0
    spoken = 0
    quiet = 0
    if (audio) handlers.onSegment(audio)
  }

  return {
    push(audio) {
      const speech = level(audio) > speechLevel
      if (pieces.length === 0) {
        if (!speech) {
          before = audio
          return
        }
        if (before) {
          pieces.push(before)
          length += before.length
          before = undefined
        }
        handlers.onSpeech?.()
      }
      pieces.push(audio)
      length += audio.length
      if (speech) {
        spoken += audio.length
        quiet = 0
      } else {
        quiet += audio.length
      }
      if (quiet >= silence || length >= longest) end()
    },
    flush: end,
  }
}
