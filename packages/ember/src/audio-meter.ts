// How loud a stream is now: the level of the microphone, and of the voice of the agent.

/** Reads how loud the microphone is now, from 0 to 1. */
export interface LevelMeter {
  read(): number
  stop(): void
}

/**
 * The level of a stream from an `AnalyserNode`: the loudest sample of the last frame, a little
 * amplified so that normal speech fills most of the meter. No meter without Web Audio.
 */
export function audioMeter(stream: MediaStream): LevelMeter | undefined {
  if (typeof AudioContext === 'undefined') return undefined
  const context = new AudioContext()
  // Safari and some app browsers start a context that is suspended, and its meter reads 0.
  // A meter that stops at once closes the context first: that resume fails, and no harm.
  if (context.state === 'suspended') context.resume().catch(() => undefined)
  const analyser = context.createAnalyser()
  analyser.fftSize = 512
  const source = context.createMediaStreamSource(stream)
  source.connect(analyser)
  const samples = new Float32Array(analyser.fftSize)
  return {
    read: () => peakLevel(analyser, samples),
    stop() {
      source.disconnect()
      void context.close()
    },
  }
}

/** The loudest sample of the last frame of `analyser`, from 0 to 1. */
export function peakLevel(analyser: AnalyserNode, samples: Float32Array<ArrayBuffer>): number {
  analyser.getFloatTimeDomainData(samples)
  let peak = 0
  for (const sample of samples) peak = Math.max(peak, Math.abs(sample))
  return Math.min(1, peak * 2.5)
}
