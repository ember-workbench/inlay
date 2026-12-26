// The filter on sounds that the test makes: the noise of a room, a key and a voice.
import { describe, expect, it } from 'vitest'
import { KeyboardFilter } from '../src/keyboard-filter.ts'

const RATE = 48_000

/** Noise from -1 to 1 that is the same at each run. */
function noise() {
  let seed = 7
  return () => {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff
    return seed / 0x3fffffff - 1
  }
}

const seconds = (count: number, rate = RATE) => new Float32Array(Math.round(count * rate))

/** Adds the noise of a quiet room. */
function room(sound: Float32Array) {
  const next = noise()
  return sound.map(value => value + next() * 0.0008)
}

/** Adds a key at `at` seconds: a short click with noise and two tones. */
function key(sound: Float32Array, at: number, rate = RATE) {
  const next = noise()
  const start = Math.round(at * rate)
  for (let i = 0; i < 0.012 * rate; i++) {
    const t = i / rate
    const click = next() * Math.exp(-t / 0.0018)
    const tone = Math.sin(2 * Math.PI * 2500 * t) * Math.exp(-t / 0.0025)
    const body = Math.sin(2 * Math.PI * 320 * t) * Math.exp(-t / 0.004)
    sound[start + i]! += 0.12 * click + 0.06 * tone + 0.045 * body
  }
}

/** Adds a voice from `from` to `to` seconds: the harmonics of 140 Hz. */
function voice(sound: Float32Array, from: number, to: number) {
  for (let i = Math.round(from * RATE); i < to * RATE; i++) {
    for (let n = 1; n <= 20; n++)
      sound[i]! += (0.1 / n) * Math.sin((2 * Math.PI * 140 * n * i) / RATE)
  }
}

/** The sound after the filter, with no delay. */
function filtered(sound: Float32Array, { rate = RATE, block = 128 } = {}) {
  const filter = new KeyboardFilter(rate)
  const input = new Float32Array(sound.length + filter.delay)
  input.set(sound)
  const output = new Float32Array(input.length)
  for (let i = 0; i < input.length; i += block)
    filter.process(input.subarray(i, i + block), output.subarray(i, i + block))
  return output.subarray(filter.delay)
}

/** The level from `from` to `to` seconds, in decibels. */
function level(sound: Float32Array, from: number, to: number, rate = RATE) {
  const part = sound.subarray(Math.round(from * rate), Math.round(to * rate))
  return 10 * Math.log10(part.reduce((sum, value) => sum + value * value, 0) / part.length)
}

describe('KeyboardFilter', () => {
  it('removes a key in a quiet room', () => {
    const quiet = room(seconds(1.5))
    const sound = quiet.slice()
    key(sound, 1)
    const out = filtered(sound)
    expect(level(sound, 0.98, 1.04)).toBeGreaterThan(level(quiet, 0.98, 1.04) + 25)
    expect(level(out, 0.98, 1.04)).toBeLessThan(level(quiet, 0.98, 1.04) + 6)
  })

  it('removes a key in full silence, and at the sample rate of a headset', () => {
    for (const rate of [48_000, 44_100, 16_000]) {
      const sound = seconds(1.5, rate)
      key(sound, 1, rate)
      const out = filtered(sound, { rate })
      const less = level(sound, 0.98, 1.04, rate) - level(out, 0.98, 1.04, rate)
      expect(less, `at ${rate}`).toBeGreaterThan(20)
    }
  })

  it('does not change a voice, also at its start', () => {
    const sound = seconds(2)
    voice(sound, 0.7, 1.5)
    const heard = room(sound)
    const out = filtered(heard)
    const change = heard.map((value, i) => value - out[i]!)
    expect(level(change, 0.6, 1.6)).toBeLessThan(level(heard, 0.6, 1.6) - 20)
  })

  it('does not change a long sound with all the frequencies, as an s', () => {
    const next = noise()
    const sound = seconds(2).map((_, i) => (i > RATE && i < 1.2 * RATE ? next() * 0.1 : 0))
    const heard = room(sound)
    const out = filtered(heard)
    expect(Math.abs(level(out, 1, 1.2) - level(heard, 1, 1.2))).toBeLessThan(1)
  })

  it('makes a key less loud while the person speaks, and keeps the voice', () => {
    const speech = seconds(2)
    voice(speech, 0.5, 1.9)
    const heard = room(speech)
    const sound = heard.slice()
    key(sound, 1.2)
    const out = filtered(sound)
    const before = sound.map((value, i) => value - heard[i]!)
    const after = out.map((value, i) => value - heard[i]!)
    expect(level(after, 1.19, 1.24)).toBeLessThan(level(before, 1.19, 1.24) - 3)
    expect(Math.abs(level(out, 1.3, 1.8) - level(heard, 1.3, 1.8))).toBeLessThan(0.5)
  })

  it('gives the same sound for blocks of each size', () => {
    const sound = room(seconds(0.5))
    key(sound, 0.3)
    expect(filtered(sound, { block: 100 })).toEqual(filtered(sound, { block: 128 }))
  })

  it('has a delay of less than 50 ms', () => {
    expect(new KeyboardFilter(RATE).delay / RATE).toBeLessThan(0.05)
    expect(new KeyboardFilter(16_000).delay / 16_000).toBeLessThan(0.07)
  })
})
