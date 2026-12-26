// The engine with Web Audio in memory: each node is a fake that keeps its connections. The
// end-to-end test runs the real one (e2e/tests/keyboard-sound.spec.ts).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { keyboardEngine } from '../src/index.ts'

class FakeTrack extends EventTarget {
  readyState = 'live'
  stop = vi.fn(() => {
    this.readyState = 'ended'
  })
}

class FakeNode extends EventTarget {
  to: FakeNode[] = []
  constructor(readonly name: string) {
    super()
  }
  connect(next: FakeNode) {
    this.to.push(next)
    return next
  }
  disconnect() {
    this.to = []
  }
}

let contexts: FakeContext[]
let starts: boolean
let tracks: FakeTrack[]
let broken: string | undefined

class FakeContext extends EventTarget {
  state = 'suspended'
  modules: string[] = []
  source = new FakeNode('microphone')
  out = Object.assign(new FakeNode('out'), { stream: { getAudioTracks: () => tracks } })
  audioWorklet = {
    addModule: async (url: string) => {
      if (broken) throw new Error(broken)
      this.modules.push(url)
    },
  }
  constructor() {
    super()
    contexts.push(this)
  }
  resume = vi.fn(async () => {
    if (!starts) await new Promise(() => undefined)
    this.state = 'running'
  })
  close = vi.fn(async () => {
    this.state = 'closed'
  })
  createMediaStreamSource = () => this.source
  createMediaStreamDestination = () => this.out
}

beforeEach(() => {
  vi.useFakeTimers()
  contexts = []
  starts = true
  broken = undefined
  tracks = [new FakeTrack()]
  vi.stubGlobal('AudioContext', FakeContext)
  vi.stubGlobal(
    'AudioWorkletNode',
    class extends FakeNode {
      constructor(_context: unknown, name: string) {
        super(name)
      }
    },
  )
  vi.stubGlobal('MediaStream', class {})
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

const start = (microphone = new FakeTrack()) =>
  keyboardEngine({ worklet: '/keyboard.js' }).start(microphone as unknown as MediaStreamTrack)

describe('keyboardEngine', () => {
  it('makes no audio context before the first start', async () => {
    const engine = keyboardEngine({ worklet: '/keyboard.js' })
    expect(contexts).toEqual([])
    await engine.start(new FakeTrack() as unknown as MediaStreamTrack)
    expect(contexts).toHaveLength(1)
    expect(contexts[0]!.modules).toEqual(['/keyboard.js'])
  })

  it('gives the microphone through the filter as a new track, until it stops', async () => {
    const microphone = new FakeTrack()
    const run = await start(microphone)
    const [context] = contexts
    expect(run.track).toBe(tracks[0])
    expect(context!.source.to.map(node => node.name)).toEqual(['inlay-keyboard'])
    expect(context!.source.to[0]!.to).toEqual([context!.out])
    run.stop()
    run.stop()
    expect(context!.close).toHaveBeenCalledTimes(1)
    expect(tracks[0]!.readyState).toBe('ended')
    expect(microphone.stop).not.toHaveBeenCalled()
  })

  it('ends with the microphone, also when that ended before the start', async () => {
    const microphone = new FakeTrack()
    await start(microphone)
    microphone.dispatchEvent(new Event('ended'))
    expect(contexts[0]!.close).toHaveBeenCalledTimes(1)
    const ended = new FakeTrack()
    ended.stop()
    await start(ended)
    expect(contexts[1]!.close).toHaveBeenCalledTimes(1)
  })

  it('refuses when the filter does not load, and closes the audio', async () => {
    broken = 'no file'
    await expect(start()).rejects.toThrow('no file')
    expect(contexts[0]!.close).toHaveBeenCalledTimes(1)
  })

  it('refuses when the browser does not start the audio, so the call is never silent', async () => {
    starts = false
    const refused = expect(start()).rejects.toThrow('The browser did not start its audio.')
    await vi.advanceTimersByTimeAsync(3000)
    await refused
    expect(contexts[0]!.close).toHaveBeenCalledTimes(1)
  })

  it('refuses when Web Audio gives no track', async () => {
    tracks = []
    await expect(start()).rejects.toThrow('Web Audio gives no audio track.')
    expect(contexts[0]!.close).toHaveBeenCalledTimes(1)
  })

  it('gives the plain microphone when the filter fails during a run', async () => {
    await start()
    const [context] = contexts
    const [filter] = context!.source.to
    filter!.dispatchEvent(new Event('processorerror'))
    expect(filter!.to).toEqual([])
    expect(context!.source.to).toContain(context!.out)
  })

  it('starts the audio again after the browser stopped it', async () => {
    const run = await start()
    const [context] = contexts
    context!.dispatchEvent(new Event('statechange'))
    expect(context!.resume).toHaveBeenCalledTimes(1)
    context!.state = 'suspended'
    context!.dispatchEvent(new Event('statechange'))
    expect(context!.resume).toHaveBeenCalledTimes(2)
    run.stop()
    context!.state = 'suspended'
    context!.dispatchEvent(new Event('statechange'))
    expect(context!.resume).toHaveBeenCalledTimes(2)
  })
})
