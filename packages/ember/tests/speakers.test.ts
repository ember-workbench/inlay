import { describe, expect, it, vi } from 'vitest'
import {
  bestVoice,
  browserSpeaker,
  sentenceFeed,
  sentences,
  serverSpeaker,
} from '../src/speakers.ts'
import type { SetupSpeaker } from '../src/setup-voice.ts'

/** An audio context of the tests: each buffer lasts 1 s, and `at(s)` moves its clock. */
function fakeContext() {
  const started: { id: number; at: number }[] = []
  const live = new Set<{ onended: (() => void) | null; end: number }>()
  let now = 0
  const context = {
    state: 'running',
    get currentTime() {
      return now
    },
    resume: vi.fn(async () => undefined),
    destination: {},
    decodeAudioData: vi.fn(async (bytes: ArrayBuffer) => ({
      id: new Uint8Array(bytes)[0],
      duration: 1,
    })),
    createAnalyser: () => ({
      fftSize: 512,
      connect: () => undefined,
      getFloatTimeDomainData: (samples: Float32Array) => samples.fill(0.2),
    }),
    createBufferSource() {
      const source = {
        buffer: undefined as { id: number; duration: number } | undefined,
        onended: null as (() => void) | null,
        end: 0,
        connect: () => undefined,
        start(at = 0) {
          started.push({ id: source.buffer!.id, at })
          source.end = at + source.buffer!.duration
          live.add(source)
        },
        stop() {
          live.delete(source)
          source.onended?.()
        },
      }
      return source
    },
  }
  return {
    context: context as unknown as AudioContext,
    started,
    /** Moves the clock to `time` s, and ends each buffer that ended by then. */
    at(time: number) {
      now = time
      for (const source of [...live])
        if (source.end <= time) {
          live.delete(source)
          source.onended?.()
        }
    },
  }
}

const flush = async () => {
  for (let index = 0; index < 60; index++) await Promise.resolve()
}

/** A server that answers each sentence with one byte: its number. */
function fakeServer(fail = false) {
  const asked: { text: string; voice: string; speed: number }[] = []
  const fetcher = vi.fn(async (_url: string, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body)) as { text: string; voice: string; speed: number }
    asked.push(body)
    if (fail) return new Response('', { status: 500 })
    return new Response(new Uint8Array([asked.length]))
  })
  return { asked, fetcher: fetcher as unknown as typeof fetch }
}

class FakeFallback implements SetupSpeaker {
  said: string[] = []
  speak(text: string) {
    this.said.push(text)
    return Promise.resolve()
  }
  cancel = vi.fn()
}

describe('sentences', () => {
  it('cuts a reply into sentences, and keeps a short sentence with the next one', () => {
    expect(sentences('Monday at ten works. Do you want an agenda? Yes!  Good.')).toEqual([
      'Monday at ten works.',
      'Do you want an agenda?',
      'Yes! Good.',
    ])
    expect(sentences('  ')).toEqual([])
    expect(sentences('No end mark')).toEqual(['No end mark'])
  })
})

describe('bestVoice', () => {
  const voice = (name: string, lang: string, localService = true) =>
    ({ name, lang, localService, default: false, voiceURI: name }) as SpeechSynthesisVoice
  it('takes a natural voice of the language of the page over the default robotic one', () => {
    const voices = [
      voice('Fred', 'en-US'),
      voice('Samantha', 'en-US'),
      voice('Samantha (Enhanced)', 'en-US'),
      voice('Google français', 'fr-FR', false),
      voice('Microsoft Aria Online (Natural) - English (United States)', 'en-US', false),
    ]
    expect(bestVoice(voices, 'en-US')?.name).toBe(
      'Microsoft Aria Online (Natural) - English (United States)',
    )
    expect(bestVoice(voices.slice(0, 3), 'en')?.name).toBe('Samantha (Enhanced)')
    expect(bestVoice(voices, 'fr')?.name).toBe('Google français')
    expect(bestVoice([], 'en')).toBeUndefined()
  })
})

