import assert from 'node:assert/strict'
import { test } from 'node:test'
import { liveStream, sentenceCase } from '../src/live.ts'
import type { StreamingRecognizer } from '../src/live.ts'

test('writes the capitals of the model as a sentence', () => {
  assert.equal(sentenceCase('BOARD REVIEW ON FRIDAY'), 'Board review on Friday')
  assert.equal(sentenceCase("I THINK I'M FREE"), "I think I'm free")
  assert.equal(sentenceCase(''), '')
})

/** A recognizer that hears one word for each push, and the end of a sentence on silence. */
function fakeRecognizer(): StreamingRecognizer & { resets: number } {
  let words: string[] = []
  let ended = false
  const fake = {
    resets: 0,
    createStream: () => ({
      acceptWaveform: ({ samples }: { samples: Float32Array }) => {
        if (samples[0] === 0) ended = words.length > 0
        else words.push(['BOARD', 'REVIEW', 'MONDAY'][words.length] ?? 'MORE')
      },
    }),
    isReady: () => false,
    decode: () => undefined,
    getResult: () => ({ text: words.join(' ') }),
    isEndpoint: () => ended,
    reset: () => {
      fake.resets += 1
      words = []
      ended = false
    },
  }
  return fake
}

test('gives the words so far, then the final text at the end of the sentence, and starts again', () => {
  const recognizer = fakeRecognizer()
  const stream = liveStream(recognizer)
  const speech = new Float32Array(1600).fill(0.3)
  const silence = new Float32Array(1600)
  assert.deepEqual(stream.push(speech), { text: 'Board', final: false })
  assert.deepEqual(stream.push(speech), { text: 'Board review', final: false })
  // The same words again: nothing new to send.
  assert.equal(stream.push(new Float32Array(0)), undefined)
  assert.deepEqual(stream.push(silence), { text: 'Board review', final: true })
  assert.equal(recognizer.resets, 1)
  assert.equal(stream.push(silence), undefined)
  assert.deepEqual(stream.push(speech), { text: 'Board', final: false })
})
