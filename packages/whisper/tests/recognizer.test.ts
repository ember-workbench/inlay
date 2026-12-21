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
      revision: '79fb389fc764e7c395bd330e9531d9d32ada7049',
      session_options: { intraOpNumThreads: 4, interOpNumThreads: 1 },
    })
  })

  it('leaves the threads to ONNX without `options.threads`, as in a browser', async () => {
    await whisperRecognizer({ engine: 'whisper', language: 'en' })(new Float32Array(16_000))
    expect(loads[0]?.[2]).toEqual({ revision: '79fb389fc764e7c395bd330e9531d9d32ada7049' })
  })

  it('loads one model for all the languages, so a page cannot fill the memory with languages', async () => {
    const audio = new Float32Array(16_000)
    await whisperRecognizer({ engine: 'whisper', language: 'fr' })(audio)
    await whisperRecognizer({ engine: 'whisper', language: 'de' })(audio)
    await whisperRecognizer({ engine: 'whisper', language: 'es' })(audio)
    expect(loads.map(load => load[1])).toEqual(['Xenova/whisper-tiny'])
    // The model is pinned to one commit: a change of the model on the hub does not load.
    expect(loads[0]?.[2]).toEqual({ revision: '5332fcc35e32a33b86612b9a57a89be7906102b1' })
  })
})
