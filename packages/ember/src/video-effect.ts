import type { CallMediaTrack } from './call.ts'

/**
 * The engine of a video effect, from the host app (for example `@inlay-ts/effects`). The view
 * gives it the track of the camera, and gives the track that it makes to the call.
 */
export interface VideoEffect {
  /** Makes a track with the background of `track` blurred. Rejects when it cannot. */
  start(track: CallMediaTrack, level: 'light' | 'strong'): Promise<VideoEffectRun>
}

/** One run of a video effect: its track, until `stop`. */
export interface VideoEffectRun {
  track: CallMediaTrack
  /** Stops the work of this run. Its track ends. The track of the camera continues. */
  stop(): void
}
