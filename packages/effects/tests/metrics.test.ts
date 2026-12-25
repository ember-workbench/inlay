import { describe, expect, it } from 'vitest'
import { refuseMetrics } from '../src/index'

describe('refuseMetrics', () => {
  const asked: string[] = []
  const fetch = refuseMetrics(async input => {
    asked.push(String(input))
    return new Response('ok')
  })

  it('refuses the metrics of MediaPipe, and sends no request', async () => {
    await expect(fetch('https://odml.pa.googleapis.com/v1/log?key=x')).rejects.toThrow(TypeError)
    await expect(fetch(new Request('https://odml.pa.googleapis.com/v1/log'))).rejects.toThrow()
    expect(asked).toEqual([])
  })

  it('sends each other request', async () => {
    await fetch('https://huggingface.co/model.onnx')
    await fetch(new URL('/models/selfie.tflite', 'https://meet.example/'))
    expect(asked).toEqual([
      'https://huggingface.co/model.onnx',
      'https://meet.example/models/selfie.tflite',
    ])
    await fetch('/models/selfie.tflite')
    expect(asked.at(-1)).toBe('/models/selfie.tflite')
  })
})
