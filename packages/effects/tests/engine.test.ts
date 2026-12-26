// The engine with a browser in memory: the video, the canvases and the model are fakes that keep
// each call. The render tests of the call use the real engine of the app.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { blurEngine } from '../src/index.ts'
import type { Background } from '../src/index.ts'

type Mask = { width: number; height: number; getAsFloat32Array(): Float32Array }

const model = vi.hoisted(() => ({
  /** The delegates that the engine asked for. */
  asked: [] as string[],
  fail: new Set<string>(),
  stamps: [] as number[],
  masks: undefined as unknown,
  broken: false,
  options: undefined as unknown,
  files: undefined as unknown,
}))
vi.mock('@mediapipe/tasks-vision', () => ({
  ImageSegmenter: {
    createFromOptions: async (files: unknown, options: { baseOptions: { delegate: string } }) => {
      const { delegate } = options.baseOptions
      model.files = files
      model.options = options
      model.asked.push(delegate)
      if (model.fail.has(delegate)) throw new Error(`no ${delegate}`)
      return {
        segmentForVideo(_: unknown, stamp: number, read: (result: unknown) => void) {
          if (model.broken) throw new Error('no segments')
          model.stamps.push(stamp)
          read({ confidenceMasks: model.masks })
        },
      }
    },
  },
}))

const mask = (width: number, height: number): Mask => ({
  width,
  height,
  getAsFloat32Array: () => new Float32Array(width * height).fill(1),
})

class FakeTrack extends EventTarget {
  readyState = 'live'
  stop = vi.fn(() => {
    this.readyState = 'ended'
  })
}

/** The calls of each canvas, in the order of the canvases. */
let canvases: { size: () => string; calls: string[] }[]
let video: {
  videoWidth: number
  videoHeight: number
  readyState: number
  srcObject: unknown
  play: () => Promise<void>
}
let filter: boolean
let context2d: boolean
let tracks: FakeTrack[]
let rates: number[]
/** The images that the engine asked for, and the ones that do not load. */
let images: { src: string; crossOrigin: string | undefined }[]
let missing: boolean

function fakeCanvas() {
  const element = {
    kind: `canvas ${canvases.length}`,
    width: 0,
    height: 0,
    captureStream: (rate: number) => {
      rates.push(rate)
      return { getVideoTracks: () => tracks }
    },
    getContext: () => (context2d ? context : null),
  }
  const calls: string[] = []
  const context = {
    ...(filter ? { filter: 'none' } : {}),
    globalCompositeOperation: 'source-over',
    drawImage(source: { kind?: string }, ...place: number[]) {
      const how = filter && context.filter !== 'none' ? ` ${context.filter}` : ''
      calls.push(
        `${context.globalCompositeOperation} ${source.kind ?? 'video'} ${place.join()}${how}`,
      )
    },
    createImageData: (width: number, height: number) => {
      calls.push(`image ${width}x${height}`)
      return { data: new Uint8ClampedArray(width * height * 4) }
    },
    putImageData: (image: { data: Uint8ClampedArray }) => calls.push(`mask ${image.data[3]}`),
  } as { filter?: string; globalCompositeOperation: string } & Record<string, unknown>
  canvases.push({ size: () => `${element.width}x${element.height}`, calls })
  return element
}

