// The modifier of the meeting components that plays one track in a media element.
import { capabilities, setModifierManager } from '@ember/modifier'
import type { CallMediaTrack } from './call.ts'

/**
 * Plays `track` in the media element. A track of the browser (`MediaStreamTrack`) plays; an
 * other `CallMediaTrack` (a fake of a unit test) shows nothing. No track clears the element.
 */
function play(
  element: HTMLMediaElement,
  track: CallMediaTrack | undefined,
  speaker?: string,
): void {
  // The sound goes to the speaker that the user chose, where the browser can change the output.
  if (speaker !== undefined && 'setSinkId' in element && element.sinkId !== speaker) {
    void element.setSinkId(speaker).catch(() => undefined)
  }
  const playable = typeof MediaStreamTrack !== 'undefined' && track instanceof MediaStreamTrack
  const current = element.srcObject instanceof MediaStream ? element.srcObject.getTracks()[0] : null
  if (playable && current === track) return
  element.srcObject = playable ? new MediaStream([track]) : null
}

interface PlayState {
  element: HTMLMediaElement | undefined
}

interface PlayArgs {
  positional: [CallMediaTrack | undefined, (string | undefined)?]
}

/**
 * `{{playTrack track}}` on a `<video>` or an `<audio>`: plays the track, and the next one.
 * `{{playTrack track speakerId}}` plays the sound on that speaker.
 */
export const playTrack = setModifierManager(
  () => ({
    capabilities: capabilities('3.22'),
    createModifier: (): PlayState => ({ element: undefined }),
    installModifier(state: PlayState, element: HTMLMediaElement, args: PlayArgs) {
      state.element = element
      play(element, args.positional[0], args.positional[1])
    },
    updateModifier(state: PlayState, args: PlayArgs) {
      if (state.element) play(state.element, args.positional[0], args.positional[1])
    },
    destroyModifier(state: PlayState) {
      if (state.element) state.element.srcObject = null
    },
  }),
  play,
)
