// The background blur of a meeting call (ADR 0014). The MediaPipe Image Segmenter finds the
// person in each frame of the camera, in the browser of the person. A canvas draws the frame
// blurred, then the person sharp on top, and gives the canvas as a new video track.
import type { ImageSegmenter, ImageSegmenterResult } from '@mediapipe/tasks-vision'
import { blurRadius, personAlpha } from './blur'
import type { BlurLevel } from './blur'

export { blurRadius, personAlpha } from './blur'
export type { BlurLevel } from './blur'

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
  /** Makes a track of `camera` with the background blurred. Rejects when the model does not load. */
  start(camera: MediaStreamTrack, level: BlurLevel): Promise<BlurRun>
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
    async start(camera, level) {
      const segmenter = await load()
      return run(segmenter, camera, level, fps, stamp)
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

async function run(
  segmenter: ImageSegmenter,
  camera: MediaStreamTrack,
  level: BlurLevel,
  fps: number,
  stamp: () => number,
): Promise<BlurRun> {
  const video = document.createElement('video')
  video.muted = true
  video.playsInline = true
  video.srcObject = new MediaStream([camera])
  await video.play()
  const width = video.videoWidth || 640
  const height = video.videoHeight || 360
  const out = canvas(width, height)
  const person = canvas(width, height)
  const radius = blurRadius(level, height)
  // A browser with no canvas filter (an old Safari) blurs by a small copy, scaled up.
  const small =
    'filter' in out.context
      ? undefined
      : canvas(Math.ceil(width / radius), Math.ceil(height / radius))
  let mask: ReturnType<typeof canvas> | undefined
  let pixels: ImageData | undefined

  /** Copies the person mask in the callback: the masks are free after it. */
  const readMask = (result: ImageSegmenterResult) => {
    const masks = result.confidenceMasks ?? []
    // Two masks are the background and the person; one mask is the person.
    const found = masks[masks.length > 1 ? 1 : 0]
    if (!found) return
    if (!mask || mask.element.width !== found.width || mask.element.height !== found.height) {
      mask = canvas(found.width, found.height)
      pixels = mask.context.createImageData(found.width, found.height)
    }
    if (!pixels) return
    personAlpha(found.getAsFloat32Array(), pixels.data)
    mask.context.putImageData(pixels, 0, 0)
  }

  const draw = () => {
    if (video.readyState < 2) return
    segmenter.segmentForVideo(video, stamp(), readMask)
    const { context } = out
    if (small) {
      small.context.drawImage(video, 0, 0, small.element.width, small.element.height)
      context.drawImage(small.element, 0, 0, width, height)
    } else {
      context.filter = `blur(${radius}px)`
      context.drawImage(video, 0, 0, width, height)
      context.filter = 'none'
    }
    if (!mask) return
    // The person: the sharp frame, cut by the mask, which the scale makes soft at the edge.
    person.context.globalCompositeOperation = 'source-over'
    person.context.drawImage(video, 0, 0, width, height)
    person.context.globalCompositeOperation = 'destination-in'
    person.context.drawImage(mask.element, 0, 0, width, height)
    context.drawImage(person.element, 0, 0)
  }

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
  } catch (error) {
    free()
    throw error
  }
  const [track] = out.element.captureStream(fps).getVideoTracks()
  if (!track) {
    free()
    throw new Error('The canvas gives no video track.')
  }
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
