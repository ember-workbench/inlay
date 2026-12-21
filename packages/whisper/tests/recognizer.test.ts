import { beforeEach, describe, expect, it, vi } from 'vitest'

const loads: unknown[][] = []
vi.mock('@huggingface/transformers', () => ({
  env: { backends: { onnx: {} } },
  pipeline: (...args: unknown[]) => {
    loads.push(args)
    return Promise.resolve(() => Promise.resolve({ text: ' heard ' }))
  },
}))

const { whisperRecognizer } = await import('../src/recognizer.ts')

describe('whisperRecognizer', () => {
  beforeEach(() => {
    loads.length = 0
  })

  it('limits the threads of the model when the configuration has `options.threads`', async () => {
    const recognize = whisperRecognizer({
      engine: 'whisper',
      language: 'en',
      options: { threads: 4 },
    })
    expect(await recognize(new Float32Array(16_000))).toBe(' heard ')
    expect(loads[0]?.[2]).toEqual({
      session_options: { intraOpNumThreads: 4, interOpNumThreads: 1 },
    })
  })

  it('leaves the threads to ONNX without `options.threads`, as in a browser', async () => {
    await whisperRecognizer({ engine: 'whisper', language: 'en' })(new Float32Array(16_000))
    expect(loads[0]?.[2]).toEqual({})
  })
})