describe('sentenceFeed', () => {
  it('gives each finished sentence of a reply that grows, and the rest at the end', () => {
    const feed = sentenceFeed()
    expect(feed.take('Monday at ten', false)).toEqual([])
    expect(feed.take('Monday at ten works for both. Do you', false)).toEqual([
      'Monday at ten works for both.',
    ])
    expect(feed.take('Monday at ten works for both. Do you want an agenda? Add', false)).toEqual([
      'Do you want an agenda?',
    ])
    expect(feed.take('Monday at ten works for both. Do you want an agenda? Add it', true)).toEqual([
      'Add it',
    ])
  })

  it('cuts the first sentence at its first comma, so the voice starts sooner', () => {
    const feed = sentenceFeed()
    expect(feed.take('I set up the Throughline weekly, on Thursday at ten', false)).toEqual([
      'I set up the Throughline weekly,',
    ])
    expect(feed.take('I set up the Throughline weekly, on Thursday at ten. Next', false)).toEqual([
      'on Thursday at ten.',
    ])
    // A comma after one or two words is no place to stop.
    expect(sentenceFeed().take('Yes, Monday works for all of them.', true)).toEqual([
      'Yes, Monday works for all of them.',
    ])
  })

  it('with no comma, reads the first 5 words of a long first sentence at once', () => {
    const feed = sentenceFeed()
    expect(feed.take('I have set the meeting for Thursday', false)).toEqual([])
    expect(feed.take('I have set the meeting for Thursday at ten', false)).toEqual([
      'I have set the meeting',
    ])
    expect(feed.take('I have set the meeting for Thursday at ten with three items.', true)).toEqual(
      ['for Thursday at ten with three items.'],
    )
    // The whole reply at once: the same cut.
    expect(
      sentenceFeed().take('I have set the meeting for Thursday at ten with three items.', true),
    ).toEqual(['I have set the meeting', 'for Thursday at ten with three items.'])
    // A short first sentence stays whole.
    expect(sentenceFeed().take('Monday at ten works for both.', true)).toEqual([
      'Monday at ten works for both.',
    ])
  })
})

