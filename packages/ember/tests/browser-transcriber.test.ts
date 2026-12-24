import { describe, expect, it, vi } from 'vitest'
import { createTranscriber, transcriberAudio, TRANSCRIBERS } from '@inlay-ts/core'
import type { TranscriptText } from '@inlay-ts/core'
import { browserTranscriber, ensureBrowserTranscriber } from '../src/browser-transcriber.ts'
import type { SpeechRecognitionLike } from '../src/browser-transcriber.ts'

/** The speech recognition of a browser, in memory. */
class FakeRecognition implements SpeechRecognitionLike {
  static made: FakeRecognition[] = []
  lang = ''
  continuous = false
  interimResults = false
  onresult: SpeechRecognitionLike['onresult'] = null
  onend: SpeechRecognitionLike['onend'] = null
  onerror: SpeechRecognitionLike['onerror'] = null
  onstart: SpeechRecognitionLike['onstart'] = null
  starts = 0
  stopped = false

  constructor() {
    FakeRecognition.made.push(this)
  }

  start() {
    this.starts++
  }

  stop() {
    this.stopped = true
  }

  /** The browser gives its results from `resultIndex`. */
  hear(resultIndex: number, results: [text: string, final: boolean][]) {
    this.onresult?.({
      resultIndex,
      results: results.map(([transcript, isFinal]) => Object.assign([{ transcript }], { isFinal })),
    })
  }
}

const track = {} as MediaStreamTrack

function started(language?: string) {
  FakeRecognition.made = []
  const texts: TranscriptText[] = []
  const transcriber = browserTranscriber({ engine: 'browser', language }, FakeRecognition)
  transcriber.start(track, text => texts.push(text))
  return { transcriber, texts, recognition: FakeRecognition.made[0]! }
}

describe('the browser transcriber', () => {
  it('ends when the browser gives no sign in 5 seconds, as a browser with no speech service', () => {
    vi.useFakeTimers()
    try {
      FakeRecognition.made = []
      let ended = 0
      const transcriber = browserTranscriber({ engine: 'browser' }, FakeRecognition)
      transcriber.start(
        track,
        () => undefined,
        () => ended++,
      )
      vi.advanceTimersByTime(4999)
      expect(ended).toBe(0)
      vi.advanceTimersByTime(1)
      expect(ended).toBe(1)
      expect(FakeRecognition.made[0]!.stopped).toBe(true)
    } finally {
      vi.useRealTimers()
    }
  })

  it('continues when the recognition starts in that time, and a stop ends the wait', () => {
    vi.useFakeTimers()
    try {
      FakeRecognition.made = []
      let ended = 0
      const first = browserTranscriber({ engine: 'browser' }, FakeRecognition)
      first.start(
        track,
        () => undefined,
        () => ended++,
      )
      FakeRecognition.made[0]!.onstart?.()
      const second = browserTranscriber({ engine: 'browser' }, FakeRecognition)
      second.start(
        track,
        () => undefined,
        () => ended++,
      )
      second.stop()
      vi.advanceTimersByTime(60_000)
      expect(ended).toBe(0)
    } finally {
      vi.useRealTimers()
    }
  })

  it('listens without end, with interim results, in the language of the configuration', () => {
    const { recognition } = started('fr-CA')
    expect(recognition.continuous).toBe(true)
    expect(recognition.interimResults).toBe(true)
    expect(recognition.lang).toBe('fr-CA')
    expect(recognition.starts).toBe(1)
    expect(started().recognition.lang).toBe('')
  })

  it('gives each new result as a text, and ignores the results that it gave before', () => {
    const { recognition, texts } = started()
    recognition.hear(0, [['Hel', false]])
    recognition.hear(0, [[' Hello all ', true]])
    recognition.hear(1, [
      ['Hello all', true],
      ['Next', false],
      ['  ', false],
    ])
    expect(texts).toEqual([
      { text: 'Hel', final: false },
      { text: 'Hello all', final: true },
      { text: 'Next', final: false },
    ])
  })

  it('starts again when the browser ends the recognition, until it stops', () => {
    const { recognition, transcriber, texts } = started()
    recognition.onend?.()
    expect(recognition.starts).toBe(2)
    transcriber.stop()
    expect(recognition.stopped).toBe(true)
    recognition.onend?.()
    expect(recognition.starts).toBe(2)
    recognition.hear(0, [['Late', true]])
    expect(texts).toEqual([])
  })

  it('starts again after a silence, and stops for good after an other error', () => {
    FakeRecognition.made = []
    let ends = 0
    const transcriber = browserTranscriber({ engine: 'browser' }, FakeRecognition)
    transcriber.start(
      track,
      () => {},
      () => ends++,
    )
    const recognition = FakeRecognition.made[0]!
    recognition.onerror?.({ error: 'no-speech' })
    recognition.onend?.()
    expect(recognition.starts).toBe(2)
    expect(ends).toBe(0)
    // The user refused the microphone: a new start gives the same error, without end.
    recognition.onerror?.({ error: 'not-allowed' })
    recognition.onend?.()
    expect(recognition.starts).toBe(2)
    expect(recognition.stopped).toBe(true)
    expect(ends).toBe(1)
  })

  it('says when the browser has no speech recognition', () => {
    expect(() => browserTranscriber({ engine: 'browser' }, undefined)).toThrow(/speech/)
  })

  it('is the engine `browser`, which sends the audio to a third party', () => {
    ensureBrowserTranscriber()
    ensureBrowserTranscriber()
    expect(TRANSCRIBERS()).toContain('browser')
    expect(transcriberAudio({ engine: 'browser' })).toBe('third-party')
    expect(() => createTranscriber({ engine: 'browser' })).toThrow(/allowThirdParty/)
  })
})
