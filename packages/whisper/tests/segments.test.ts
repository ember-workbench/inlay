import { describe, expect, it } from 'vitest'
import { speechSegments } from '../src/segments.ts'

const RATE = 16_000
/** `ms` of a tone, or of silence. */
const sound = (ms: number, level: number) =>
  Float32Array.from({ length: (RATE * ms) / 1000 }, (_, index) => (index % 2 ? level : -level))

function heard(options?: Parameters<typeof speechSegments>[1]) {
  const segments: number[] = []
  let starts = 0
  const segmenter = speechSegments(
    {
      onSegment: audio => segments.push(Math.round((audio.length * 1000) / RATE)),
      onSpeech: () => starts++,
    },
    options,
  )
  /** Gives the audio in pieces of 100 ms, as the microphone does. */
  const push = (audio: Float32Array) => {
    for (let at = 0; at < audio.length; at += 1600) segmenter.push(audio.subarray(at, at + 1600))
  }
  return { segments, push, segmenter, starts: () => starts }
}

describe('speechSegments', () => {
  it('gives one segment for each sentence: the speech, with a short time before and after it', () => {
    const { segments, push, starts } = heard()
    push(sound(1000, 0))
    push(sound(1500, 0.2))
    expect(starts()).toBe(1)
    expect(segments).toEqual([])
    push(sound(1000, 0))
    // 100 ms before the speech, 1500 ms of speech, and the 700 ms of silence that ends it.
    expect(segments).toEqual([2300])
    push(sound(800, 0.2))
    push(sound(1000, 0))
    expect(segments).toEqual([2300, 1600])
    expect(starts()).toBe(2)
  })

  it('gives no segment for silence, for noise below the level, or for a click', () => {
    const { segments, push } = heard()
    push(sound(3000, 0))
    push(sound(3000, 0.001))
    push(sound(100, 0.5))
    push(sound(2000, 0))
    expect(segments).toEqual([])
  })

  it('cuts speech with no pause at the longest time', () => {
    const { segments, push } = heard({ maxMs: 2000 })
    push(sound(5000, 0.2))
    expect(segments).toEqual([2000, 2000])
  })

  it('gives the speech that it has on `flush`, and nothing after `flush` with no speech', () => {
    const { segments, push, segmenter } = heard()
    push(sound(1000, 0.2))
    segmenter.flush()
    expect(segments).toEqual([1000])
    segmenter.flush()
    expect(segments).toEqual([1000])
  })
})
