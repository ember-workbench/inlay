// The image as the background, with the real engine: the built files of `@inlay-ts/effects`, the
// MediaPipe files and the fake camera of Chrome, which shows no person. So the image fills the
// picture, and nothing of the camera shows.
import { expect, test as it } from '@playwright/test'
import type * as Effects from '../../packages/effects/src/index'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

const EFFECTS = fileURLToPath(new URL('../../packages/effects/', import.meta.url))
const MEDIAPIPE = `${EFFECTS}node_modules/@mediapipe/tasks-vision/`
const FILES: Record<string, { path: string; type: string }> = {
  'index.js': { path: `${EFFECTS}dist/index.js`, type: 'text/javascript' },
  'mediapipe.js': { path: `${MEDIAPIPE}vision_bundle.mjs`, type: 'text/javascript' },
  'loader.js': { path: `${MEDIAPIPE}wasm/vision_wasm_internal.js`, type: 'text/javascript' },
  'binary.wasm': { path: `${MEDIAPIPE}wasm/vision_wasm_internal.wasm`, type: 'application/wasm' },
  'model.tflite': {
    path: `${EFFECTS}models/selfie_segmenter_landscape.tflite`,
    type: 'application/octet-stream',
  },
}
const PAGE =
  '<script type="importmap">{"imports":{"@mediapipe/tasks-vision":"./mediapipe.js"}}</script>'

const chrome = process.env['CHROME_BIN']
it.use({
  permissions: ['camera'],
  launchOptions: {
    ...(chrome ? { executablePath: chrome } : {}),
    args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'],
  },
})

it('the image takes the place of the room, and the engine loads only at the first start', async ({
  page,
}) => {
  // The 14 MB engine on the CPU of CI.
  it.slow()
  const asked: string[] = []
  await page.route('**/effects-test/*', async route => {
    const name = new URL(route.request().url()).pathname.split('/').at(-1) ?? ''
    const file = FILES[name]
    if (!file) return route.fulfill({ contentType: 'text/html', body: PAGE })
    asked.push(name)
    return route.fulfill({ contentType: file.type, body: await readFile(file.path) })
  })
  await page.goto('effects-test/')
  const index = await page.evaluateHandle(
    url => import(url) as Promise<typeof Effects>,
    new URL('index.js', page.url()).href,
  )
  expect(asked).toEqual(['index.js'])

  const colour = await index.evaluate(async effects => {
    // A red image, as a file of the person.
    const paint = new OffscreenCanvas(1600, 900)
    const context = paint.getContext('2d')!
    context.fillStyle = 'rgb(200 20 20)'
    context.fillRect(0, 0, 1600, 900)
    const image = URL.createObjectURL(await paint.convertToBlob())
    const stream = await navigator.mediaDevices.getUserMedia({
      video: { width: { ideal: 640 }, height: { ideal: 360 } },
    })
    const engine = effects.blurEngine({
      wasmLoaderPath: 'loader.js',
      wasmBinaryPath: 'binary.wasm',
      model: 'model.tflite',
    })
    const run = await engine.start(stream.getVideoTracks()[0]!, { image })
    const video = document.createElement('video')
    video.muted = true
    video.srcObject = new MediaStream([run.track])
    await video.play()
    await new Promise(resolve => setTimeout(resolve, 500))
    const seen = new OffscreenCanvas(video.videoWidth, video.videoHeight)
    const read = seen.getContext('2d')!
    read.drawImage(video, 0, 0)
    // The corners: far from the shapes of the fake camera that the model can take for a person.
    const [red = 0, green = 0, blue = 0] = read.getImageData(4, 4, 1, 1).data
    const size = `${seen.width}x${seen.height}`
    run.stop()
    return { red, green, blue, size }
  })
  expect(colour.size).toBe('640x360')
  expect(colour.red).toBeGreaterThan(170)
  expect(colour.green).toBeLessThan(60)
  expect(colour.blue).toBeLessThan(60)
  expect(asked).toEqual(expect.arrayContaining(['mediapipe.js', 'binary.wasm', 'model.tflite']))
})
