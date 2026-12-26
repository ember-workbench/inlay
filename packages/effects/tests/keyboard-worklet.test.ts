// The file of the audio thread, with the names of that thread as globals.
import { afterAll, beforeAll, expect, it, vi } from 'vitest'

type Processor = new () => {
  process(inputs: Float32Array[][], outputs: Float32Array[][]): boolean
}
const made = new Map<string, Processor>()

beforeAll(async () => {
  vi.stubGlobal('sampleRate', 48_000)
  vi.stubGlobal('AudioWorkletProcessor', class {})
  vi.stubGlobal('registerProcessor', (name: string, made_: Processor) => made.set(name, made_))
  await import('../src/keyboard-worklet.ts')
})
afterAll(() => void vi.unstubAllGlobals())

it('runs the filter on each block, and gives silence after the microphone ends', () => {
  const processor = new (made.get('inlay-keyboard')!)()
  const wave = (block: number) =>
    Float32Array.from({ length: 128 }, (_, i) => Math.sin((block * 128 + i) / 20) * 0.1)
  const loudest = (count: number, input: (block: number) => Float32Array[]) => {
    let most = 0
    for (let block = 0; block < count; block++) {
      const out = new Float32Array(128)
      expect(processor.process([input(block)], [[out]])).toBe(true)
      most = Math.max(...out.map(Math.abs))
    }
    return most
  }
  expect(loudest(100, block => [wave(block)])).toBeCloseTo(0.1, 1)
  expect(loudest(100, () => [])).toBeCloseTo(0, 4)
  // A node with no output has no work.
  expect(processor.process([[]], [[]])).toBe(true)
})
