// The filter that removes the sound of a keyboard from a microphone. A key makes a click: a sound
// with many frequencies at one time, and shorter than a sound of speech. The filter looks at the
// sound in short frames. A frame that is much louder than the frames around it, in most of its
// frequencies, is a click, and it gets the loudness of the frames around it.
import { Fourier } from './fourier'

/** The frames before a frame, and after it, that the filter compares it with. */
const BEFORE = 8
const AFTER = 6
const SPAN = BEFORE + 1 + AFTER
/** The place of the calm level in the sorted frames before a frame, and after it. */
const CALM_BEFORE = 3
const CALM_AFTER = 2
/** The place of the level of a voice in all the sorted frames: a voice is longer than a key. */
const STEADY = 4
/** A frequency is a part of a click when it is this many times the level around it. */
const LOUDER = 2.5
/** The part of the frequencies in a click: from FEW it is a possible click, from MANY a sure one. */
const FEW = 0.15
const MANY = 0.4
/** The gain of a click that comes while the person speaks: a hard consonant looks like a click. */
const SPEECH_FLOOR = 0.1
/** Speech is this many times louder than the quiet of the room. */
const SPEECH = 4
/** The time that a person counts as speaking after a voice sound, in seconds. */
const SPEECH_HOLD = 0.25
/** A level below this is silence, so a click in full silence is a click too. */
const SILENCE = 1e-4

const clamp = (value: number) => Math.min(1, Math.max(0, value))

/** The filter of one channel. `process` takes blocks of any size. */
export class KeyboardFilter {
  /** The size of a frame in samples: near 11 ms. */
  readonly #size: number
  readonly #hop: number
  readonly #bins: number
  readonly #fourier: Fourier
  readonly #window: Float32Array
  /** The last samples of the microphone, and the sum of the frames that go out. */
  readonly #input: Float32Array
  readonly #output: Float32Array
  #filled = 0
  /** The last frames as a ring: the two parts and the size of each frequency. */
  readonly #real: Float32Array[]
  readonly #imaginary: Float32Array[]
  readonly #level: Float32Array[]
  #frame = 0
  readonly #around: Float32Array
  readonly #sorted = new Float32Array(SPAN)
  readonly #workReal: Float32Array
  readonly #workImaginary: Float32Array
  /** The frequencies that say if a frame is a click, and the ones of a voice. */
  readonly #clickFrom: number
  readonly #clickTo: number
  readonly #voiceFrom: number
  readonly #voiceTo: number
  readonly #holdFrames: number
  readonly #riseEachFrame: number
  #quiet = Infinity
  #speechLeft = 0
  /** The count of the frames since the start, up to two rings. */
  #seen = 0

