import type { CallMediaTrack } from './call.ts'

/**
 * The engine that removes the keyboard sound, from the host app (for example `keyboardEngine` of
 * `@inlay-ts/effects`). The view gives it the track of the microphone, and gives the track that
 * it makes to the call.
 */
export interface SoundEffect {
  /** Makes a track of `microphone` with no keyboard sound. Rejects when it cannot. */
  start(microphone: CallMediaTrack): Promise<SoundEffectRun>
}

/** One run of the engine: its track, until `stop`. */
export interface SoundEffectRun {
  track: CallMediaTrack
  /** Stops the work of this run. Its track ends. The track of the microphone continues. */
  stop(): void
}
