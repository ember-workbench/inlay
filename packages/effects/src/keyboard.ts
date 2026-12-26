// The removal of the keyboard sound from the microphone of a meeting (ADR 0016). Web Audio runs
// the filter of `keyboard-filter.ts` on its own thread, in the browser of the person.

/** One run of the filter: its track, until `stop`. */
export interface KeyboardRun {
  track: MediaStreamTrack
  /** Stops the work of this run and its track. The track of the microphone continues. */
  stop(): void
}

/** The engine. Give it to `<MeetingCall @soundEffect>`. */
export interface KeyboardEngine {
  /** Makes a track of `microphone` with no keyboard sound. Rejects when the browser cannot. */
  start(microphone: MediaStreamTrack): Promise<KeyboardRun>
}

/** The files of the engine, as URLs of the host app. The app serves them itself. */
export interface KeyboardFiles {
  /** `@inlay-ts/effects/keyboard-worklet.js` */
  worklet: string
}

/** A browser that does not start its audio in this time does not start it, in milliseconds. */
const START_LIMIT = 3000

/** Makes the engine. It loads the filter and starts Web Audio at the first `start`, not before. */
export function keyboardEngine(files: KeyboardFiles): KeyboardEngine {
  return {
    async start(microphone) {
      const context = new AudioContext({ latencyHint: 'interactive' })
      try {
        await context.audioWorklet.addModule(files.worklet)
        await running(context)
        return run(context, microphone)
      } catch (error) {
        void context.close()
        throw error
      }
    },
  }
}

/**
 * Waits until `context` runs. A browser can keep it stopped until the person clicks in the page.
 * Its track is then silent, so the engine refuses and the call keeps the plain microphone.
 */
async function running(context: AudioContext): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined
  const limit = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error('The browser did not start its audio.')), START_LIMIT)
  })
  try {
    await Promise.race([context.resume(), limit])
  } finally {
    clearTimeout(timer)
  }
}

function run(context: AudioContext, microphone: MediaStreamTrack): KeyboardRun {
  const source = context.createMediaStreamSource(new MediaStream([microphone]))
  const filter = new AudioWorkletNode(context, 'inlay-keyboard', {
    channelCount: 1,
    channelCountMode: 'explicit',
    outputChannelCount: [1],
  })
  const out = context.createMediaStreamDestination()
  source.connect(filter).connect(out)
  const [track] = out.stream.getAudioTracks()
  if (!track) throw new Error('Web Audio gives no audio track.')
  // A filter that fails gives silence for ever: the plain microphone takes its place.
  filter.addEventListener('processorerror', () => {
    filter.disconnect()
    source.connect(out)
  })
  // A phone can stop the audio, for example for a phone call.
  const wake = () => {
    if (context.state === 'suspended') void context.resume().catch(() => undefined)
  }
  context.addEventListener('statechange', wake)
  const stop = () => {
    microphone.removeEventListener('ended', stop)
    context.removeEventListener('statechange', wake)
    source.disconnect()
    track.stop()
    if (context.state !== 'closed') void context.close()
  }
  // A microphone that ends (the person unplugs it) ends the run, also before the start.
  microphone.addEventListener('ended', stop, { once: true })
  if (microphone.readyState === 'ended') stop()
  return { track, stop }
}