describe('serverSpeaker', () => {
  const options = (context: AudioContext, fetcher: typeof fetch, fallback?: SetupSpeaker) => ({
    url: 'https://talk.example/speak',
    voice: 'af_heart',
    speed: 1.1,
    fetch: fetcher,
    context: () => context,
    fallback,
  })

  it('loads the short words one time, says one at once, and starts the reply after it', async () => {
    const clock = fakeContext()
    const { asked, fetcher } = fakeServer()
    const speaker = serverSpeaker(options(clock.context, fetcher))
    speaker.prepare?.()
    speaker.prepare?.()
    await flush()
    expect(asked.map(body => body.text)).toEqual(['Okay.', 'Got it.', 'Sure.', 'Right.'])
    speaker.acknowledge?.()
    expect(clock.started).toHaveLength(1)
    expect(clock.started[0]?.at).toBe(0)
    void speaker.speak('Monday at ten works.')
    await flush()
    // The reply starts at the end of the short word (1 s), not over it.
    expect(clock.started[1]?.at).toBe(1)
  })

  it('reads each sentence at the speed, and starts each one when the one before it ends', async () => {
    const clock = fakeContext()
    const { asked, fetcher } = fakeServer()
    const speaker = serverSpeaker(options(clock.context, fetcher))
    let ended = false
    void speaker.speak('Monday at ten works. Do you want an agenda?').then(() => (ended = true))
    await flush()
    expect(asked).toEqual([
      { text: 'Monday at ten works.', voice: 'af_heart', speed: 1.1 },
      { text: 'Do you want an agenda?', voice: 'af_heart', speed: 1.1 },
    ])
    // No gap: the second sentence starts at the end of the first.
    expect(clock.started).toEqual([
      { id: 1, at: 0 },
      { id: 2, at: 1 },
    ])
    expect(speaker.level?.()).toBeCloseTo(0.5)
    clock.at(1)
    await flush()
    expect(ended).toBe(false)
    clock.at(2)
    await flush()
    expect(ended).toBe(true)
    expect(speaker.level?.()).toBe(0)
  })

  it('reads a reply while it grows: the first sentence before the agent ends', async () => {
    const clock = fakeContext()
    const { asked, fetcher } = fakeServer()
    const speaker = serverSpeaker(options(clock.context, fetcher))
    const stream = speaker.open!()
    stream.update('Monday at ten works. Do')
    await flush()
    expect(asked.map(ask => ask.text)).toEqual(['Monday at ten works.'])
    expect(clock.started).toEqual([{ id: 1, at: 0 }])
    stream.update('Monday at ten works. Do you want an agenda?')
    stream.close()
    await flush()
    expect(asked.map(ask => ask.text)).toEqual(['Monday at ten works.', 'Do you want an agenda?'])
    clock.at(2)
    await stream.done
  })

  it('reads the rest with the fallback voice when the server fails', async () => {
    const { context } = fakeContext()
    const fallback = new FakeFallback()
    const speaker = serverSpeaker(options(context, fakeServer(true).fetcher, fallback))
    await speaker.speak('One sentence here. Two sentences here.')
    expect(fallback.said).toEqual(['One sentence here. Two sentences here.'])
  })

  it('ends the reading when the fallback voice fails too', async () => {
    const { context } = fakeContext()
    const fallback: SetupSpeaker = {
      speak: () => Promise.reject(new Error('No voice.')),
      cancel: () => undefined,
    }
    const speaker = serverSpeaker(options(context, fakeServer(true).fetcher, fallback))
    const end = speaker.speak('One sentence here.').then(() => 'ended')
    const late = new Promise(resolve => setTimeout(() => resolve('late'), 50))
    expect(await Promise.race([end, late])).toBe('ended')
  })

  it('stops at once and reads no more sentences after cancel', async () => {
    const clock = fakeContext()
    const { fetcher } = fakeServer()
    const speaker = serverSpeaker(options(clock.context, fetcher))
    const stream = speaker.open!()
    stream.update('One sentence here. Two sentences here. Three')
    await flush()
    speaker.cancel()
    stream.update('One sentence here. Two sentences here. Three sentences here.')
    stream.close()
    await stream.done
    await flush()
    expect(clock.started.map(start => start.id)).toEqual([1, 2])
    expect(speaker.level?.()).toBe(0)
  })
})

describe('browserSpeaker', () => {
  it('reads each piece of a reply that grows, a little faster than normal', async () => {
    const spoken: { text: string; rate: number }[] = []
    class Utterance {
      rate = 1
      voice: unknown = null
      onend: (() => void) | null = null
      onerror: (() => void) | null = null
      onboundary: (() => void) | null = null
      readonly text: string
      constructor(text: string) {
        this.text = text
      }
    }
    const queue: Utterance[] = []
    const synthesis = {
      getVoices: () => [],
      speak: (utterance: Utterance) => {
        spoken.push({ text: utterance.text, rate: utterance.rate })
        queue.push(utterance)
      },
      cancel: vi.fn(),
    }
    const speaker = browserSpeaker(
      synthesis as unknown as SpeechSynthesis,
      Utterance as unknown as typeof SpeechSynthesisUtterance,
      'en',
    )!
    const stream = speaker.open!()
    stream.update('Monday at ten works. Do')
    stream.update('Monday at ten works. Do you want an agenda?')
    stream.close()
    expect(spoken).toEqual([
      { text: 'Monday at ten works.', rate: 1.1 },
      { text: 'Do you want an agenda?', rate: 1.1 },
    ])
    let ended = false
    void stream.done.then(() => (ended = true))
    queue[0]!.onend?.()
    await flush()
    expect(ended).toBe(false)
    queue[1]!.onend?.()
    await flush()
    expect(ended).toBe(true)
  })
})
