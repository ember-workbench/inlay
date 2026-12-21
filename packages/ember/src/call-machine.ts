// The call controls of `<MeetingCall>` as one Switchyard statechart: the screen share and the
// transcript of the user. The component does the work of each emit, and sends each result of
// the browser and of the engine as an event. Each state value and each event method has a JSDoc
// line.
import { Machine, State, region, transition } from '@switchyard-ts/core'
import type { AudioPlace } from '@inlay-ts/core'

/** The screen share of the user. */
export class Share extends State {
  declare private readonly brand: never
  /** The user shares no screen. */
  static None = Share.of('none')
  /** The browser asks the user which screen to share. */
  static Asking = Share.of('asking')
  /** The user shares a screen. */
  static On = Share.of('on')
  /** The share did not start. The call says so until the next try. */
  static Failed = Share.of('failed')
}

/** The engine that writes the words of the user into the transcript. */
export class Transcript extends State {
  declare private readonly brand: never
  /** No engine runs: the transcript is off, or the user is muted. */
  static Off = Transcript.of('off')
  /** An engine writes the words of the user. */
  static On = Transcript.of('on')
  /** No engine started, or the last one ended. The call says so. */
  static Failed = Transcript.of('failed')
}

/** The call controls. It emits `askScreen` and `stopScreen`. */
export class CallMachine extends Machine<{ share: Share; transcript: Transcript }> {
  @region(Share) declare share: Share
  @region(Transcript) declare transcript: Transcript

  /** Where the engine sends the audio of the user, while it runs. */
  place: AudioPlace | undefined = undefined

  /** The user shares a screen: the browser asks which one. */
  @transition({ from: [Share.None, Share.Failed], to: Share.Asking })
  shareScreen() {
    this.emit(this.askScreen)
  }

  /** The user chose a screen. The call has it. */
  @transition({ from: Share.Asking, to: Share.On })
  screenGranted() {}

  /** The user or the browser refused the share. */
  @transition({ from: Share.Asking, to: Share.Failed })
  screenRefused() {}

  /** The user stops the share, or closes the note of a failed share. */
  @transition({ from: [Share.On, Share.Failed], to: Share.None })
  stopShare() {
    this.emit(this.stopScreen)
  }

  /** The user stopped the share in the bar of the browser. */
  @transition({ from: Share.On, to: Share.None })
  screenEnded() {
    this.emit(this.stopScreen)
  }

  /** An engine started on the microphone of the user. */
  @transition({ from: [Transcript.Off, Transcript.On], to: Transcript.On })
  transcriberStarted(place: AudioPlace) {
    this.place = place
  }

  /** No engine is left: the transcript of the user failed. */
  @transition({ from: [Transcript.Off, Transcript.On], to: Transcript.Failed })
  transcriberFailed() {
    this.place = undefined
  }

  /** The engine stopped: the transcript is off, the user is muted, or the call ended. */
  @transition({ from: [Transcript.On, Transcript.Failed], to: Transcript.Off })
  transcriberStopped() {
    this.place = undefined
  }

  // ------------------------------------------------------------------ emitted events

  askScreen() {}
  stopScreen() {}
}
