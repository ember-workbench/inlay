import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { registerTranscriber } from '@inlay-ts/core'
import type { Transcriber, TranscriptText } from '@inlay-ts/core'
import { Dictation } from '../src/dictation.ts'
import { VOICE_ERRORS } from '../src/setup-voice.ts'

/** A transcriber of the tests: `say` gives it text, as a person who talks. */
class FakeEngine implements Transcriber {
  static last: FakeEngine | undefined
  onText: ((text: TranscriptText) => void) | undefined
  onEnd: (() => void) | undefined
  stopped = false
  start(_track: MediaStreamTrack, onText: (text: TranscriptText) => void, onEnd?: () => void) {
    FakeEngine.last = this
    this.onText = onText
    this.onEnd = onEnd
  }
  stop() {
    this.stopped = true
  }
  say(text: string, final = true) {
    this.onText?.({ text, final })
  }
}

class FakeTrack {
  stopped = false
  stop() {
    this.stopped = true
  }
}

function fakeMicrophone() {
  const track = new FakeTrack()
  const stream = {
    getAudioTracks: () => [track],
    getTracks: () => [track],
  } as unknown as MediaStream
  return { track, open: vi.fn(async () => stream) }
}

let removers: (() => void)[] = []

beforeEach(() => {
  FakeEngine.last = undefined
  removers = [
    registerTranscriber('dictation-fake', { audio: 'host', create: () => new FakeEngine() }),
    registerTranscriber('dictation-broken', {
      audio: 'device',
      create: () => {
        throw new Error('No engine.')
      },
    }),
  ]
})

afterEach(() => {
  for (const remove of removers) remove()
})

describe('Dictation', () => {
  it('shows the words as the person talks, and Stop keeps them', async () => {
    const microphone = fakeMicrophone()
    const dictation = new Dictation({
      transcription: [{ engine: 'dictation-broken' }, { engine: 'dictation-fake' }],
      microphone: microphone.open,
    })
    await dictation.start()
    expect(dictation.state).toBe('listening')
    expect(dictation.audio).toBe('host')

    FakeEngine.last!.say('Design review tomorrow')
    FakeEngine.last!.say('at 2', false)
    expect(dictation.text).toBe('Design review tomorrow at 2')
    FakeEngine.last!.say('at 2 pm')
    expect(dictation.text).toBe('Design review tomorrow at 2 pm')

    dictation.stop()
    expect(dictation.state).toBe('off')
    expect(dictation.text).toBe('Design review tomorrow at 2 pm')
    expect(microphone.track.stopped).toBe(true)
    expect(FakeEngine.last!.stopped).toBe(true)
    // The engine says no more after Stop.
    FakeEngine.last!.say('more')
    expect(dictation.text).toBe('Design review tomorrow at 2 pm')
  })

  it('starts each run with no words', async () => {
    const dictation = new Dictation({
      transcription: { engine: 'dictation-fake' },
      microphone: fakeMicrophone().open,
    })
    await dictation.start()
    FakeEngine.last!.say('First')
    dictation.stop()
    await dictation.start()
    expect(dictation.text).toBe('')
  })

  it('fails with a message when the microphone is blocked', async () => {
    const dictation = new Dictation({
      transcription: { engine: 'dictation-fake' },
      microphone: () => Promise.reject(new Error('NotAllowedError')),
    })
    await dictation.start()
    expect(dictation.state).toBe('failed')
    expect(dictation.error).toBe(VOICE_ERRORS.microphone)
  })

  it('fails with a message when no engine starts', async () => {
    const microphone = fakeMicrophone()
    const dictation = new Dictation({
      transcription: { engine: 'dictation-broken' },
      microphone: microphone.open,
    })
    await dictation.start()
    expect(dictation.state).toBe('failed')
    expect(dictation.error).toBe(VOICE_ERRORS.engine)
    expect(microphone.track.stopped).toBe(true)
  })

  it('goes to the next engine when an engine ends', async () => {
    let made = 0
    const remove = registerTranscriber('dictation-ends', {
      audio: 'device',
      create: () => {
        made++
        return new FakeEngine()
      },
    })
    const dictation = new Dictation({
      transcription: [{ engine: 'dictation-ends' }, { engine: 'dictation-fake' }],
      microphone: fakeMicrophone().open,
    })
    await dictation.start()
    const first = FakeEngine.last!
    first.say('Hello')
    first.onEnd?.()
    expect(made).toBe(1)
    expect(dictation.state).toBe('listening')
    expect(dictation.audio).toBe('host')
    expect(first.stopped).toBe(true)
    FakeEngine.last!.say('again')
    expect(dictation.text).toBe('Hello again')
    remove()
  })

  it('reads the level of the microphone while it listens, and stops at Stop', async () => {
    vi.useFakeTimers()
    let level = 0
    let stopped = false
    const dictation = new Dictation({
      transcription: { engine: 'dictation-fake' },
      microphone: fakeMicrophone().open,
      meter: () => ({
        read: () => level,
        stop: () => {
          stopped = true
        },
      }),
    })
    await dictation.start()
    expect(dictation.level).toBe(0)
    level = 0.6
    vi.advanceTimersByTime(100)
    expect(dictation.level).toBe(0.6)
    dictation.stop()
    expect(stopped).toBe(true)
    expect(dictation.level).toBe(0)
    level = 0.9
    vi.advanceTimersByTime(100)
    expect(dictation.level).toBe(0)
    vi.useRealTimers()
  })

  it('opens the microphone that the person chose', async () => {
    const microphone = fakeMicrophone()
    const dictation = new Dictation({
      transcription: { engine: 'dictation-fake' },
      microphone: microphone.open,
    })
    await dictation.start('mic-2')
    expect(microphone.open).toHaveBeenLastCalledWith('mic-2')
    await dictation.start()
    expect(microphone.open).toHaveBeenLastCalledWith(undefined)
  })
})
