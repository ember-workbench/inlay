// The background of a meeting call (ADR 0014). The MediaPipe Image Segmenter finds the person in
// each frame of the camera, in the browser of the person. A canvas draws the frame blurred or an
// image, then the person sharp on top, and gives the canvas as a new video track.
import type { ImageSegmenter, ImageSegmenterResult } from '@mediapipe/tasks-vision'
import { blurRadius, coverPart, personAlpha } from './blur'
import type { BlurLevel } from './blur'

export { blurRadius, coverPart, personAlpha } from './blur'
export type { BlurLevel } from './blur'

/** The background of a run: a level of the blur, or an image at an address. */
export type Background = BlurLevel | { image: string }

/**
 * The files of the engine, as URLs of the host app. The app serves them itself, so the browser
 * does not get them from a CDN. MediaPipe still sends usage metrics to Google (see the README).
 * The README shows how a Vite app gets the URLs.
 */
export interface BlurFiles {
  /** `@mediapipe/tasks-vision/wasm/vision_wasm_internal.js` */
  wasmLoaderPath: string
  /** `@mediapipe/tasks-vision/wasm/vision_wasm_internal.wasm` */
  wasmBinaryPath: string
  /** `@inlay-ts/effects/models/selfie_segmenter_landscape.tflite` */
  model: string
}

/** One run of the blur: its track, until `stop`. */
export interface BlurRun {
  track: MediaStreamTrack
  /** Stops the work of this run and its track. The track of the camera continues. */
  stop(): void
}

/** The engine. Give it to `<MeetingCall @videoEffect>`. */
export interface BlurEngine {
  /**
   * Makes a track of `camera` with the background blurred, or with an image in its place. Rejects
   * when the model or the image does not load.
   */
  start(camera: MediaStreamTrack, background: Background): Promise<BlurRun>
}

export interface BlurOptions {
  /** The frames each second of the blurred track. Default 24. */
  fps?: number
}

/** Makes a blur engine. It loads the model at the first `start`, and keeps it for each run. */
export function blurEngine(files: BlurFiles, options: BlurOptions = {}): BlurEngine {
  const fps = options.fps ?? 24
  let loading: Promise<ImageSegmenter> | undefined
  // The segmenter needs a larger timestamp at each call, also when two runs share it.
  let last = 0
  const load = () => {
    loading ??= openSegmenter(files).catch((error: unknown) => {
      // A next `start` (the "Try again" of the call) loads it again.
      loading = undefined
      throw error
    })
    return loading
  }
  const stamp = () => (last = Math.max(performance.now(), last + 1))
  return {
    async start(camera, background) {
      const [segmenter, behind] = await Promise.all([load(), painter(background)])
      return run(segmenter, camera, behind, { fps, stamp })
    },
  }
}

async function openSegmenter(files: BlurFiles): Promise<ImageSegmenter> {
  // A dynamic import: the megabytes of MediaPipe load only when a person turns on the blur.
  const { ImageSegmenter } = await import('@mediapipe/tasks-vision')
  const fileset = { wasmLoaderPath: files.wasmLoaderPath, wasmBinaryPath: files.wasmBinaryPath }
  const open = (delegate: 'GPU' | 'CPU') =>
    ImageSegmenter.createFromOptions(fileset, {
      baseOptions: { modelAssetPath: files.model, delegate },
      runningMode: 'VIDEO',
      outputCategoryMask: false,
      outputConfidenceMasks: true,
    })
  // Some browsers (and a headless one) have no WebGL for MediaPipe: then the processor does it.
  return open('GPU').catch(() => open('CPU'))
}

/** A 2D canvas of a size, with its context. */
function canvas(width: number, height: number) {
  const element = document.createElement('canvas')
  element.width = width
  element.height = height
  const context = element.getContext('2d')
  if (!context) throw new Error('The browser gives no 2D canvas.')
  return { element, context }
}

type Canvas = ReturnType<typeof canvas>

/** A video element that plays `camera`. */
async function play(camera: MediaStreamTrack): Promise<HTMLVideoElement> {
  const video = document.createElement('video')
  video.muted = true
  video.playsInline = true
  video.srcObject = new MediaStream([camera])
  await video.play()
  return video
}

/** The mask of the person as a canvas, from the last result of the segmenter that has one. */
function personMask() {
  let mask: { canvas: Canvas; pixels: ImageData } | undefined
  const sized = (width: number, height: number) => {
    const last = mask?.canvas.element
    if (mask && last?.width === width && last.height === height) return mask
    const made = canvas(width, height)
    return (mask = { canvas: made, pixels: made.context.createImageData(width, height) })
  }
  return {
    element: () => mask?.canvas.element,
    /** Copies the person mask in the callback: the masks are free after it. */
    read(result: ImageSegmenterResult) {
      const masks = result.confidenceMasks ?? []
      // Two masks are the background and the person; one mask is the person.
      const found = masks[masks.length > 1 ? 1 : 0]
      if (!found) return
      const { canvas, pixels } = sized(found.width, found.height)
      personAlpha(found.getAsFloat32Array(), pixels.data)
      canvas.context.putImageData(pixels, 0, 0)
    },
  }
}

