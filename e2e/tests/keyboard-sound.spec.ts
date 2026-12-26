// The engine that removes the keyboard sound, with the real Web Audio of Chrome: the built files
// of `@inlay-ts/effects`, and a microphone that the test makes from a steady tone and keys.
import { expect, test as it } from '@playwright/test'
import type * as Effects from '../../packages/effects/src/index'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

const DIST = fileURLToPath(new URL('../../packages/effects/dist/', import.meta.url))

it('removes the keys from a microphone, and keeps a steady sound', async ({ page }) => {
  await page.route('**/effects-test/*', async route => {
    const name = new URL(route.request().url()).pathname.split('/').at(-1) ?? ''
    if (name === '') return route.fulfill({ contentType: 'text/html', body: '<button>On</button>' })
    return route.fulfill({
      contentType: 'text/javascript',
      body: await readFile(`${DIST}${name}`, 'utf8'),
    })
  })
  await page.goto('effects-test/')
  // Chrome starts Web Audio only after a click.
  await page.getByRole('button').click()
  const index = await page.evaluateHandle(
    url => import(url) as Promise<typeof Effects>,
    new URL('index.js', page.url()).href,
  )

  const heard = await index.evaluate(async effects => {
    const context = new AudioContext()
    const microphone = context.createMediaStreamDestination()
    // Four keys each second: noise that ends in some milliseconds.
    const keys = context.createBufferSource()
    keys.buffer = context.createBuffer(1, context.sampleRate / 4, context.sampleRate)
    const samples = keys.buffer.getChannelData(0)
    for (let i = 0; i < 0.012 * context.sampleRate; i++)
      samples[i] = 0.5 * (Math.random() * 2 - 1) * Math.exp(-i / (0.002 * context.sampleRate))
    keys.loop = true
    keys.connect(microphone)
    keys.start()
    const track = microphone.stream.getAudioTracks()[0]!
    // Playwright does not answer the request of the audio thread for a file, so the file is a blob.
    const worklet = URL.createObjectURL(await (await fetch('keyboard-worklet.js')).blob())
    const run = await effects.keyboardEngine({ worklet }).start(track)

    /** The loudest sample of a track in a second. */
    const loudest = async (of: MediaStreamTrack) => {
      const analyser = context.createAnalyser()
      analyser.fftSize = 4096
      context.createMediaStreamSource(new MediaStream([of])).connect(analyser)
      const frame = new Float32Array(analyser.fftSize)
      let most = 0
      for (const end = performance.now() + 1000; performance.now() < end;) {
        await new Promise(resolve => setTimeout(resolve, 20))
        analyser.getFloatTimeDomainData(frame)
        most = Math.max(most, ...frame.map(Math.abs))
      }
      return most
    }
    await new Promise(resolve => setTimeout(resolve, 500))
    const typed = await loudest(track)
    const removed = await loudest(run.track)
    keys.stop()
    const tone = new OscillatorNode(context, { frequency: 300 })
    tone.connect(new GainNode(context, { gain: 0.2 })).connect(microphone)
    tone.start()
    await new Promise(resolve => setTimeout(resolve, 500))
    const steady = await loudest(run.track)
    run.stop()
    return { typed, removed, steady, track: run.track.readyState, microphone: track.readyState }
  })
  expect(heard.typed).toBeGreaterThan(0.2)
  expect(heard.removed).toBeLessThan(heard.typed / 5)
  expect(heard.steady).toBeGreaterThan(0.17)
  expect(heard).toMatchObject({ track: 'ended', microphone: 'live' })
})
