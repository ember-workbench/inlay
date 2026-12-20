import { describe, expect, it, vi } from 'vitest'
import { bestVoice, sentences, serverSpeaker } from '../src/speakers.ts'
import type { SetupSpeaker } from '../src/setup-voice.ts'

/** An audio context of the tests: each buffer "plays" until `end` is called. */
function fakeContext() {
  const played: number[] = []
  let ends: (() => void)[] = []
  const context = {
    state: 'running',
    resume: vi.fn(async () => undefined),
    destination: {},
    decodeAudioData: vi.fn(async (bytes: ArrayBuffer) => ({ id: new Uint8Array(bytes)[0] })),
    createAnalyser: () => ({
      fftSize: 512,
      connect: () => undefined,
      getFloatTimeDomainData: (samples: Float32Array) => samples.fill(0.2),
    }),
    createBufferSource() {
      const source = {
        buffer: undefined as { id: number } | undefined,
        onended: null as (() => void) | null,
        connect: () => undefined,
        start() {
          played.push(source.buffer!.id)
          ends.push(() => source.onended?.())
        },
        stop() {
          source.onended?.()
        },
      }
      return source
    },
  }
  return {
    context: context as unknown as AudioContext,
    played,
    end: () => {
      const all = ends
      ends = []
      for (const end of all) end()
    },
  }
}

const flush = async () => {
  for (let index = 0; index < 10; index++) await Promise.resolve()
}

/** A server that answers each sentence with one byte: its number. */
function fakeServer(fail = false) {
  const asked: { text: string; voice: string }[] = []
  const fetcher = vi.fn(async (_url: string, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body)) as { text: string; voice: string }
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

describe('serverSpeaker', () => {
  it('reads each sentence in the voice, and gets the next sentence while one plays', async () => {
    const { context, played, end } = fakeContext()
    const { asked, fetcher } = fakeServer()
    const speaker = serverSpeaker({
      url: 'https://talk.example/speak',
      voice: 'af_heart',
      fetch: fetcher,
      context: () => context,
    })
    const done = speaker.speak('Monday at ten works. Do you want an agenda?')
    await flush()
    expect(played).toEqual([1])
    expect(asked).toEqual([
      { text: 'Monday at ten works.', voice: 'af_heart' },
      { text: 'Do you want an agenda?', voice: 'af_heart' },
    ])
    expect(speaker.level?.()).toBeCloseTo(0.5)
    end()
    await flush()
    expect(played).toEqual([1, 2])
    end()
    await done
    expect(speaker.level?.()).toBe(0)
  })

  it('reads the reply with the fallback voice when the server fails', async () => {
    const { context } = fakeContext()
    const fallback = new FakeFallback()
    const speaker = serverSpeaker({
      url: 'https://talk.example/speak',
      voice: 'af_heart',
      fetch: fakeServer(true).fetcher,
      context: () => context,
      fallback,
    })
    await speaker.speak('One sentence. Two sentences.')
    expect(fallback.said).toEqual(['One sentence. Two sentences.'])
  })

  it('stops at once and reads no more sentences after cancel', async () => {
    const { context, played } = fakeContext()
    const { fetcher } = fakeServer()
    const speaker = serverSpeaker({
      url: 'https://talk.example/speak',
      voice: 'af_heart',
      fetch: fetcher,
      context: () => context,
    })
    const done = speaker.speak('One sentence here. Two sentences here. Three sentences here.')
    await flush()
    speaker.cancel()
    await done
    await flush()
    expect(played).toEqual([1])
  })
})