/** Makes the function that draws the background on `out`, for each frame of `video`. */
type Painter = (video: HTMLVideoElement, out: Canvas) => () => void

/** The painter of `background`. It loads the image first, so a run never starts without it. */
async function painter(background: Background): Promise<Painter> {
  if (typeof background === 'string') return (video, out) => blurred(video, out, background)
  const image = new Image()
  // The canvas gives no track after it draws an image that the other origin does not allow.
  image.crossOrigin = 'anonymous'
  image.src = background.image
  await image.decode()
  return (_video, out) => pictured(image, out)
}

/** Draws `image` on `out`, cut to its shape. */
function pictured(image: HTMLImageElement, out: Canvas) {
  const { width, height } = out.element
  // One time at the size of the picture, so a large image costs nothing in each frame.
  const behind = canvas(width, height)
  const part = coverPart(image.naturalWidth, image.naturalHeight, width, height)
  behind.context.drawImage(image, ...part, 0, 0, width, height)
  return () => out.context.drawImage(behind.element, 0, 0)
}

/** Draws the blurred picture of `video` on `out`. */
function blurred(video: HTMLVideoElement, out: Canvas, level: BlurLevel) {
  const { context } = out
  const { width, height } = out.element
  const radius = blurRadius(level, height)
  if ('filter' in context) {
    return () => {
      context.filter = `blur(${radius}px)`
      context.drawImage(video, 0, 0, width, height)
      context.filter = 'none'
    }
  }
  // A browser with no canvas filter (an old Safari) blurs by a small copy, scaled up.
  const small = canvas(Math.ceil(width / radius), Math.ceil(height / radius))
  return () => {
    small.context.drawImage(video, 0, 0, small.element.width, small.element.height)
    out.context.drawImage(small.element, 0, 0, width, height)
  }
}

async function run(
  segmenter: ImageSegmenter,
  camera: MediaStreamTrack,
  behind: Painter,
  { fps, stamp }: { fps: number; stamp: () => number },
): Promise<BlurRun> {
  const video = await play(camera)
  const width = video.videoWidth || 640
  const height = video.videoHeight || 360
  const out = canvas(width, height)
  const person = canvas(width, height)
  const drawBackground = behind(video, out)
  const mask = personMask()

  /** The person: the sharp frame, cut by the mask, which the scale makes soft at the edge. */
  const drawPerson = (cut: HTMLCanvasElement) => {
    person.context.globalCompositeOperation = 'source-over'
    person.context.drawImage(video, 0, 0, width, height)
    person.context.globalCompositeOperation = 'destination-in'
    person.context.drawImage(cut, 0, 0, width, height)
    out.context.drawImage(person.element, 0, 0)
  }

  const draw = () => {
    if (video.readyState < 2) return
    segmenter.segmentForVideo(video, stamp(), mask.read)
    drawBackground()
    const cut = mask.element()
    if (cut) drawPerson(cut)
  }

  const { free, track } = output(out, video, fps, draw)
  const stop = () => {
    free()
    track.stop()
    camera.removeEventListener('ended', stop)
  }
  // A camera that ends (the person unplugs it) ends the run.
  camera.addEventListener('ended', stop, { once: true })
  // The camera can end while the model loads, and then there is no event.
  if (camera.readyState === 'ended') stop()
  return { track, stop }
}

/** Draws `out` again and again, and gives it as a track. `free` stops the work and the video. */
function output(out: Canvas, video: HTMLVideoElement, fps: number, draw: () => void) {
  // shortcut: a timer, so the picture continues in a hidden tab (no animation frames there), but a
  // hidden tab slows a timer to about one frame each second. Upgrade to a
  // MediaStreamTrackProcessor in a worker when the browsers that the call supports all have it.
  const timer = setInterval(draw, 1000 / fps)
  const free = () => {
    clearInterval(timer)
    video.srcObject = null
  }
  try {
    draw()
    const [track] = out.element.captureStream(fps).getVideoTracks()
    if (!track) throw new Error('The canvas gives no video track.')
    return { free, track }
  } catch (error) {
    free()
    throw error
  }
}

/** The host that gets the usage metrics of MediaPipe. */
const METRICS_HOST = 'odml.pa.googleapis.com'

/**
 * `fetch` that refuses the usage metrics of MediaPipe and sends each other request. MediaPipe has
 * no option to turn the metrics off, and it stops them after the first send that fails. Use it
 * before the first blur: `globalThis.fetch = refuseMetrics(globalThis.fetch)`.
 */
export function refuseMetrics(fetch: typeof globalThis.fetch): typeof globalThis.fetch {
  return (input, init) => {
    const url = input instanceof Request ? input.url : String(input)
    if (URL.canParse(url) && new URL(url).hostname === METRICS_HOST) {
      return Promise.reject(new TypeError(`The page does not send metrics to ${METRICS_HOST}.`))
    }
    return fetch(input, init)
  }
}