beforeEach(() => {
  vi.useFakeTimers()
  canvases = []
  filter = true
  context2d = true
  tracks = [new FakeTrack()]
  rates = []
  images = []
  missing = false
  vi.stubGlobal(
    'Image',
    class {
      kind = 'image'
      src = ''
      crossOrigin: string | undefined
      naturalWidth = 400
      naturalHeight = 100
      constructor() {
        images.push(this)
      }
      decode = async () => {
        if (missing) throw new Error('no image')
      }
    },
  )
  video = {
    videoWidth: 200,
    videoHeight: 100,
    readyState: 4,
    srcObject: undefined,
    play: () => Promise.resolve(),
  }
  Object.assign(model, { asked: [], stamps: [], masks: [mask(2, 1), mask(4, 2)], broken: false })
  model.fail.clear()
  vi.stubGlobal('document', {
    createElement: (name: string) => (name === 'video' ? video : fakeCanvas()),
  })
  vi.stubGlobal(
    'MediaStream',
    class {
      constructor(readonly tracks: unknown[]) {}
    },
  )
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

const FILES = { wasmLoaderPath: '/a.js', wasmBinaryPath: '/a.wasm', model: '/m.tflite' }
const start = (
  level: Background = 'strong',
  camera = new FakeTrack(),
  engine = blurEngine(FILES),
) => engine.start(camera as unknown as MediaStreamTrack, level)

describe('the model', () => {
  it('loads one time for two runs, with the files of the host', async () => {
    const engine = blurEngine(FILES)
    await start('light', undefined, engine)
    await start('strong', undefined, engine)
    expect(model.asked).toEqual(['GPU'])
    expect(model.files).toEqual({ wasmLoaderPath: '/a.js', wasmBinaryPath: '/a.wasm' })
    expect(model.options).toMatchObject({ baseOptions: { modelAssetPath: '/m.tflite' } })
  })

  it('takes the processor when the browser has no WebGL', async () => {
    model.fail.add('GPU')
    await start()
    expect(model.asked).toEqual(['GPU', 'CPU'])
  })

  it('loads again at the next start after a load that failed', async () => {
    model.fail.add('GPU').add('CPU')
    const engine = blurEngine(FILES)
    await expect(start('light', undefined, engine)).rejects.toThrow('no CPU')
    model.fail.clear()
    await start('light', undefined, engine)
    expect(model.asked).toEqual(['GPU', 'CPU', 'GPU'])
  })

  it('gets a larger time at each frame, also when the clock does not move', async () => {
    const engine = blurEngine(FILES)
    await Promise.all([start('light', undefined, engine), start('light', undefined, engine)])
    const [first, second] = model.stamps
    expect(model.stamps).toHaveLength(2)
    expect(second).toBeGreaterThan(first!)
  })
})

describe('a frame', () => {
  it('is the blurred picture, then the person cut by the mask', async () => {
    const run = await start()
    const [out, person, cut] = canvases
    expect(run.track).toBe(tracks[0])
    expect([out!.size(), person!.size(), cut!.size()]).toEqual(['200x100', '200x100', '4x2'])
    expect(out!.calls).toEqual([
      'source-over video 0,0,200,100 blur(3px)',
      'source-over canvas 1 0,0',
    ])
    expect(cut!.calls).toEqual(['image 4x2', 'mask 255'])
    expect(person!.calls).toEqual([
      'source-over video 0,0,200,100',
      'destination-in canvas 2 0,0,200,100',
    ])
  })

  it('has the person from the only mask, and makes a new mask when its size changes', async () => {
    model.masks = [mask(3, 3)]
    await start()
    vi.advanceTimersByTime(1000 / 24)
    expect(canvases).toHaveLength(3)
    model.masks = [mask(3, 4)]
    vi.advanceTimersByTime(1000 / 24)
    model.masks = [mask(5, 4)]
    vi.advanceTimersByTime(1000 / 24)
    expect(canvases.slice(2).map(({ size }) => size())).toEqual(['3x3', '3x4', '5x4'])
  })

  it.each([[undefined], [[]]])('has no person when the masks are %j', async masks => {
    model.masks = masks
    await start('light')
    expect(canvases).toHaveLength(2)
    expect(canvases[0]!.calls).toEqual(['source-over video 0,0,200,100 blur(1px)'])
  })

  it('is the image, cut to the shape of the picture, then the person', async () => {
    await start({ image: 'https://host.example/office.jpg' })
    const [out, , behind] = canvases
    expect(images).toMatchObject([
      { src: 'https://host.example/office.jpg', crossOrigin: 'anonymous' },
    ])
    // The image is drawn one time at the size of the picture, and then copied in each frame.
    expect(behind!.size()).toBe('200x100')
    expect(behind!.calls).toEqual(['source-over image 100,0,200,100,0,0,200,100'])
    expect(out!.calls).toEqual(['source-over canvas 2 0,0', 'source-over canvas 1 0,0'])
    vi.advanceTimersByTime(1000 / 24)
    expect(behind!.calls).toHaveLength(1)
  })

  it('never shows the room when the image does not load: the run does not start', async () => {
    missing = true
    await expect(start({ image: '/gone.jpg' })).rejects.toThrow('no image')
    expect(vi.getTimerCount()).toBe(0)
    expect(video.srcObject).toBeFalsy()
  })

  it('is blurred by a small copy in a browser with no canvas filter', async () => {
    filter = false
    model.masks = []
    await start()
    const [out, , small] = canvases
    expect(small!.size()).toBe('67x34')
    expect(small!.calls).toEqual(['source-over video 0,0,67,34'])
    expect(out!.calls).toEqual(['source-over canvas 2 0,0,200,100'])
  })

  it('waits until the video has a picture', async () => {
    video.readyState = 1
    await start()
    expect(model.stamps).toEqual([])
    video.readyState = 2
    vi.advanceTimersByTime(1000 / 24)
    expect(model.stamps).toHaveLength(1)
  })

  it('has 640 by 360 pixels when the video does not say its size', async () => {
    Object.assign(video, { videoWidth: 0, videoHeight: 0 })
    await start()
    expect(canvases[0]!.size()).toBe('640x360')
  })
})

describe('a run', () => {
  it('draws at the rate of the options, until it stops', async () => {
    const camera = new FakeTrack()
    const run = await start('light', camera, blurEngine(FILES, { fps: 10 }))
    expect(rates).toEqual([10])
    vi.advanceTimersByTime(1000)
    expect(model.stamps).toHaveLength(11)
    run.stop()
    vi.advanceTimersByTime(1000)
    expect(model.stamps).toHaveLength(11)
    expect(tracks[0]!.stop).toHaveBeenCalledTimes(1)
    expect(camera.stop).not.toHaveBeenCalled()
    expect(video.srcObject).toBeNull()
    camera.dispatchEvent(new Event('ended'))
    expect(tracks[0]!.stop).toHaveBeenCalledTimes(1)
  })

  it('ends when the camera ends', async () => {
    const camera = new FakeTrack()
    await start('light', camera)
    camera.dispatchEvent(new Event('ended'))
    expect(tracks[0]!.stop).toHaveBeenCalledTimes(1)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('ends when the camera ended while the model loaded', async () => {
    const camera = new FakeTrack()
    const started = start('light', camera)
    camera.stop()
    const run = await started
    expect(run.track.readyState).toBe('ended')
    expect(vi.getTimerCount()).toBe(0)
    expect(() => run.stop()).not.toThrow()
  })

  it('does not start when the first frame fails, and frees the camera', async () => {
    model.broken = true
    await expect(start()).rejects.toThrow('no segments')
    expect(vi.getTimerCount()).toBe(0)
    expect(video.srcObject).toBeNull()
  })

  it('refuses a canvas with no track, and draws no more', async () => {
    tracks = []
    await expect(start()).rejects.toThrow('The canvas gives no video track.')
    expect(vi.getTimerCount()).toBe(0)
  })

  it('refuses a browser with no 2D canvas', async () => {
    context2d = false
    await expect(start()).rejects.toThrow('The browser gives no 2D canvas.')
    expect(vi.getTimerCount()).toBe(0)
  })
})
