// The microphone of the user in a call: the plain one, or the track that the sound engine makes
// from it. The call view asks for one or the other, and the call has always one of the two.
import type { CallLike, CallMediaTrack } from './call.ts'
import type { SoundEffect, SoundEffectRun } from './sound-effect.ts'

export class MicrophoneSound {
  /** The microphone under the engine, and the run of the engine, while the call has its track. */
  #on: { microphone: CallMediaTrack; run: SoundEffectRun } | undefined
  /** Changes with each request, so the answer to an older request does nothing. */
  #request = 0

  readonly call: CallLike

  constructor(call: CallLike) {
    this.call = call
  }

  /** The track of the device: under the engine, or the track of the call. */
  get microphone(): CallMediaTrack | undefined {
    return this.#on?.microphone ?? this.call.local('audio')
  }

  /**
   * Gives the track of `engine` to the call. `refused`: the call keeps the plain microphone.
   * `old`: a later request replaced this one. A microphone that changes while the engine starts
   * gets a start of its own.
   */
  async start(engine: SoundEffect | undefined): Promise<'on' | 'refused' | 'old'> {
    const request = ++this.#request
    for (;;) {
      const microphone = this.microphone
      const run = microphone && (await engine?.start(microphone).catch(() => undefined))
      if (request !== this.#request) {
        run?.stop()
        return 'old'
      }
      if (microphone !== this.microphone) {
        run?.stop()
        continue
      }
      if (!microphone || !run) return 'refused'
      this.#use(microphone, run)
      return 'on'
    }
  }

  #use(microphone: CallMediaTrack, run: SoundEffectRun): void {
    run.track.enabled = !this.call.muted('audio')
    const before = this.#on
    this.#on = { microphone, run }
    this.call.replace('audio', run.track)
    before?.run.stop()
  }

  /** Gives the plain microphone back to the call, and stops the engine. */
  plain(): void {
    this.#request++
    const on = this.#on
    if (!on) return
    on.microphone.enabled = !this.call.muted('audio')
    this.#on = undefined
    this.call.replace('audio', on.microphone)
    on.run.stop()
  }

  /**
   * After each change of the call: the microphone under the engine is muted as the call is.
   * False when the call got a different microphone: the engine of the one before it stops.
   */
  sync(): boolean {
    const on = this.#on
    if (!on) return true
    if (this.call.local('audio') === on.run.track) {
      on.microphone.enabled = !this.call.muted('audio')
      return true
    }
    this.#on = undefined
    on.run.stop()
    return false
  }
}