  constructor(sampleRate: number) {
    const size = 2 ** Math.round(Math.log2(sampleRate * 0.0107))
    this.#size = size
    this.#hop = size / 2
    this.#bins = size / 2 + 1
    this.#fourier = new Fourier(size)
    this.#window = Float32Array.from({ length: size }, (_, i) => Math.sin((Math.PI * i) / size))
    this.#input = new Float32Array(size)
    this.#output = new Float32Array(size)
    const frames = (length: number) => Array.from({ length: SPAN }, () => new Float32Array(length))
    this.#real = frames(this.#bins)
    this.#imaginary = frames(this.#bins)
    this.#level = frames(this.#bins)
    this.#around = new Float32Array(this.#bins)
    this.#workReal = new Float32Array(size)
    this.#workImaginary = new Float32Array(size)
    const bin = (hertz: number) => Math.min(this.#bins, Math.round((hertz * size) / sampleRate))
    this.#clickFrom = bin(1000)
    this.#clickTo = bin(10_000)
    this.#voiceFrom = Math.max(1, bin(90))
    this.#voiceTo = bin(900)
    this.#holdFrames = Math.round((SPEECH_HOLD * sampleRate) / this.#hop)
    // The quiet of the room can rise by a factor of 2 in a second.
    this.#riseEachFrame = 2 ** (this.#hop / sampleRate)
  }

  /** The delay of the filter in samples: near 43 ms. */
  get delay(): number {
    return this.#size + AFTER * this.#hop
  }

  /** Reads `input` and writes the same count of samples to `output`, `delay` samples later. */
  process(input: Float32Array, output: Float32Array): void {
    const offset = this.#size - this.#hop
    for (let i = 0; i < input.length; i++) {
      this.#input[offset + this.#filled] = input[i]!
      output[i] = this.#output[this.#filled]!
      if (++this.#filled < this.#hop) continue
      this.#filled = 0
      this.#output.copyWithin(0, this.#hop)
      this.#output.fill(0, offset)
      this.#read()
      this.#write()
      this.#input.copyWithin(0, this.#hop)
    }
  }

  /** Puts the last frame of the microphone in the ring. */
  #read(): void {
    const re = this.#workReal
    const im = this.#workImaginary
    for (let i = 0; i < this.#size; i++) re[i] = this.#input[i]! * this.#window[i]!
    im.fill(0)
    this.#fourier.forward(re, im)
    this.#frame = (this.#frame + 1) % SPAN
    const real = this.#real[this.#frame]!
    const imaginary = this.#imaginary[this.#frame]!
    const level = this.#level[this.#frame]!
    for (let k = 0; k < this.#bins; k++) {
      real[k] = re[k]!
      imaginary[k] = im[k]!
      level[k] = Math.hypot(re[k]!, im[k]!)
    }
  }

  /** Adds the frame in the middle of the ring to the output, with no click. */
  #write(): void {
    const middle = (this.#frame + SPAN - AFTER) % SPAN
    const level = this.#level[middle]!
    this.#readAround()
    const click = this.#click(level)
    const floor = this.#speaks() ? SPEECH_FLOOR : 0
    const re = this.#workReal
    const im = this.#workImaginary
    const last = this.#size - 1
    for (let k = 0; k < this.#bins; k++) {
      const calm = Math.max(floor, Math.min(1, this.#around[k]! / (level[k]! + 1e-12)))
      const gain = 1 - click * (1 - calm)
      re[k] = this.#real[middle]![k]! * gain
      im[k] = this.#imaginary[middle]![k]! * gain
      // The upper half of a real sound is the mirror of the lower half.
      if (k > 0 && k < last + 1 - k) {
        re[last + 1 - k] = re[k]!
        im[last + 1 - k] = -im[k]!
      }
    }
    this.#fourier.inverse(re, im)
    // The squares of the two windows on each sample have the sum 1.
    for (let i = 0; i < this.#size; i++) this.#output[i]! += re[i]! * this.#window[i]!
  }

  /**
   * The calm level of each frequency around the frame in the middle. A click is over before the
   * last frames after it, so they are calm. A sound of speech that starts goes on in them.
   */
  #readAround(): void {
    const first = this.#frame + 1
    for (let k = 0; k < this.#bins; k++) {
      this.#around[k] = Math.max(
        this.#calm(k, first, BEFORE, CALM_BEFORE),
        this.#calm(k, first + BEFORE + 1, AFTER, CALM_AFTER),
      )
    }
  }

  /** The level at `place` of the sorted levels of frequency `k` in `count` frames. */
  #calm(k: number, first: number, count: number, place: number): number {
    const sorted = this.#sorted
    for (let t = 0; t < count; t++) {
      const value = this.#level[(first + t) % SPAN]![k]!
      let at = t
      while (at > 0 && sorted[at - 1]! > value) {
        sorted[at] = sorted[at - 1]!
        at--
      }
      sorted[at] = value
    }
    return sorted[place]!
  }

  /** How sure it is that the frame with these levels is a click, from 0 to 1. */
  #click(level: Float32Array): number {
    let louder = 0
    for (let k = this.#clickFrom; k < this.#clickTo; k++) {
      if (level[k]! > LOUDER * this.#around[k]! + SILENCE) louder++
    }
    return clamp((louder / (this.#clickTo - this.#clickFrom) - FEW) / (MANY - FEW))
  }

  /** True while the person speaks, and a short time after it. */
  #speaks(): boolean {
    // The first frames compare with the silence before the start.
    if (this.#seen < 2 * SPAN) {
      this.#seen++
      return false
    }
    let voice = 0
    for (let k = this.#voiceFrom; k < this.#voiceTo; k++)
      voice += this.#calm(k, this.#frame + 1, SPAN, STEADY)
    voice /= this.#voiceTo - this.#voiceFrom
    this.#quiet = Math.max(SILENCE, Math.min(voice, this.#quiet * this.#riseEachFrame))
    if (voice > SPEECH * this.#quiet + 10 * SILENCE) this.#speechLeft = this.#holdFrames
    else if (this.#speechLeft > 0) this.#speechLeft--
    return this.#speechLeft > 0
  }
}
