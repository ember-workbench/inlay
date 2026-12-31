import { describe, expect, it } from 'vitest'
import { createTranscriber, transcriberAudio } from '@inlay-ts/core'
import type { TranscriptText } from '@inlay-ts/core'
import {
  registerWhisperTranscriber,
  spokenText,
  whisperModel,
  whisperTranscriber,
} from '../src/index.ts'
import type { WhisperDeps } from '../src/index.ts'

const track = {} as MediaStreamTrack
const speech = () => new Float32Array(16_000).fill(0.2)
const silence = () => new Float32Array(16_000)
const tick = () => new Promise(resolve => setTimeout(resolve))

/** The microphone and the model, in memory. */
function fakes(
  recognize: WhisperDeps['recognize'] = audio => Promise.resolve(`heard ${audio.length}`),
) {
  const log: string[] = []
  let give: ((audio: Float32Array) => void) | undefined
  const deps: WhisperDeps = {
    capture(_track, onAudio) {
      log.push('capture')
      give = onAudio
      return () => log.push('release')
    },
    recognize,
  }
  return { deps, log, hear: (audio: Float32Array) => give?.(audio) }
}

describe('the whisper transcriber', () => {
  it('gives a text that can change when the speech starts, and the final text of each sentence', async () => {
    const { deps, hear, log } = fakes()
    const texts: TranscriptText[] = []
    const transcriber = whisperTranscriber({ engine: 'whisper' }, deps)
    transcriber.start(track, text => texts.push(text))
    hear(speech())
    hear(silence())
    await tick()
    // The piece of speech and the piece of silence that ends it: 1 s each.
    expect(texts).toEqual([
      { text: '…', final: false },
      { text: 'heard 32000', final: true },
    ])
    transcriber.stop()
    expect(log).toEqual(['capture', 'release'])
  })

  it('gives no text for a segment with no words, and no text after a stop', async () => {
    let done: (text: string) => void = () => undefined
    const { deps, hear } = fakes(() => new Promise(resolve => (done = resolve)))
    const texts: TranscriptText[] = []
    const transcriber = whisperTranscriber({ engine: 'whisper' }, deps)
    transcriber.start(track, text => texts.push(text))
    hear(speech())
    hear(silence())
    // The model gets the segment after this tick. A `done` before it answers nothing.
    await tick()
    done(' [BLANK_AUDIO] ')
    await tick()
    expect(texts.filter(text => text.final)).toEqual([])
    hear(speech())
    hear(silence())
    await tick()
    transcriber.stop()
    done('late')
    await tick()
    expect(texts.filter(text => text.final)).toEqual([])
  })

  it('ends when the model fails, as when the device cannot load it', async () => {
    const { deps, hear, log } = fakes(() => Promise.reject(new Error('no model')))
    let ended = 0
    const transcriber = whisperTranscriber({ engine: 'whisper' }, deps)
    transcriber.start(
      track,
      () => undefined,
      () => ended++,
    )
    hear(speech())
    hear(silence())
    await tick()
    expect(ended).toBe(1)
    expect(log).toEqual(['capture', 'release'])
  })

  it('is the engine `whisper` of the registry, and its audio stays on the device', () => {
    const remove = registerWhisperTranscriber()
    try {
      expect(transcriberAudio({ engine: 'whisper' })).toBe('device')
      expect(typeof createTranscriber({ engine: 'whisper' }).start).toBe('function')
    } finally {
      remove()
    }
  })
})

describe('whisperModel', () => {
  it('is the English model for English and for no language, and the model of all languages for an other', () => {
    expect(whisperModel({ engine: 'whisper' })).toEqual({ model: 'Xenova/whisper-tiny.en' })
    expect(whisperModel({ engine: 'whisper', language: 'en-US' })).toEqual({
      model: 'Xenova/whisper-tiny.en',
    })
    expect(whisperModel({ engine: 'whisper', language: 'fr-CA' })).toEqual({
      model: 'Xenova/whisper-tiny',
      language: 'fr',
    })
    expect(whisperModel({ engine: 'whisper', options: { model: 'Xenova/whisper-base' } })).toEqual({
      model: 'Xenova/whisper-base',
    })
  })
})

describe('spokenText', () => {
  it('takes away the notes of the model about a sound that is not speech', () => {
    expect(spokenText(' Hello all. ')).toBe('Hello all.')
    expect(spokenText('[BLANK_AUDIO]')).toBe('')
    expect(spokenText('(music) [ Silence ]')).toBe('')
    expect(spokenText('Yes (laughs) no')).toBe('Yes no')
  })
})
