// The call controls of `<MeetingCall>` as one Switchyard statechart: the screen share, the
// transcript of the user, the own tile and the pin. The component does the work of each emit, and sends each result of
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

/** The tile of the user in the own view. Other people see the user in each state. */
export class SelfView extends State {
  declare private readonly brand: never
  /** The tile of the user is with the other tiles. */
  static Shown = SelfView.of('shown')
  /** The user hid the own tile. A note brings it back. */
  static Hidden = SelfView.of('hidden')
}

/** The pin of the user: one tile that stays the large tile, in the view of the user only. */
export class Pin extends State {
  declare private readonly brand: never
  /** No tile has a pin. */
  static None = Pin.of('none')
  /** One tile has the pin: `pinned` is its id. */
  static Pinned = Pin.of('pinned')
}

/** A change of the microphone or of the camera during the call. */
export class Device extends State {
  declare private readonly brand: never
  /** No change is in progress. */
  static Steady = Device.of('steady')
  /** The view asked the browser for the new device. */
  static Changing = Device.of('changing')
  /** The browser refused the device. The call continues with the device before it. */
  static Failed = Device.of('failed')
}

/** The call controls. It emits `askScreen`, `stopScreen` and `askDevice`. */
export class CallMachine extends Machine<{
  share: Share
  transcript: Transcript
  selfView: SelfView
  pin: Pin
  device: Device
}> {
  @region(Share) declare share: Share
  @region(Transcript) declare transcript: Transcript
  @region(SelfView) declare selfView: SelfView
  @region(Pin) declare pin: Pin
  @region(Device) declare device: Device

  /** The id of the tile that has the pin: `local` for the user, else the peer id. */
  pinned: string | undefined = undefined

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

  /** The user hides the own tile. */
  @transition({ from: SelfView.Shown, to: SelfView.Hidden })
  hideSelf() {}

  /** The user brings the own tile back. */
  @transition({ from: SelfView.Hidden, to: SelfView.Shown })
  showSelf() {}

  /** The user pins the tile `id`. A pin on an other tile goes to this one. */
  @transition({ from: [Pin.None, Pin.Pinned], to: Pin.Pinned })
  pinTile(id: string) {
    this.pinned = id
  }

  /** The user removes the pin, or the person of the pinned tile left. */
  @transition({ from: Pin.Pinned, to: Pin.None })
  unpin() {
    this.pinned = undefined
  }

  /** The user chooses the device `id` for the microphone (`audio`) or the camera (`video`). */
  @transition({ from: [Device.Steady, Device.Failed], to: Device.Changing })
  changeDevice(kind: 'audio' | 'video', id: string) {
    this.emit(this.askDevice, { kind, id })
  }

  /** The call has the track of the new device. */
  @transition({ from: Device.Changing, to: Device.Steady })
  deviceChanged() {}

  /** The browser refused the new device. */
  @transition({ from: Device.Changing, to: Device.Failed })
  deviceRefused() {}

  // ------------------------------------------------------------------ emitted events

  askScreen() {}
  stopScreen() {}
  /** The view asks the browser for a device. The event has its `kind` and its `id`. */
  askDevice() {}
}
