// The modifier of the meeting components that plays one track in a media element.
import { capabilities, setModifierManager } from '@ember/modifier'
import type { CallMediaTrack } from './call.ts'

/**
 * Plays `track` in the media element. A track of the browser (`MediaStreamTrack`) plays; an
 * other `CallMediaTrack` (a fake of a unit test) shows nothing. No track clears the element.
 */
function play(element: HTMLMediaElement, track: CallMediaTrack | undefined): void {
  const playable = typeof MediaStreamTrack !== 'undefined' && track instanceof MediaStreamTrack
  const current = element.srcObject instanceof MediaStream ? element.srcObject.getTracks()[0] : null
  if (playable && current === track) return
  element.srcObject = playable ? new MediaStream([track]) : null
}

interface PlayState {
  element: HTMLMediaElement | undefined
}

interface PlayArgs {
  positional: [CallMediaTrack | undefined]
}

/** `{{playTrack track}}` on a `<video>` or an `<audio>`: plays the track, and the next one. */
export const playTrack = setModifierManager(
  () => ({
    capabilities: capabilities('3.22'),
    createModifier: (): PlayState => ({ element: undefined }),
    installModifier(state: PlayState, element: HTMLMediaElement, args: PlayArgs) {
      state.element = element
      play(element, args.positional[0])
    },
    updateModifier(state: PlayState, args: PlayArgs) {
      if (state.element) play(state.element, args.positional[0])
    },
    destroyModifier(state: PlayState) {
      if (state.element) state.element.srcObject = null
    },
  }),
  play,
)
